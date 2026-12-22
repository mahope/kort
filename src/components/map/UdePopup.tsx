"use client";

import { useEffect, useState } from "react";
import { Popup, useMap } from "react-map-gl/maplibre";
import type { MapMouseEvent } from "maplibre-gl";
import {
  closedOn,
  isUdeKind,
  seasonText,
  SHOOTING_SCHEDULE_URL,
  UDE_KIND_IDS,
  UDE_KINDS,
  type UdeKindId,
} from "@/lib/ude/kinds";

/** What the popup shows: the clicked feature's properties and where it was clicked. */
export interface UdePlace {
  kind: UdeKindId;
  name?: string;
  description?: string;
  source?: string;
  url?: string;
  updatedAt?: string;
  season?: string;
  lng: number;
  lat: number;
}

const LAYER_SUFFIXES = ["-icon", "-fill", "-label"];
/** Facilities before areas: a shelter inside a state forest is what was clicked. At most two, so the popup fits a phone. */
const POINT_FIRST = (id: string) => (id.endsWith("-icon") ? 0 : 1);

function str(v: unknown): string | undefined {
  return typeof v === "string" && v ? v : undefined;
}

/** The features under a click, as places, facilities first. Exported for the tests. */
export function udePlacesAt(
  features: { layer: { id: string }; properties: Record<string, unknown> | null }[],
  lng: number,
  lat: number
): UdePlace[] {
  return [...features]
    .sort((a, b) => POINT_FIRST(a.layer.id) - POINT_FIRST(b.layer.id))
    .flatMap((f) => {
      const p = f.properties ?? {};
      const kind = str(p.kind);
      if (!kind || !isUdeKind(kind)) return [];
      return [{
        kind,
        name: str(p.name),
        description: str(p.description),
        source: str(p.source),
        url: str(p.url),
        updatedAt: str(p.updatedAt),
        season: str(p.season),
        lng,
        lat,
      }];
    })
    .filter((place, i, all) => all.findIndex((o) => o.kind === place.kind && o.name === place.name) === i);
}

function licenceOf(source: string | undefined): string {
  if (!source) return "";
  return source.startsWith("OpenStreetMap") ? "ODbL" : "CC BY 4.0";
}

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return y && m && d ? `${d}.${m}.${y}` : iso;
}

/** One place in the popup. Exported for the tests. */
export function UdePlaceDetails({ place, today }: { place: UdePlace; today: Date }) {
  const info = UDE_KINDS[place.kind];
  const closed = closedOn(place.season, today);
  const osmLink = place.url?.startsWith("https://www.openstreetmap.org/");
  return (
    <div className="mb-2 last:mb-0">
      <p className="font-semibold">{place.name ?? info.singular}</p>
      {place.name && <p className="text-slate-600">{info.singular}</p>}
      {closed && place.season && (
        <p className="mt-1 font-semibold text-red-700">
          Lukket i dag. Åbent i sæsonen {seasonText(place.season)}.
        </p>
      )}
      {!closed && place.season && <p className="mt-1">Åbent i sæsonen {seasonText(place.season)}.</p>}
      {place.description && <p className="mt-1">{place.description}</p>}
      {info.rule && <p className="mt-1">{info.rule}</p>}
      <p className="mt-1 space-x-2">
        {place.url && !osmLink && (
          <a href={place.url} target="_blank" rel="noopener noreferrer" className="underline">
            Mere om stedet
          </a>
        )}
        {info.infoUrl && (
          <a href={info.infoUrl} target="_blank" rel="noopener noreferrer" className="underline">
            {place.kind === "militaer" ? "Adgang til Forsvarets arealer" : "Reglerne"}
          </a>
        )}
        {place.kind === "militaer" && (
          <a href={SHOOTING_SCHEDULE_URL} target="_blank" rel="noopener noreferrer" className="underline">
            Skydetider
          </a>
        )}
      </p>
      <p className="mt-1 text-slate-600">
        Kilde:{" "}
        {osmLink ? (
          <a href={place.url} target="_blank" rel="noopener noreferrer" className="underline">
            {place.source}
          </a>
        ) : (
          place.source
        )}
        {place.source ? ` (${licenceOf(place.source)})` : ""}
        {place.updatedAt ? `, opdateret ${formatDate(place.updatedAt)}` : ""}
      </p>
    </div>
  );
}

/**
 * Click a shelter, fire place, area or other Friluftsliv feature: name, short
 * description, whether it is closed today, the access rule in plain Danish and
 * the source with a link.
 */
export function UdePopup() {
  const { current: mapRef } = useMap();
  const [places, setPlaces] = useState<UdePlace[]>([]);

  useEffect(() => {
    const map = mapRef?.getMap();
    if (!map) return;
    const layerIds = () =>
      UDE_KIND_IDS.flatMap((k) => LAYER_SUFFIXES.map((s) => `${k}-overlay${s}`)).filter((id) => map.getLayer(id));
    const onClick = (e: MapMouseEvent) => {
      const layers = layerIds();
      if (!layers.length) return;
      const features = map.queryRenderedFeatures(e.point, { layers });
      const found = udePlacesAt(features, e.lngLat.lng, e.lngLat.lat).slice(0, 2);
      if (found.length) setPlaces(found);
    };
    // Only undo a pointer we set ourselves, so other layers' cursors are left alone.
    let ours = false;
    const onMove = (e: MapMouseEvent) => {
      const layers = layerIds().filter((id) => id.endsWith("-icon"));
      const hit = layers.length > 0 && map.queryRenderedFeatures(e.point, { layers }).length > 0;
      if (hit && !ours) map.getCanvas().style.cursor = "pointer";
      else if (!hit && ours) map.getCanvas().style.cursor = "";
      ours = hit;
    };
    map.on("click", onClick);
    map.on("mousemove", onMove);
    return () => {
      map.off("click", onClick);
      map.off("mousemove", onMove);
      if (ours) map.getCanvas().style.cursor = "";
    };
  }, [mapRef]);

  const [first] = places;
  if (!first) return null;
  return (
    <Popup longitude={first.lng} latitude={first.lat} onClose={() => setPlaces([])} maxWidth="280px">
      <div className="text-xs text-slate-900">
        {places.map((place, i) => (
          <UdePlaceDetails key={`${place.kind}-${place.name ?? i}`} place={place} today={new Date()} />
        ))}
      </div>
    </Popup>
  );
}
