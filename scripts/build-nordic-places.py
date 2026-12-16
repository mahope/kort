"""Build the prefix index from GeoNames GL, FO, IS and FI country dumps.

Download https://download.geonames.org/export/dump/{GL,FO,IS,FI}.zip
and run python3 scripts/build-nordic-places.py DIRECTORY.
"""
import gzip
import pathlib
import sys
import unicodedata
import zipfile


def fold(name):
    text = unicodedata.normalize("NFD", name.lower())
    return "".join(c for c in text if not unicodedata.combining(c)).translate(
        str.maketrans({"þ": "th", "ð": "d", "ø": "o", "æ": "ae"})
    )


rows = []
for country in ("GL", "FO", "IS", "FI"):
    with zipfile.ZipFile(pathlib.Path(sys.argv[1]) / (country + ".zip")) as archive:
        for line in archive.open(country + ".txt"):
            fields = line.decode().split("\t")
            gid, name, _, _, lat, lng, kind, feature = fields[:8]
            if kind not in "PTHLV" and feature not in ("HSTS", "HUT", "CAMP"):
                continue
            # Tie-break equal names by settlement, then population.
            rows.append((fold(name), kind != "P", -int(fields[14]), name, gid, country, lng, lat))

with open("data/nordic.tsv.gz", "wb") as out, gzip.GzipFile(fileobj=out, mode="wb", mtime=0) as gz:
    for key, _, _, name, gid, country, lng, lat in sorted(rows):
        gz.write(f"{key}\t{name}\t{gid}\t{country}\t{lng}\t{lat}\n".encode())
