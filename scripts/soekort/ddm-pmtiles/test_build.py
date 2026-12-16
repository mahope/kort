"""Run inside kort-ddm with python3 /scripts/test_build.py."""
import unittest
from unittest.mock import Mock

import numpy as np

from build import write_soundings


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
