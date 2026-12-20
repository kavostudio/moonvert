import json
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path


class GeoConversionTest(unittest.TestCase):
    def test_kmz_with_nested_kml_to_geojson(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "places.kmz"
            output = source.with_suffix(".geojson")
            with zipfile.ZipFile(source, "w") as archive:
                archive.writestr(
                    "maps/places.kml",
                    '<kml xmlns="http://www.opengis.net/kml/2.2"><Document>'
                    "<Placemark><Point><coordinates>10,20</coordinates></Point>"
                    "</Placemark></Document></kml>",
                )

            result = subprocess.run(
                [
                    sys.executable,
                    Path(__file__).with_name("convert_geo.py"),
                    source,
                    output,
                    "kmz",
                    "geojson",
                ],
                capture_output=True,
                text=True,
            )
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            features = json.loads(output.read_text())["features"]
            self.assertEqual(len(features), 1)
            self.assertEqual(features[0]["geometry"]["coordinates"][:2], [10, 20])
