"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMapStore } from "@/stores/mapStore";
import { usePrintStore } from "@/stores/printStore";
import { useOfflineStore, type OfflineArea } from "@/stores/offlineStore";
import { useUiStore } from "@/stores/uiStore";
import {
  archiveSize,
  areaTilePlan,
  checkStart,
  formatBytes,
  isBaseLayerSaveable,
  offlineLayerIds,
  OFFLINE_MAX_ZOOM,
  OFFLINE_MIN_ZOOM,
  confirmReason,
  MAX_TILE_COUNT,
} from "@/lib/offline/tiles";
import { dropEvictedAreas, savedChart, updateSavedCharts, urlsOnlyIn } from "@/lib/offline/areas";
import { deleteTiles, downloadTiles, type DownloadProgress } from "@/lib/offline/download";
import { SOEKORT_URL } from "@/lib/map/soekortStyle";
import { soekortOffline, usesNordicTopo } from "@/lib/map/sources";
import { useMapRegion } from "@/lib/hooks/useMapRegion";

const LAYER_LABELS: Record<string, string> = {
  dtk25: "Topografisk kort",
  ortofoto: "Ortofoto",
  historisk_hoeje: "Høje Målebordsblade",
  historisk_lave: "Lave Målebordsblade",
  contours: "Højdekurver",
  hillshade: "Skyggekort",
  stednavne: "Stednavne",
  matrikel: "Matrikelskel",
  soekort: "Søkort",
  okort: "Orienteringskort (beta)",
};

type Phase = "idle" | "running" | "paused";

export function OfflinePanel() {
  const baseLayer = useMapStore((s) => s.baseLayer);
  const overlays = useMapStore((s) => s.overlays);
  const frameBounds = usePrintStore((s) => s.frameBounds);
  const areas = useOfflineStore((s) => s.areas);
  const addArea = useOfflineStore((s) => s.addArea);
  const removeArea = useOfflineStore((s) => s.removeArea);
  const addToast = useUiStore((s) => s.addToast);

  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  // Confirmation holds for one specific plan: changing it asks again.
  const [confirmedFor, setConfirmedFor] = useState<string | null>(null);
  const [available, setAvailable] = useState<number | null>(null);
  // The list lives in localStorage, the tiles in Cache Storage: drop areas the
  // browser has evicted or cleared.
  useEffect(() => {
    if (typeof caches === "undefined") return;
    let alive = true;
    (async () => {
      const missing = await dropEvictedAreas();
      if (alive && missing.length > 0) {
        addToast("info", "Et gemt område er ikke længere i browserens lager og er fjernet fra listen");
      }
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pausedRef = useRef(false);
  const cancelledRef = useRef(false);

  // Outside Denmark the base is Kartverket/OpenTopoMap, which may not be bulk-saved.
  const region = useMapRegion();
  const nordic = usesNordicTopo(baseLayer, region);
  const layerIds = useMemo(
    () => offlineLayerIds(baseLayer, overlays).filter((id) => !(nordic && id === baseLayer)),
    [baseLayer, overlays, nordic]
  );
  const outdated = areas.some((area) => {
    const url = savedChart(area);
    return url && url !== SOEKORT_URL;
  });
  const hasArchive = layerIds.includes("soekort") || outdated;
  const [fileBytes, setFileBytes] = useState<number | null>(null);
  useEffect(() => {
    if (!hasArchive) return;
    const controller = new AbortController();
    void archiveSize(SOEKORT_URL, controller.signal).then((bytes) => {
      if (!controller.signal.aborted) setFileBytes(bytes);
    });
    return () => controller.abort();
  }, [hasArchive]);
  const unknownSize = layerIds.includes("soekort") && fileBytes === null;
  const { urls, bytes: estimated } = useMemo(
    () => (frameBounds ? areaTilePlan(frameBounds, layerIds, fileBytes ?? 0) : { urls: [], bytes: 0 }),
    [frameBounds, layerIds, fileBytes]
  );
  const check = checkStart(urls.length, estimated, available);

  // Free quota, re-read whenever the plan changes (and after a run).
  useEffect(() => {
    let alive = true;
    navigator.storage?.estimate?.().then((e) => {
      if (alive && e.quota !== undefined && e.usage !== undefined) {
        setAvailable(Math.max(0, e.quota - e.usage));
      }
    });
    return () => {
      alive = false;
    };
  }, [urls.length, phase, areas.length]);

  const planKey = `${estimated}:${urls.length}:${layerIds.join(",")}`;
  const confirmed = confirmedFor === planKey;

  const baseSaveable = !nordic && isBaseLayerSaveable(baseLayer);
  const supported = typeof navigator !== "undefined" && "serviceWorker" in navigator;
  const canStart =
    supported &&
    phase === "idle" &&
    urls.length > 0 &&
    !check.tooLarge &&
    (!(check.needsConfirm || unknownSize) || confirmed);

  const start = async () => {
    if (!frameBounds) return;
    pausedRef.current = false;
    cancelledRef.current = false;
    setPhase("running");
    setProgress({ done: 0, failed: 0, total: urls.length, bytes: 0 });
    try {
      await navigator.storage?.persist?.();
      const run = () =>
        downloadTiles(
          urls,
          { cancelled: () => cancelledRef.current, paused: () => pausedRef.current },
          setProgress
        );
      // One download at a time across tabs keeps us within 6 requests in flight.
      const res = navigator.locks
        ? await navigator.locks.request("offline-download", run)
        : await run();
      if (res.cancelled) {
        const draft: OfflineArea = {
          id: "",
          createdAt: 0,
          bounds: frameBounds,
          layerIds,
          soekortUrl: layerIds.includes("soekort") ? SOEKORT_URL : undefined,
          tileCount: 0,
          bytes: 0,
        };
        const removable = new Set(urlsOnlyIn(draft, useOfflineStore.getState().areas));
        await deleteTiles(res.storedUrls.filter((u) => removable.has(u)));
        addToast("info", "Hentningen blev afbrudt, og de hentede fliser er fjernet");
      } else if (res.done === 0) {
        addToast("error", "Ingen fliser kunne hentes. Tjek forbindelsen og prøv igen");
      } else {
        addArea({
          id: `${Date.now()}`,
          createdAt: Date.now(),
          bounds: frameBounds,
          layerIds,
          soekortUrl: layerIds.includes("soekort") ? SOEKORT_URL : undefined,
          tileCount: res.done,
          bytes: res.bytes,
          failedCount: res.failed,
        });
        addToast(
          res.failed > 0 ? "error" : "success",
          res.rateLimited
            ? `Dataforsyningen bremsede hentningen. ${res.failed} fliser mangler: vent lidt og gem området igen`
            : res.failed > 0
              ? `Området er gemt, men ${res.failed} fliser mangler og kortet får huller offline`
              : "Området er gemt til offline brug"
        );
      }
    } catch (err) {
      addToast("error", `Kunne ikke gemme området: ${(err as Error).message}`);
    } finally {
      setPhase("idle");
      setProgress(null);
    }
  };

  const [updating, setUpdating] = useState(false);
  const update = async () => {
    setUpdating(true);
    try {
      if (navigator.locks) await navigator.locks.request("offline-download", updateSavedCharts);
      else await updateSavedCharts();
      addToast("success", "Søkortet er opdateret for alle gemte områder");
    } catch (err) {
      addToast("error", (err as Error).message);
    } finally {
      setUpdating(false);
    }
  };

  const remove = async (area: OfflineArea) => {
    const others = areas.filter((a) => a.id !== area.id);
    try {
      await deleteTiles(urlsOnlyIn(area, others));
      removeArea(area.id);
    } catch (err) {
      addToast("error", `Kunne ikke slette området: ${(err as Error).message}`);
    }
  };

  const pct = progress ? Math.round(((progress.done + progress.failed) / Math.max(1, progress.total)) * 100) : 0;

  return (
    <div className="space-y-3">
      {!supported && (
        <p className="text-xs text-text-muted">Din browser understøtter ikke offline-kort.</p>
      )}

      {baseLayer !== "none" && !baseSaveable && (
        <p className="text-xs text-text-secondary" role="note">
          {nordic
            ? "Kortene over Norge og Sverige (Kartverket, OpenTopoMap) må ikke hentes i bulk, så baggrundskortet gemmes ikke."
            : baseLayer === "osm"
            ? "OpenStreetMap-fliser må ikke hentes i bulk, så baggrundskortet gemmes ikke."
            : baseLayer === "okort"
            ? "Orienteringskortet kan ikke gemmes offline. Vælg fx Topografisk kort eller Ortofoto."
            : "Skærmkortet kan ikke gemmes offline. Vælg fx Topografisk kort eller Ortofoto."}
        </p>
      )}

      {layerIds.length > 0 && frameBounds && (
        <div className="text-xs text-text-secondary space-y-1">
          <p>
            Printrammen med en kant rundt om på zoom {OFFLINE_MIN_ZOOM}–{OFFLINE_MAX_ZOOM}:{" "}
            <span className="font-medium text-foreground">{urls.length.toLocaleString("da-DK")} fliser</span>,
            <span className="font-medium text-foreground">{unknownSize ? "ukendt størrelse" : `ca. ${formatBytes(estimated)}`}</span>
          </p>
          {layerIds.includes("okort") && <p>Begge skove gemmes i én fil (ca. 101 MB), der tælles som én flise.</p>}
          {layerIds.includes("soekort") && (
            <p>Søkortet gemmes som én fil for hele Danmark og tælles som én flise.</p>
          )}
          <p className="text-text-muted">
            Lag: {layerIds.map((id) => LAYER_LABELS[id] ?? id).join(", ")}
            {available !== null && <> · Ledig plads: {formatBytes(available)}</>}
          </p>
        </div>
      )}

      {check.exceedsQuota && phase === "idle" && (
        <p className="text-xs text-red-600 dark:text-red-400" role="alert">
          Der er sandsynligvis ikke plads nok i browseren til at gemme det her. Vælg færre lag, et mindre
          papirformat eller en større målestok.
        </p>
      )}
      {check.tooLarge && (
        <p className="text-xs text-red-600 dark:text-red-400" role="alert">
          Området er for stort (over {MAX_TILE_COUNT.toLocaleString("da-DK")} fliser). Vælg et mindre område.
        </p>
      )}
      {(check.needsConfirm || unknownSize) && !check.tooLarge && phase === "idle" && (
        <label className="flex items-start gap-2 text-xs cursor-pointer pointer-coarse:min-h-11 pointer-coarse:items-center">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmedFor(e.target.checked ? planKey : null)}
            className="mt-0.5 accent-primary"
          />
          <span>
            Jeg vil hente {urls.length.toLocaleString("da-DK")} fliser
            {unknownSize ? ", selv om søkortets størrelse er ukendt" : `, ca. ${formatBytes(estimated)} (${confirmReason(urls.length, estimated)})`}
          </span>
        </label>
      )}

      {phase === "idle" ? (
        <button
          type="button"
          disabled={!canStart || updating}
          onClick={start}
          className="px-3 py-1.5 rounded text-xs bg-primary text-on-primary hover:bg-primary-hover transition-colors disabled:opacity-50 pointer-coarse:min-h-11"
        >
          Gem området
        </button>
      ) : (
        <div className="space-y-2">
          <progress
            value={pct}
            max={100}
            aria-label="Fremdrift for hentning af fliser"
            className="w-full h-2"
          />
          <p className="text-xs text-text-secondary" aria-live="polite">
            {progress?.done ?? 0} af {progress?.total ?? 0} fliser · {formatBytes(progress?.bytes ?? 0)}
            {progress && progress.failed > 0 ? ` · ${progress.failed} fejlede` : ""}
            {phase === "paused" ? " · sat på pause" : ""}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                pausedRef.current = phase === "running";
                setPhase(phase === "running" ? "paused" : "running");
              }}
              className="px-2 py-1 rounded text-xs border border-border hover:border-text-muted transition-colors pointer-coarse:min-h-11"
            >
              {phase === "running" ? "Pause" : "Fortsæt"}
            </button>
            <button
              type="button"
              onClick={() => {
                cancelledRef.current = true;
              }}
              className="px-2 py-1 rounded text-xs border border-border hover:border-text-muted transition-colors pointer-coarse:min-h-11"
            >
              Afbryd
            </button>
          </div>
        </div>
      )}

      {outdated && (
        <div className="space-y-2 text-xs">
          <p>Gamle søkort skal opdateres, før du kan se dybderne offline. Opdateringen gælder alle gemte områder.</p>
          {soekortOffline(SOEKORT_URL).offlineFile && (
            <button type="button" onClick={update} disabled={!supported || updating || phase !== "idle"}
              className="px-3 py-1.5 rounded bg-primary text-on-primary hover:bg-primary-hover disabled:opacity-50 pointer-coarse:min-h-11">
              {updating ? "Henter søkort…" : `Opdater søkort (${fileBytes ? formatBytes(fileBytes) : "ukendt størrelse"})`}
            </button>
          )}
        </div>
      )}

      {areas.length > 0 && (
        <ul className="space-y-1" aria-label="Gemte områder">
          {areas.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 text-xs">
              <span>
                {new Date(a.createdAt).toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" })}
                {" · "}
                {a.layerIds.map((id) => LAYER_LABELS[id] ?? id).join(", ")}
                <span className="text-text-muted">
                  {" · "}
                  {a.tileCount === 1 ? "1 fil" : `${a.tileCount.toLocaleString("da-DK")} fliser`}, {formatBytes(a.bytes)}
                  {a.failedCount ? ` · ${a.failedCount.toLocaleString("da-DK")} mangler` : ""}
                </span>
              </span>
              <button
                type="button"
                onClick={() => remove(a)}
                disabled={phase !== "idle" || updating}
                className="px-2 py-1 rounded border border-border hover:border-text-muted transition-colors disabled:opacity-50 pointer-coarse:min-h-11"
              >
                Slet
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[10px] pointer-coarse:text-xs text-text-muted">
        Fliserne hentes højst seks ad gangen fra Dataforsyningen og bruges af kortet uden net. PDF kræver
        stadig internet.
      </p>
    </div>
  );
}
