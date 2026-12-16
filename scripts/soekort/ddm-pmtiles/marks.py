"""Extract only buoy/light positions from the same Geofabrik Denmark PBF as clip.py."""
import json
import re
import sys
from osgeo import ogr

ogr.UseExceptions()
ds = ogr.Open(sys.argv[1])
ds.ExecuteSQL("SET interest_layers = points")
points = ds.GetLayerByName("points")
points.SetAttributeFilter("other_tags LIKE '%seamark:type%'")
features = []
for point in points:
    tags = dict(re.findall(r'"([^"]+)"=>"([^"]+)"', point["other_tags"]))
    kind = tags.get("seamark:type", "")
    if kind.startswith("buoy_"):
        symbol = tags.get(f"seamark:{kind}:colour", "")
        if symbol not in ("green", "red", "yellow"):
            symbol = "buoy"
    elif kind in ("light_major", "light_minor", "light"):
        symbol = "light"
    else:
        continue
    g = point.GetGeometryRef()
    features.append({"type": "Feature", "properties": {"mark": symbol},
                     "geometry": {"type": "Point", "coordinates": [round(g.GetX(), 6), round(g.GetY(), 6)]}})
if not features:
    raise SystemExit("No seamarks in the source")
with open(sys.argv[2], "w") as out:
    json.dump({"type": "FeatureCollection", "features": features}, out, separators=(",", ":"))
print(len(features), "marks")
