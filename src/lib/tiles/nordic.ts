import { DATAFORSYNINGEN_TOKEN } from "@/lib/map/styles";
import { tileBBox3857, type TileCoord } from "./bbox";

// Server only. No part of the upstream URL comes from a query parameter.
export function nordicTileUrl(layer: string, tile: TileCoord): string {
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
