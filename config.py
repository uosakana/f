from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np


@dataclass
class PhysicsConfig:
    q: float = 1.602e-19
    kb: float = 1.38e-23
    T: float = 300.0
    n: float = 1.4
    m: float = 2.4

    @property
    def A(self) -> float:
        return self.q / (self.kb * self.T)

    @property
    def v_th(self) -> float:
        return self.kb * self.T / self.q


@dataclass
class FittingConfig:
    neg_voltage_threshold: float = -0.2
    pos_voltage_threshold: float = 0.1
    voltage_zero_atol: float = 1e-12
    current_noise_floor: float = 1e-11
    boundary_relative_tol: float = 1e-3


@dataclass
class OptimizationConfig:
    multistart_points: int = 10
    method: str = "multistart"
    use_log_parameters: bool = True
    least_squares_loss: str = "linear"
    loss_f_scale: float = 1.0
    staged_fallback: bool = True
    target_rel_error: float = 3.0
    target_max_error: float = 5.0
    max_attempts: int = 5
    max_retries: int = 2
    min_retry_improvement: float = 0.01
    random_seed: int = 12345


@dataclass
class RegularizationConfig:
    lambda_: float = 0.0
    prior: np.ndarray = field(default_factory=lambda: np.zeros(4, dtype=float))


@dataclass
class ParallelConfig:
    use: bool = False
    pool_size: int | None = None


@dataclass
class Config:
    physics: PhysicsConfig = field(default_factory=PhysicsConfig)
    fitting: FittingConfig = field(default_factory=FittingConfig)
    optimization: OptimizationConfig = field(default_factory=OptimizationConfig)
    regularization: RegularizationConfig = field(default_factory=RegularizationConfig)
    parallel: ParallelConfig = field(default_factory=ParallelConfig)


def load_config() -> Config:
    return Config()
