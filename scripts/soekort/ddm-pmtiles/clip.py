"""Intersect depth features with mapped water before tile simplification."""
import json
import math
import os
import subprocess
from collections import defaultdict

from osgeo import ogr

LAND = "https://osmdata.openstreetmap.de/download/land-polygons-split-4326.zip"
DENMARK = "https://download.geofabrik.de/europe/denmark/denmark-latest.osm.pbf"


def cells(g):
    west, east, south, north = g.GetEnvelope()
    for x in range(math.floor(west * 10), math.floor(east * 10) + 1):
        for y in range(math.floor(south * 10), math.floor(north * 10) + 1):
            yield x, y


def mask(work, lakes, fetch):
    path = os.path.join(work, "water.gpkg" if lakes else "land.gpkg")
    if not os.path.exists(path):
        if lakes:
            pbf = fetch(DENMARK, os.path.join(work, "dk.osm.pbf"))
            args = [pbf, "multipolygons", "-where", "natural='water' OR landuse='reservoir'"]
        else:
            land = fetch(LAND, os.path.join(work, "land.zip"))
            args = ["/vsizip/" + os.path.abspath(land) + "/land-polygons-split-4326/land_polygons.shp",
                    "-spat", "2", "52", "18", "61"]
        tmp = path + ".tmp.gpkg"
        subprocess.run(["ogr2ogr", "-overwrite", "-nln", "mask", "-select", "", "-makevalid",
                        "-nlt", "PROMOTE_TO_MULTI", tmp, *args], check=True)
        os.replace(tmp, path)
    ds = ogr.Open(path)
    layer = ds.GetLayer()
    if not layer.GetFeatureCount():
        raise ValueError(f"Empty mask: {path}")
    return ds


def parts(g, kind):
    if g.IsEmpty():
        return
    if g.GetGeometryName() in (kind, "MULTI" + kind):
        yield g
    elif g.GetGeometryName() == "GEOMETRYCOLLECTION":
        for child in g:
            yield from parts(child, kind)


def clip(work, source, target, lakes, fetch):
    ds = mask(work, lakes, fetch)
    layer = ds.GetLayer()
    # The split coast has overlapping edges. Union only the pieces touching
    # each feature. Reuse prepared geometries for the many short lines/points.
    index = defaultdict(list)
    if not lakes:
        for f in layer:
            polygon = f.GetGeometryRef().Clone()
            entry = (polygon, polygon.CreatePreparedGeometry())
            for cell in cells(polygon):
                index[cell].append(entry)
    with open(source) as src, open(target + ".part", "w") as out:
        for line in src:
            feature = json.loads(line)
            g = ogr.CreateGeometryFromJson(json.dumps(feature["geometry"]))
            kind = g.GetGeometryName().removeprefix("MULTI")
            if lakes:
                layer.SetSpatialFilter(g)
                hits = [f.GetGeometryRef().Clone() for f in layer]
            else:
                nearby = {id(p): (p, test) for cell in cells(g) for p, test in index[cell]}
                hits = [p for p, test in nearby.values() if test.Intersects(g)]
            if not hits:
                if not lakes:
                    out.write(line)
                continue
            if kind == "POINT":
                if lakes:
                    out.write(line)
                continue
            if len(hits) == 1:
                area = hits[0]
            else:
                masks = ogr.Geometry(ogr.wkbMultiPolygon)
                for hit in hits:
                    for p in hit:
                        masks.AddGeometry(p)
                area = masks.UnionCascaded()
            if kind == "POLYGON" and not g.IsValid():
                g = g.Buffer(0)  # Repair self-touching contour rings before overlay.
            result = g.Intersection(area) if lakes else g.Difference(area)
            for geom in parts(result, kind):
                feature["geometry"] = json.loads(geom.ExportToJson(["COORDINATE_PRECISION=6"]))
                out.write(json.dumps(feature, separators=(",", ":")) + "\n")
    os.replace(target + ".part", target)
