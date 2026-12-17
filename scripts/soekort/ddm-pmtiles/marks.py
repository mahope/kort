"""Extract buoy, beacon and light positions from the same Geofabrik Denmark PBF as clip.py.

Each point keeps only its chart symbol (IALA region A), so the app can draw the
shape a paper chart uses: `mark` is the symbol class, `b` is 1 for a fixed
beacon (a stake or withy) instead of a floating buoy, and `l` is 1 when the
mark carries a light.

Usage: marks.py <denmark.osm.pbf> <soemaerker.geojson>
"""
import json
import re
import sys

LATERAL = {
    "port": "port",
    "starboard": "starboard",
    # Preferred-channel marks keep the colour of their main body.
    "preferred_channel_port": "starboard",
    "preferred_channel_starboard": "port",
}
CARDINAL = {"north", "east", "south", "west"}
SHAPE_BY_COLOUR = {"red": "port", "green": "starboard", "yellow": "special"}


def classify(tags):
    """Return (mark, beacon, lit) for a seamark point, or None to skip it."""
    kind = tags.get("seamark:type", "")
    lit = int(any(k.startswith("seamark:light") for k in tags))
    if kind in ("light_major", "light_minor", "light", "light_vessel", "light_float"):
        return "light", 0, 1
    prefix, _, role = kind.partition("_")
    if prefix not in ("buoy", "beacon"):
        return None
    beacon = int(prefix == "beacon")
    category = tags.get(f"seamark:{kind}:category", "")
    colour = tags.get(f"seamark:{kind}:colour", "").split(";")[0]
    if role == "lateral":
        mark = LATERAL.get(category) or SHAPE_BY_COLOUR.get(colour, "other")
    elif role == "cardinal":
        mark = category if category in CARDINAL else "other"
    elif role == "isolated_danger":
        mark = "danger"
    elif role == "safe_water":
        mark = "safe"
    elif role == "special_purpose":
        mark = "special"
    else:
        # Mooring, installation and other buoys are not navigation marks:
        # a yellow mooring buoy must not get the special mark's cross.
        mark = "other"
    return mark, beacon, lit


def main(src, dst):
    from osgeo import ogr

    ogr.UseExceptions()
    ds = ogr.Open(src)
    ds.ExecuteSQL("SET interest_layers = points")
    points = ds.GetLayerByName("points")
    points.SetAttributeFilter("other_tags LIKE '%seamark:type%'")
    features = []
    for point in points:
        tags = dict(re.findall(r'"([^"]+)"=>"([^"]+)"', point["other_tags"]))
        found = classify(tags)
        if not found:
            continue
        mark, beacon, lit = found
        props = {"mark": mark}
        if beacon:
            props["b"] = 1
        if lit and mark != "light":
            props["l"] = 1
        g = point.GetGeometryRef()
        features.append({"type": "Feature", "properties": props,
                         "geometry": {"type": "Point", "coordinates": [round(g.GetX(), 6), round(g.GetY(), 6)]}})
    if not features:
        raise SystemExit("No seamarks in the source")
    with open(dst, "w") as out:
        json.dump({"type": "FeatureCollection", "features": features}, out, separators=(",", ":"))
    print(len(features), "marks")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
