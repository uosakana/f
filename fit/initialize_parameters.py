from __future__ import annotations

import numpy as np
from scipy.optimize import least_squares
from scipy.special import lambertw


def _as_vector(values) -> np.ndarray:
    return np.asarray(values, dtype=float).reshape(-1)


def _current_with_lambert_w(v: float, j0: float, rs: float, rsh: float, n: float, v_th: float) -> float:
    exponent = (rsh * (rs * j0 + v)) / (n * v_th * (rs + rsh))
    factor = (rs * rsh * j0) / (n * v_th * (rs + rsh))
    x = factor * np.exp(np.clip(exponent, -700.0, 700.0))
    w = lambertw(x).real
    return float((n * v_th / rs) * w - (rsh * j0 - v) / (rs + rsh))


def _solve_j0_for_point(v: float, current: float, rs: float, rsh: float, n: float, v_th: float) -> float:
    def residual(arr: np.ndarray) -> np.ndarray:
        j0 = float(arr[0])
        return np.array([_current_with_lambert_w(v, j0, rs, rsh, n, v_th) - current])

    starts = np.array([1e-9, 1e-12, 1e-6], dtype=float)
    best_x = starts[0]
    best_cost = np.inf
    for start in starts:
        result = least_squares(
            residual,
            x0=np.array([start]),
            bounds=(np.array([1e-12]), np.array([1e-6])),
            method="trf",
            ftol=1e-12,
            xtol=1e-12,
            gtol=1e-12,
            max_nfev=500,
        )
        cost = 2.0 * result.cost
        if result.success and cost < best_cost:
            best_cost = cost
            best_x = float(result.x[0])
    return float(best_x)


def initialize_parameters(data_v: np.ndarray, data_jd: np.ndarray, config) -> dict[str, np.ndarray]:
    data_v = _as_vector(data_v)
    data_jd = _as_vector(data_jd)
    print("Estimating initial parameters with Lambert W...")

    pos_idx = np.where(data_v > 0.2)[0]
    if pos_idx.size >= 2:
        max_idx = int(np.argmax(data_v))
        if max_idx > 0 and data_jd[max_idx] != data_jd[max_idx - 1]:
            rs_est = abs((data_v[max_idx] - data_v[max_idx - 1]) / (data_jd[max_idx] - data_jd[max_idx - 1]))
        else:
            rs_est = 1e3
    else:
        rs_est = 1e3

    neg_idx = np.where(data_v < -0.2)[0]
    if neg_idx.size >= 2:
        slope, _ = np.polyfit(data_v[neg_idx], data_jd[neg_idx], 1)
        rsh_est = abs(1.0 / slope) if slope != 0 else 1e7
    else:
        rsh_est = 1e7

    n = config.physics.n
    v_th = config.physics.v_th
    j0_values: list[float] = []
    mid_pos_idx = np.where((data_v > 0.1) & (data_v < 0.25))[0]
    for idx in mid_pos_idx:
        j0_values.append(_solve_j0_for_point(float(data_v[idx]), float(data_jd[idx]), rs_est, rsh_est, n, v_th))

    j0_est = float(np.median(j0_values)) if j0_values else 1e-9
    k_est = 5e-7

    lb = np.array([1e-12, 1e1, 1e5, 1e-10], dtype=float)
    ub = np.array([1e-6, 1e4, 1e10, 1e-5], dtype=float)
    scale_factors = np.array([1e-9, 1e3, 1e7, 1e-8], dtype=float)
    x0 = np.clip(np.array([j0_est, rs_est, rsh_est, k_est], dtype=float), lb, ub)

    print("Lambert W initial estimate:")
    print(f"J0 = {x0[0]:.6e} A")
    print(f"Rs = {x0[1]:.6e} Ohm")
    print(f"Rsh = {x0[2]:.6e} Ohm")
    print(f"k = {x0[3]:.6e}")

    return {"x0": x0, "lb": lb, "ub": ub, "scale_factors": scale_factors}
