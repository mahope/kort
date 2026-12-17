"""Symbol rules for marks.py; needs no GDAL. Run with python3 test_marks.py."""
import unittest

from marks import classify


def tags(kind, **extra):
    return {"seamark:type": kind, **{k.replace("__", ":"): v for k, v in extra.items()}}


class ClassifyTest(unittest.TestCase):
    def test_lateral_marks_follow_their_category_then_colour(self):
        self.assertEqual(classify(tags("buoy_lateral", seamark__buoy_lateral__category="port")), ("port", 0, 0))
        self.assertEqual(classify(tags("buoy_lateral", seamark__buoy_lateral__category="starboard")), ("starboard", 0, 0))
        self.assertEqual(classify(tags("buoy_lateral", seamark__buoy_lateral__colour="green")), ("starboard", 0, 0))
        # A preferred-channel mark keeps the shape of its main body (IALA A).
        self.assertEqual(classify(tags("buoy_lateral", seamark__buoy_lateral__category="preferred_channel_port"))[0], "starboard")
        self.assertEqual(classify(tags("buoy_lateral", seamark__buoy_lateral__category="preferred_channel_starboard"))[0], "port")

    def test_cardinal_and_other_navigation_marks(self):
        for quadrant in ("north", "east", "south", "west"):
            self.assertEqual(classify(tags("buoy_cardinal", seamark__buoy_cardinal__category=quadrant))[0], quadrant)
        self.assertEqual(classify(tags("buoy_cardinal"))[0], "other")
        self.assertEqual(classify(tags("buoy_isolated_danger"))[0], "danger")
        self.assertEqual(classify(tags("buoy_safe_water"))[0], "safe")
        self.assertEqual(classify(tags("buoy_special_purpose"))[0], "special")

    def test_beacons_lights_and_non_navigation_buoys(self):
        self.assertEqual(classify(tags("beacon_lateral", seamark__beacon_lateral__category="port")), ("port", 1, 0))
        self.assertEqual(classify(tags("buoy_lateral", seamark__buoy_lateral__category="port", seamark__light__colour="red")), ("port", 0, 1))
        self.assertEqual(classify(tags("light_minor")), ("light", 0, 1))
        self.assertEqual(classify(tags("buoy_mooring", seamark__buoy_mooring__colour="yellow"))[0], "other")
        self.assertIsNone(classify(tags("harbour")))


if __name__ == "__main__":
    unittest.main()
