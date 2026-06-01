from __future__ import annotations

import unittest

from ml.record_features import flatten_record
from ml.record_schema import normalize_record_payload


class RecordPayloadContractTest(unittest.TestCase):
    def test_normalize_record_reads_top_level_result_series(self) -> None:
        series = {
            "voltage": [-0.1, 0.0, 0.1],
            "measured": [1e-9, 2e-9, 3e-9],
            "fitted": [1.1e-9, 2.1e-9, 3.1e-9],
            "diode": [1e-10, 2e-10, 3e-10],
            "ohmic": [5e-10, 6e-10, 7e-10],
            "nonohmic": [4e-10, 5e-10, 6e-10],
            "relative_error": [10.0, 5.0, 3.0],
        }
        payload = {
            "result": {
                "schema_version": 1,
                "series": series,
                "evaluator_kind": "base_j0_rs_rsh_k",
                "model_context": {"display_fit_source": "strategy_fit"},
                "fit": {
                    "n": 1.4,
                    "m": 2.4,
                    "params": [1e-9, 800.0, 5e7, 2e-8],
                    "stats": {"mean": 6.0, "max": 12.0},
                    "diagnostics": {},
                },
            },
            "labels": {"accepted": True, "quality": "good"},
        }

        record = normalize_record_payload(payload, record_id="rec-1", saved_at="2026-06-01T00:00:00")
        row = flatten_record(record)

        self.assertEqual(record["component_series"]["point_count"], 3)
        self.assertEqual(record["result"]["fit"]["series"]["voltage"], series["voltage"])
        self.assertEqual(record["result"]["series"]["voltage"], series["voltage"])
        self.assertEqual(row["curve_points"], 3)
        self.assertEqual(row["evaluator_kind"], "base_j0_rs_rsh_k")
        self.assertEqual(row["display_fit_source"], "strategy_fit")
        self.assertEqual(row["n"], 1.4)


if __name__ == "__main__":
    unittest.main()
