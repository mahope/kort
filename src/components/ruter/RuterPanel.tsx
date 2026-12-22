"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChipGroup } from "@/components/ui/ChipGroup";
import { Select } from "@/components/ui/Select";
import { ProfileChart } from "@/components/sidebar/ElevationProfile";
import { getBrand } from "@/config/brand";
import { trackEvent } from "@/lib/analytics";
import { flyToRoute, printRoute } from "@/lib/ruter/actions";
import { GEOFA_TERMS_URL, gpxDownloadPath, printCredit, KIND_LABELS, ROUTE_KINDS, routePagePath, type RouteDetail, type RouteManifest, type RouteSummary, ROUTE_HIGHLIGHT } from "@/lib/ruter/catalogue";
import { countriesNear, filterRoutes, type ClimbBand, type LengthBand } from "@/lib/ruter/filter";
import { loadCountry, loadManifest } from "@/lib/ruter/load";
import { countryLabel, profileData, routeFacts, routeNotes, summaryLine } from "@/lib/ruter/present";
import { LINK_CLASS } from "@/lib/ui/linkClasses";
import { useMapStore } from "@/stores/mapStore";
import { useRuterStore } from "@/stores/ruterStore";
import { useUiStore } from "@/stores/uiStore";

const KIND_OPTIONS = [
  { value: "all", label: "Alle" },
  ...ROUTE_KINDS.map((k) => ({ value: k, label: k === "paddle" ? "Kano" : KIND_LABELS[k], ariaLabel: KIND_LABELS[k] })),
];
const LENGTH_OPTIONS: { value: LengthBand; label: string; ariaLabel?: string }[] = [
  { value: "all", label: "Alle" },
  { value: "short", label: "< 5", ariaLabel: "Under 5 km" },
  { value: "medium", label: "5–15", ariaLabel: "5 til 15 km" },
  { value: "long", label: "15–30", ariaLabel: "15 til 30 km" },
  { value: "xlong", label: "30 +", ariaLabel: "Over 30 km" },
];
const CLIMB_OPTIONS: { value: ClimbBand; label: string; ariaLabel?: string }[] = [
  { value: "all", label: "Alle" },
  { value: "flat", label: "< 100", ariaLabel: "Under 100 m" },
  { value: "hilly", label: "100–500", ariaLabel: "100 til 500 m" },
  { value: "steep", label: "500 +", ariaLabel: "Over 500 m" },
];

/** Above this many matches the map shows every route of the chosen type instead. */
const MAP_KEY_LIMIT = 5000;

/** Map centre, updated when the map has been still for a moment. */
function useSettledCenter(): [number, number] {
  const viewState = useMapStore((s) => s.viewState);
  const [center, setCenter] = useState<[number, number]>([viewState.longitude, viewState.latitude]);
  useEffect(() => {
    const t = setTimeout(() => setCenter([viewState.longitude, viewState.latitude]), 400);
    return () => clearTimeout(t);
  }, [viewState.longitude, viewState.latitude]);
  return center;
}

function useCatalogue(countryFilter: string, center: [number, number]) {
  const [manifest, setManifest] = useState<RouteManifest | null>(null);
  const [routes, setRoutes] = useState<RouteSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [manifestFailed, setManifestFailed] = useState(false);
  /** The countries `routes` holds; loading while it differs from what is wanted. */
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    loadManifest().then(
      (m) => live && setManifest(m),
      () => live && setManifestFailed(true)
    );
    return () => {
      live = false;
    };
  }, []);

  const wanted = useMemo(() => {
    if (!manifest) return [];
    if (countryFilter !== "view") return manifest.countries[countryFilter] ? [countryFilter] : [];
    return countriesNear(manifest.countries, center[0], center[1]).sort();
  }, [manifest, countryFilter, center]);
  const wantedKey = wanted.join(",");

  useEffect(() => {
    if (!manifest) return;
    let live = true;
    Promise.allSettled(wanted.map(loadCountry)).then((results) => {
      if (!live) return;
      const ok = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
      setRoutes(ok);
      setError(results.some((r) => r.status === "rejected") ? "Nogle af ruterne kunne ikke hentes." : null);
      setLoadedKey(wantedKey);
    });
    return () => {
      live = false;
    };
    // wantedKey stands for `wanted`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifest, wantedKey]);

  if (manifestFailed) return { manifest, routes, error: "Rutekataloget kunne ikke hentes. Prøv igen om lidt.", loading: false };
  return { manifest, routes, error, loading: !manifest || loadedKey !== wantedKey };
}

function RouteList() {
  const filters = useRuterStore((s) => s.filters);
  const setFilters = useRuterStore((s) => s.setFilters);
  const select = useRuterStore((s) => s.select);
  const center = useSettledCenter();
  const { manifest, routes, error, loading } = useCatalogue(filters.country, center);
  const searchId = useId();

  const { hits, total } = useMemo(() => filterRoutes(routes, filters, center, 40), [routes, filters, center]);
  // With filters beyond the type, the map shows only the matching routes (up to MAP_KEY_LIMIT).
  const setMatchKeys = useRuterStore((s) => s.setMatchKeys);
  const narrowed = Boolean(filters.query.trim()) || filters.length !== "all" || filters.loopOnly || filters.climb !== "all" || filters.country !== "view";
  const matchKeys = useMemo(() => {
    if (!narrowed) return null;
    const all = filterRoutes(routes, filters, center, MAP_KEY_LIMIT + 1).hits;
    return all.length > MAP_KEY_LIMIT ? null : all.map((r) => r.key);
  }, [narrowed, routes, filters, center]);
  useEffect(() => {
    setMatchKeys(matchKeys);
    return () => setMatchKeys(null);
  }, [matchKeys, setMatchKeys]);
  const hasClimb = useMemo(() => routes.some((r) => r.ascentM != null), [routes]);
  const countryOptions = useMemo(
    () => [
      { value: "view", label: "Omkring kortets midte" },
      ...Object.entries(manifest?.countries ?? {})
        .sort(([a], [b]) => countryLabel(a).localeCompare(countryLabel(b), "da"))
        .map(([cc, c]) => ({ value: cc, label: `${countryLabel(cc)} (${c.count.toLocaleString("da-DK")})` })),
    ],
    [manifest]
  );

  const choose = (r: RouteSummary) => {
    useRuterStore.setState({ focusDetail: true });
    void trackEvent("rute_valgt", { land: r.country, type: r.kind });
    void select(r.key).then((route) => route && flyToRoute(route.bbox));
  };

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={searchId} className="block text-sm font-medium mb-1">Søg i ruterne</label>
        <input
          id={searchId}
          type="search"
          value={filters.query}
          onChange={(e) => setFilters({ query: e.target.value })}
          placeholder="Navn, kommune eller forening"
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm pointer-coarse:min-h-11 pointer-coarse:text-base focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        />
      </div>
      <ChipGroup label="Type" value={filters.kind} options={KIND_OPTIONS} onChange={(v) => setFilters({ kind: v as typeof filters.kind })} />
      <ChipGroup label="Længde" hint="km" value={filters.length} options={LENGTH_OPTIONS} columns={5} onChange={(v) => setFilters({ length: v as LengthBand })} />
      {hasClimb && (
        <ChipGroup label="Stigning" hint="m" value={filters.climb} options={CLIMB_OPTIONS} onChange={(v) => setFilters({ climb: v as ClimbBand })} />
      )}
      <label className="flex items-center gap-2 text-sm pointer-coarse:min-h-11">
        <input type="checkbox" checked={filters.loopOnly} onChange={(e) => setFilters({ loopOnly: e.target.checked })} className="h-4 w-4 accent-primary" />
        Kun rundture
      </label>
      <Select label="Land" value={filters.country} options={countryOptions} onChange={(v) => setFilters({ country: v })} />

      <div aria-live="polite">
        {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        {loading && !routes.length && !error && <p className="text-sm text-text-muted">Henter ruter …</p>}
        {!loading && manifest && !routes.length && !error && (
          <p className="text-sm text-text-muted">Ingen ruter i kataloget omkring kortets midte. Flyt kortet eller vælg et land.</p>
        )}
        {routes.length > 0 && (
          <p className="text-xs text-text-muted">
            {total === 0
              ? "Ingen ruter passer til filtrene."
              : `${total > hits.length ? `De ${hits.length} nærmeste af ${total.toLocaleString("da-DK")}` : total.toLocaleString("da-DK")} ${total === 1 ? "rute" : "ruter"}${filters.query ? "" : ", nærmest kortets midte først"}`}
            {filters.climb !== "all" && " Ruter uden oplyst stigning er skjult."}
          </p>
        )}
      </div>
      {hits.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {hits.map((r) => (
            <li key={r.key}>
              <button
                type="button"
                onClick={() => choose(r)}
                className="block w-full px-3 py-2 text-left hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-primary pointer-coarse:min-h-11"
              >
                <span className="block text-sm font-medium text-foreground">{r.name}</span>
                <span className="block text-xs text-text-secondary">{summaryLine(r, r.distanceKm)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RouteDetailView({ route }: { route: RouteDetail }) {
  const select = useRuterStore((s) => s.select);
  const addToast = useUiStore((s) => s.addToast);
  const profile = useMemo(() => profileData(route), [route]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // After a choice in the list the list is gone: move focus to the route (not on a page load or a map click).
  useEffect(() => {
    if (!useRuterStore.getState().focusDetail) return;
    useRuterStore.setState({ focusDetail: false });
    headingRef.current?.focus({ preventScroll: true });
  }, [route.key]);
  const mahoje = getBrand().id === "mahoje";

  const onPrint = () => {
    printRoute(route);
    void trackEvent("rute_print", { land: route.country, type: route.kind });
    addToast("success", "Ruten er lagt på kortet, og udskriften er sat til at vise den. Tryk på Download PDF.");
  };

  return (
    <div className="space-y-3">
      <button type="button" onClick={() => void select(null)} className={`text-sm pointer-coarse:min-h-11 ${LINK_CLASS}`}>
        ← Alle ruter
      </button>
      <div>
        <h3 ref={headingRef} tabIndex={-1} className="text-base font-semibold text-foreground outline-none focus-visible:outline-none">
          <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ backgroundColor: ROUTE_HIGHLIGHT }} aria-hidden="true" />
          {route.name}
        </h3>
        <p className="text-xs text-text-secondary">Start ved den grønne prik; pilene viser retningen i kildens data.</p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {routeFacts(route).map((f) => (
          <div key={f.label} className="contents">
            <dt className="text-text-muted">{f.label}</dt>
            <dd className="text-foreground">{f.value}</dd>
          </div>
        ))}
      </dl>
      {profile && <ProfileChart profile={{ name: "Højdeprofil", data: profile, color: ROUTE_HIGHLIGHT }} />}
      {route.description && <p className="text-sm text-foreground">{route.description}</p>}
      {routeNotes(route).map((n) => (
        <p key={n} className="text-xs text-text-secondary">{n}</p>
      ))}
      <div className="grid grid-cols-2 gap-1.5">
        <button type="button" onClick={onPrint} className="col-span-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover pointer-coarse:min-h-11">
          Print ruten
        </button>
        <a
          href={gpxDownloadPath(route)}
          onClick={() => void trackEvent("rute_gpx", { land: route.country, type: route.kind })}
          className="flex items-center justify-center rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-foreground hover:bg-surface-secondary pointer-coarse:min-h-11"
        >
          Hent GPX
        </a>
        <button
          type="button"
          onClick={() => flyToRoute(route.bbox)}
          className="rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-foreground hover:bg-surface-secondary pointer-coarse:min-h-11"
        >
          Vis hele ruten
        </button>
      </div>
      <p className="text-xs text-text-muted">
        {mahoje && (
          <>
            <Link prefetch={false} href={routePagePath(route)} className={LINK_CLASS}>Rutens egen side</Link>
            {" · "}
          </>
        )}
        <a href={route.sourceUrl} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
          {route.source === "GeoFA" ? "Om GeoFA" : "Ruten på OpenStreetMap"}<span className="sr-only"> (åbner i ny fane)</span>
        </a>
        {route.link && (
          <>
            {" · "}
            <a href={route.link} target="_blank" rel="noopener noreferrer nofollow" className={LINK_CLASS}>
              Mere om ruten<span className="sr-only"> (åbner i ny fane)</span>
            </a>
          </>
        )}
      </p>
      <p className="text-[11px] text-text-muted">
        {printCredit(route.credit)}
        {route.source === "GeoFA" && (
          <>
            {" "}(<a href={GEOFA_TERMS_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">vilkår</a>)
          </>
        )}
      </p>
    </div>
  );
}

/** The "Ruter" section: search and filter the catalogue, or one chosen route. */
export function RuterPanel() {
  const setShowLayer = useRuterStore((s) => s.setShowLayer);
  const selected = useRuterStore((s) => s.selected);
  const loading = useRuterStore((s) => s.loading);
  const error = useRuterStore((s) => s.error);
  const selectedKey = useRuterStore((s) => s.selectedKey);

  // The lines are on the map while the panel is open.
  useEffect(() => {
    setShowLayer(true);
    return () => setShowLayer(false);
  }, [setShowLayer]);

  if (selectedKey && loading) return <p className="text-sm text-text-muted" aria-live="polite">Henter ruten …</p>;
  if (selectedKey && error) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
        <button type="button" onClick={() => void useRuterStore.getState().select(null)} className={`text-sm ${LINK_CLASS}`}>← Alle ruter</button>
      </div>
    );
  }
  return selected ? <RouteDetailView route={selected} /> : <RouteList />;
}
