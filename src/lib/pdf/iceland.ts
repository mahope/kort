import type { FeatureCollection, MultiLineString } from "geojson";
import type { LngLatBounds } from "maplibre-gl";

// GeoServer rounds WGS84 GeoJSON to four decimals (up to 11 m). Request
// projected metres instead and convert to lon/lat after decoding.
export async function icelandContours(bounds: LngLatBounds): Promise<FeatureCollection<MultiLineString>> {
  const params = new URLSearchParams({
    service: "WFS", version: "2.0.0", request: "GetFeature",
    typeNames: "IS_50V:haedarlinur", propertyName: "geom,haeddypimetrar",
    outputFormat: "application/json", srsName: "EPSG:3857",
    bbox: bounds.toArray().flat().join(",") + ",EPSG:4326", count: "3000",
  });
  const response = await fetch(`https://gis.lmi.is/geoserver/ows?${params}`, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error("Islands højdekurver kunne ikke hentes.");
  const data: FeatureCollection<MultiLineString, { haeddypimetrar: number }> & { numberMatched: number } =
    await response.json();
  if (data.numberMatched !== data.features.length) {
    throw new Error("For mange islandske højdekurver. Vælg et mindre udsnit.");
  }
  const radius = 6378137;
  return {
    type: "FeatureCollection",
    features: data.features.map(({ properties, geometry }) => ({
      type: "Feature",
      properties: { h: properties.haeddypimetrar },
      geometry: {
        type: "MultiLineString",
        coordinates: geometry.coordinates.map(line => line.map(([x, y]) => [
          x / radius * 180 / Math.PI, Math.atan(Math.sinh(y / radius)) * 180 / Math.PI,
        ])),
      },
    })),
  };
}
