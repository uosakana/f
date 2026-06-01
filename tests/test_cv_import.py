from __future__ import annotations

import unittest
from pathlib import Path

from data_io.cv_import import summarize_cv_file


class CVImportTest(unittest.TestCase):
    def test_project_cv_file_is_diagnostic_shape_only(self) -> None:
        path = Path("cv.txt")
        self.assertTrue(path.exists(), "cv.txt fixture is expected in the project root")

        summary = summarize_cv_file(path, thickness_nm=300.0, area_cm2=0.045)
        metadata = summary.as_metadata()

        self.assertEqual(summary.point_count, 804)
        self.assertEqual(metadata["frequency_Hz"], 1000.0)
        self.assertEqual(metadata["capacitance_unit"], "F")
        self.assertEqual(metadata["smooth_method"], "30-point Savitzky-Golay")
        self.assertEqual(metadata["capacitance_quality"], "diagnostic_shape_only")
        self.assertEqual(metadata["epsilon_from_cv"], "rejected_for_now")
        self.assertEqual(metadata["field_width_from_cv"], "rejected_for_now")
        self.assertGreater(summary.estimated_epsilon_r_reverse_mid or 0.0, 100.0)


if __name__ == "__main__":
    unittest.main()
