from __future__ import annotations

import unittest
from types import SimpleNamespace

import numpy as np

from app.api_utils import fit_payload, parse_m_values
from config import load_config
from fit.core import evaluate_params
from fit.model import diode_model
from fit.parameter_schema import (
    BASE_EVALUATOR_KIND,
    POST_FIT_EVALUATOR_KIND,
    fit_contract_payload,
    params_meta_from_values,
)


def _dataset(voltage: np.ndarray, current: np.ndarray) -> SimpleNamespace:
    return SimpleNamespace(
        data_v=voltage,
        data_jd=current,
        source={"path": "synthetic.csv", "mode": "test", "points": int(voltage.size)},
    )


class ApiPayloadContractTest(unittest.TestCase):
    def test_fit_contract_exposes_default_grids(self) -> None:
        contract = fit_contract_payload()

        self.assertEqual(contract["evaluator_kind"], BASE_EVALUATOR_KIND)
        self.assertEqual(contract["parameter_schema"]["parameters"][0]["name"], "J0")
        self.assertGreaterEqual(len(contract["defaults"]["n_values"]), 1)
        self.assertGreaterEqual(len(contract["defaults"]["m_values"]), 1)

    def test_parse_m_values_rejects_non_positive_values(self) -> None:
        with self.assertRaises(ValueError):
            parse_m_values("1.8, 0, 2.4")

    def test_base_fit_payload_exposes_manual_contract(self) -> None:
        config = load_config()
        voltage = np.linspace(-0.3, 0.3, 21)
        params = np.array([1e-9, 800.0, 5e7, 2e-8], dtype=float)
        current = diode_model(voltage, params, config)
        fit = evaluate_params(voltage, current, params, config, params_meta_from_values(params))

        payload = fit_payload(_dataset(voltage, current), fit)

        for key in (
            "dataset",
            "fit",
            "series",
            "diagnostics",
            "model_context",
            "parameter_schema",
            "manual_capability",
            "evaluator_kind",
        ):
            self.assertIn(key, payload)
        self.assertTrue(payload["manual_capability"]["can_evaluate"])
        self.assertEqual(payload["evaluator_kind"], BASE_EVALUATOR_KIND)
        self.assertEqual(payload["fit"]["series"], payload["series"])
        self.assertEqual(payload["parameter_schema"]["parameters"][0]["name"], "J0")

    def test_post_fit_payload_disables_manual_evaluate(self) -> None:
        config = load_config()
        voltage = np.linspace(-0.3, 0.3, 21)
        params = np.array([1e-9, 800.0, 5e7, 2e-8], dtype=float)
        current = diode_model(voltage, params, config)
        fit = evaluate_params(voltage, current, params, config, params_meta_from_values(params))
        fit.diagnostics["display_fit_source"] = POST_FIT_EVALUATOR_KIND
        fit.diagnostics["param_names"] = ["J01", "J02", "Rs", "Rsh", "k"]
        fit.fit_results["diagnostics"] = fit.diagnostics

        payload = fit_payload(_dataset(voltage, current), fit)

        self.assertFalse(payload["manual_capability"]["can_evaluate"])
        self.assertEqual(payload["evaluator_kind"], POST_FIT_EVALUATOR_KIND)
        self.assertNotIn("lower", payload["parameter_schema"]["parameters"][0])

    def test_four_parameter_post_fit_payload_does_not_reuse_base_bounds(self) -> None:
        config = load_config()
        voltage = np.linspace(-0.3, 0.3, 21)
        params = np.array([1e-9, 800.0, 5e7, 2e-8], dtype=float)
        current = diode_model(voltage, params, config)
        fit = evaluate_params(voltage, current, params, config, params_meta_from_values(params))
        fit.diagnostics["display_fit_source"] = POST_FIT_EVALUATOR_KIND
        fit.diagnostics["param_names"] = ["Jr", "Jd", "Rs", "Rsh"]
        fit.fit_results["diagnostics"] = fit.diagnostics

        payload = fit_payload(_dataset(voltage, current), fit)

        schema_params = payload["parameter_schema"]["parameters"]
        self.assertEqual([item["name"] for item in schema_params], ["Jr", "Jd", "Rs", "Rsh"])
        self.assertNotIn("lower", schema_params[0])
        self.assertNotIn("scale", schema_params[0])


if __name__ == "__main__":
    unittest.main()
