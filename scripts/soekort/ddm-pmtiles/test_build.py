"""Run inside kort-ddm with python3 /scripts/test_build.py."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

import numpy as np

from osgeo import ogr
from build import write_soundings
from clip import clip


class Clipping(unittest.TestCase):
    def test_sea_excludes_land_and_lake_keeps_only_water(self):
        ds = ogr.GetDriverByName("MEM").CreateDataSource("")
        layer = ds.CreateLayer("mask", geom_type=ogr.wkbMultiPolygon)
        feature = ogr.Feature(layer.GetLayerDefn())
        feature.SetGeometry(ogr.CreateGeometryFromWkt("MULTIPOLYGON (((0 0,1 0,1 1,0 1,0 0)))"))
        layer.CreateFeature(feature)
        band = ogr.CreateGeometryFromWkt("POLYGON ((0 0,3 0,3 1,0 1,0 0))")
        with TemporaryDirectory() as work, patch("clip.mask", return_value=ds):
            src, dst = Path(work, "in"), Path(work, "out")
            src.write_text(json.dumps({"geometry": json.loads(band.ExportToJson())}))
            for lake, area, west in [(False, 2, 1), (True, 1, 0)]:
                clip(work, str(src), str(dst), lake, None)
                result = ogr.CreateGeometryFromJson(json.dumps(json.loads(dst.read_text())["geometry"]))
                self.assertAlmostEqual(result.GetArea(), area)
                self.assertAlmostEqual(result.GetEnvelope()[0], west)


class Soundings(unittest.TestCase):
    def test_partial_block_keeps_a_measured_value_clear_of_the_shore(self):
        grid = np.full((10, 10), np.nan, dtype=np.float32)
        grid[:, 2:8] = 7.5
        grid[:, 2] = 0.1  # edge of the survey
        grid[5, 5] = 3.25
        out = Mock()
        count = write_soundings(grid, grid, (4100000, 50, 0, 3100000, 0, -50), 500, out)
        self.assertEqual(count, 1)
        self.assertEqual(out.write.call_args.args[0], {"k": "g", "src": "ddm", "d": 3.2})


if __name__ == "__main__":
    unittest.main()
