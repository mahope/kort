import { DATAFORSYNINGEN_TOKEN } from "@/lib/map/styles";
import { tileBBox3857, type TileCoord } from "./bbox";

// Server only. No part of the upstream URL comes from a query parameter.
export function nordicTileUrl(layer: string, tile: TileCoord): string {
  const { z, x, y } = tile;
  if (layer === "mapant") return `https://www.mapant.fi/wmts/wmts_EPSG3857.php?z=${z}&x=${x}&y=${y}`;
  if (layer === "fi") {
    const key = process.env.NLS_API_KEY?.trim();
    if (!key) throw new Error("NLS unavailable");
    return "https://avoin-karttakuva.maanmittauslaitos.fi/avoin/wmts/1.0.0/maastokartta/default/" +
      `WGS84_Pseudo-Mercator/${z}/${y}/${x}.png?api-key=${encodeURIComponent(key)}`;
  }
  const bbox = tileBBox3857(tile);
  if (layer === "fo") {
    return "https://gis.us.fo/arcgis/rest/services/topo/topo_20/MapServer/export" +
      `?bbox=${bbox}&bboxSR=3857&imageSR=3857&size=256,256&format=png&f=image`;
  }
  if (layer === "gl") {
    return "https://api.dataforsyningen.dk/wms/gl_aabent_land?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap" +
      "&SRS=EPSG:3857&WIDTH=256&HEIGHT=256&LAYERS=gl_aabent_land&STYLES=&FORMAT=image/png" +
      `&BBOX=${bbox}&token=${encodeURIComponent(DATAFORSYNINGEN_TOKEN)}`;
  }
  throw new Error("Unknown tile layer");
}
