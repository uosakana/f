# Model Branch Literature Audit

Date: 2026-06-21

This audit records the current model-branch formulas and literature support
state. It is intentionally descriptive only. Do not treat this document as a
formula change request.

## Files Read

- `fit/model.py`
- `fit/post_fit.py`
- `fit/cqd_heterointerface.py`
- `docs/LITERATURE_PRIORS_PBS_CQD_NORMAL_PD.md`

## Interpretation Levels

- `production equivalent circuit`: suitable as the default compact electrical
  fit when metadata and residual checks are ordinary.
- `first-stage physical candidate`: physically motivated enough to inspect as a
  possible final model, but still needs diagnostic evidence.
- `metadata-gated diagnostic`: has literature support, but physical
  interpretation requires device metadata such as stack, area, thickness, and
  units.
- `diagnostic only`: useful for viewing and comparing residual structure, not
  for final physical claims.
- `empirical residual only`: a numerical residual absorber with no direct
  mechanism claim.
- `should be renamed/replaced`: current name/mechanism is too strong for the
  implemented formula or source state.

## Notation

- `V`: measured applied voltage.
- `U`: internal voltage drop solved by the series-resistance root.
- `J(V)`: model current or current density returned by the model.
- `A`: code constant `config.physics.A = q / (kB*T)`.
- `Vt`: code constant `config.physics.v_th`.
- `m`, `n`: code physics exponents/factors from `config.physics`.

Most branches with series resistance solve an implicit equation of the form:

```text
J_branch(U) = (V - U) / Rs
J(V) = (V - U) / Rs
```

## Summary

| Branch | Code formula family | Direct literature support in code | Allowed interpretation | Recommended action |
| --- | --- | --- | --- | --- |
| `base_reference` / M0-M3 baseline | Shockley + shunt + empirical non-ohmic + series root | No exact DOI/equation in the read code | Production equivalent circuit for diode/Rs/Rsh; empirical residual only for k branch | Keep as default baseline; label k branch as empirical |
| M2 non-ohmic subbranch | `k*abs(U)^m*sign(U)` | None | Empirical residual only | Do not call it physical nonlinear leakage unless a direct source is added |
| `core_window_base` | Same baseline formula fitted only in the core voltage window | Same as baseline | Diagnostic only | Keep as model-limitation/extrapolation diagnostic |
| `constrained_double_diode` | Two diode branches + shunt + empirical k + series root | No direct source for this exact mixed formula | Diagnostic only | Keep as legacy diagnostic or replace with clean M4 |
| `free_n2_double_diode` | Same as constrained, but `n2` fitted | No direct source for this exact mixed formula | Diagnostic only | Keep as legacy diagnostic; never promote solely on fit quality |
| `clean_double_diode` | Recombination + diffusion + shunt + series root, no k | DOI list present, equation mapping not explicit | First-stage physical candidate | Keep M4 physical candidate gated by semilog/two-branch evidence |
| `cqd_srh_diffusion` | Same clean recombination/diffusion family | DOI list present, equation mapping not explicit | First-stage physical candidate or metadata-gated diagnostic | Either wire intentionally or remove from unused variants |
| `perovskite_double_interface` | Dual recombination/diffusion with `n_rec=4`, `n_diff=2` | DOI list present, not PbS-specific validation | Metadata-gated diagnostic | Gate by stack; rename if used on non-perovskite devices |
| `cqd_heterointerface_s25` | Arya SI Eq. S25 simplified CQD heterointerface expression + area series root | Direct: DOI `10.1021/acs.nanolett.3c02899`, SI Eq. S25 | Metadata-gated diagnostic | Keep, but require stack/unit/thickness metadata before physical interpretation |
| `cqd_heterointerface_s20` | Arya SI Eq. S20 CQD heterointerface expression + area series root | Direct: DOI `10.1021/acs.nanolett.3c02899`, SI Eq. S20 | Metadata-gated diagnostic | Keep, but do not auto-promote from a single JV curve |
| `reverse_field_assisted` | Baseline + `-A_pf*x*exp(B_pf*sqrt(x))`, `x=max(-U,0)` | None | Diagnostic only, or metadata-gated diagnostic after PF source/field metadata | Add PF-like source and field metadata gate, or rename as voltage-domain residual |
| `reverse_trap_saturation` | Baseline + `-A_trap*x*exp(-C_trap*x)`, `x=max(-U,0)` | None | Should be renamed/replaced | Replace with sourced TAT/trap model or label empirical rollover residual |
| `high_forward_power` | Baseline + `A_hf*max(U - Vt_hf,0)^2` | None | Diagnostic only unless SCLC metadata exists | Add SCLC/power-law source and thickness/permittivity/mobility gate |

## Super Overdrive Boundary Policy

Super Overdrive expands the optimizer candidate space and profiling grid so the
run can surface the lowest-error viewable champion. This is a search policy, not
a change in physical interpretation.

- `clean_double_diode` may profile a wider bounded recombination/diffusion
  ideality grid around the fixed `n_rec=2` and `n_diff=1` anchor. Profiled n
  values remain diagnostic unless supported by independent semilog slope
  evidence.
- Legacy mixed double-diode branches and extended residual branches are allowed
  to compete for lowest numerical error, but they do not become physical models
  because they win the mean-error ranking.
- `reverse_field_assisted`, `reverse_trap_saturation`, and
  `high_forward_power` remain diagnostic unless direct formula sources and
  required device metadata are present.
- CQD heterointerface S20/S25 remains the only branch in this set with direct
  formula support in code, but it is still metadata-gated for physical claims.

## Priors That Are Not Formula Validation

`docs/LITERATURE_PRIORS_PBS_CQD_NORMAL_PD.md` contains Fang 2025
(`10.1002/inc2.70003`) and Zhong 2026 (`10.1002/admt.70952`) records. They are
useful as device priors and comparison anchors, especially for normal PbS CQD
photodiode metadata, but they must not be used as formula validation unless the
same formula is explicitly present.

The priors file also states not to promote SCLC, PF, or TAT from diagnostic to
physical conclusion without thickness, permittivity, mobility/trap priors, and
preferably temperature or thickness-series data.

## Branch Audits

### 1. `base_reference` / M0-M3 Baseline Family

1. Branch name: `base_reference`, selected M0-M3 baseline reference.
2. Exact formula in code:

   ```text
   J_diode(U) = J0 * (exp(A*U/n) - 1)
   J_ohmic(U) = U / Rsh
   J_nonohmic(U) = k * abs(U)^m * sign(U)
   J_branch(U) = J_diode(U) + J_ohmic(U) + J_nonohmic(U)
   J_branch(U) = (V - U) / Rs
   J(V) = (V - U) / Rs
   ```

   Implemented by `fit/model.py::_branch_current`, `solve_v_drop`, and
   `diode_model`.
3. Current claimed mechanism: compact baseline equivalent circuit with diode,
   shunt, series resistance, and a non-ohmic residual branch.
4. Direct literature support status: diode/Rs/Rsh is standard equivalent-circuit
   usage, but no direct DOI/equation for the exact staged M0-M3 implementation is
   present in the read code. The `k` branch is not directly supported.
5. Source DOI / paper / equation if present in code: none for this exact formula.
   Fang 2025 and Zhong 2026 are priors only.
6. Missing source if absent: direct source for the exact baseline equation,
   parameter-stage definitions, and any physical claim attached to `k`.
7. Required metadata for physical interpretation: current unit and area
   normalization, temperature, dark/light state, voltage/current sign convention,
   device stack, contact polarity, active area, measurement instrument/noise
   floor.
8. Required diagnostic plot: measured vs fitted JV on `log_abs`, component plot
   for diode/ohmic/non-ohmic, relative error by voltage region, and contribution
   fraction of `k*abs(U)^m*sign(U)`.
9. Allowed interpretation level: `production equivalent circuit` for diode,
   Rs, and Rsh; `empirical residual only` for the non-ohmic branch.
10. Recommended action: keep as the production baseline, but make UI/report text
    distinguish equivalent-circuit terms from the empirical `k` branch.

### 2. M2 Non-Ohmic Subbranch

1. Branch name: M2 non-ohmic subbranch, implemented as `nonohmic`.
2. Exact formula in code:

   ```text
   J_nonohmic(U) = k * abs(U)^m * sign(U)
   ```

3. Current claimed mechanism: nonlinear leakage/non-ohmic residual branch.
4. Direct literature support status: absent in the read code.
5. Source DOI / paper / equation if present in code: none.
6. Missing source if absent: direct paper/equation showing the same
   `k*abs(U)^m*sign(U)` term for the target device class.
7. Required metadata for physical interpretation: active-layer thickness,
   electric-field mapping, area normalization, temperature, polarity, stack,
   material class, and independent evidence distinguishing leakage from contact
   or fitting residual.
8. Required diagnostic plot: `J_nonohmic` vs `V`, `J_nonohmic/J_total` vs `V`,
   residual before/after enabling the term, and log-log `abs(J_nonohmic)` vs
   `abs(U)` if claiming a power-law relation.
9. Allowed interpretation level: `empirical residual only`.
10. Recommended action: keep as a numerical residual absorber, but do not call it
    a physical nonlinear leakage model unless a direct source is added.

### 3. `core_window_base`

1. Branch name: `core_window_base`.
2. Exact formula in code: same baseline formula as section 1, but fitted only on
   `config.fitting.core_window_low` to `config.fitting.core_window_high`, then
   extrapolated to the full voltage range.
3. Current claimed mechanism: local baseline fit used to diagnose whether the
   base model is adequate in the trusted core window but fails outside it.
4. Direct literature support status: same as baseline; no separate source.
5. Source DOI / paper / equation if present in code: none.
6. Missing source if absent: not required if the branch remains diagnostic.
7. Required metadata for physical interpretation: same as baseline, plus explicit
   voltage-window rationale.
8. Required diagnostic plot: core-window mask overlay, full-range extrapolation
   residual, and region means for reverse/core/forward regions.
9. Allowed interpretation level: `diagnostic only`.
10. Recommended action: keep as a model-limitation diagnostic and never promote
    as a separate physical model.

### 4. `constrained_double_diode`

1. Branch name: `constrained_double_diode`.
2. Exact formula in code:

   ```text
   J1(U) = J01 * (exp(A*U/n1) - 1)
   J2(U) = J02 * (exp(A*U/n2) - 1)
   J_ohmic(U) = U / Rsh
   J_nonohmic(U) = k * abs(U)^m * sign(U)
   J_branch(U) = J1(U) + J2(U) + J_ohmic(U) + J_nonohmic(U)
   J_branch(U) = (V - U) / Rs
   J(V) = (V - U) / Rs
   n1 = 1.0
   n2 = 2.0
   ```

3. Current claimed mechanism: two fixed-ideality diode branches with shared Rs,
   Rsh, and non-ohmic leakage.
4. Direct literature support status: the code marks this as
   `diagnostic_only_legacy_k_mixed`; no direct source is present for the exact
   double-diode plus empirical `k` formula.
5. Source DOI / paper / equation if present in code: none for this exact mixed
   formula.
6. Missing source if absent: direct source for the exact two-diode plus
   `k*abs(U)^m*sign(U)` compact model.
7. Required metadata for physical interpretation: device stack, active material,
   transport layers, temperature, area normalization, semilog two-slope evidence,
   and evidence that `k` is not dominating the same region as a diode branch.
8. Required diagnostic plot: branch decomposition for `diode_1`, `diode_2`,
   ohmic, and non-ohmic; forward semilog slope split; residual by bias region.
9. Allowed interpretation level: `diagnostic only`.
10. Recommended action: retain only as a legacy diagnostic. Prefer
    `clean_double_diode` for recombination/diffusion interpretation.

### 5. `free_n2_double_diode`

1. Branch name: `free_n2_double_diode`.
2. Exact formula in code: same as `constrained_double_diode`, with:

   ```text
   n1 = 1.0
   1.2 <= n2 <= 4.0
   ```

3. Current claimed mechanism: two diode branches with `n1` fixed and `n2` fitted
   in a constrained range.
4. Direct literature support status: no direct source in code for the exact
   mixed formula; diagnostics force this to legacy diagnostic status.
5. Source DOI / paper / equation if present in code: none for the exact mixed
   formula.
6. Missing source if absent: direct source for fitted-`n2` branch plus empirical
   `k` residual in this device class.
7. Required metadata for physical interpretation: same as
   `constrained_double_diode`, plus independent slope evidence supporting fitted
   `n2`.
8. Required diagnostic plot: fitted `n2` confidence/edge check, branch
   decomposition, and semilog slope evidence.
9. Allowed interpretation level: `diagnostic only`.
10. Recommended action: use for exploration only. Do not promote because a free
    ideality factor and empirical `k` term can mask residual structure.

### 6. `clean_double_diode`

1. Branch name: `clean_double_diode`, displayed as M4 in diagnostics.
2. Exact formula in code:

   ```text
   J_rec(U) = Jr * (exp(U/(n_rec*Vt)) - 1)
   J_diff(U) = Jd * (exp(U/(n_diff*Vt)) - 1)
   J_shunt(U) = U / Rsh
   J_branch(U) = J_rec(U) + J_diff(U) + J_shunt(U)
   J_branch(U) = (V - U) / Rs
   J(V) = (V - U) / Rs
   default n_rec = 2.0
   default n_diff = 1.0
   rescue grid n_rec in {1.8, 2.0, 2.2}
   rescue grid n_diff in {0.9, 1.0, 1.1}
   ```

3. Current claimed mechanism: clean double-diode branch with SRH-like
   recombination and diffusion, shared Rs/Rsh, and no empirical non-ohmic `k`
   term.
4. Direct literature support status: source DOI list is present in code, but the
   read code does not map each DOI to an exact equation for this implementation.
   The physical claim is therefore plausible but evidence-gated.
5. Source DOI / paper / equation if present in code:
   `10.1007/s40820-017-0159-z`, `10.1021/acs.jpcc.4c04316`,
   `10.1038/ncomms7180`. No equation number is present in the read code.
6. Missing source if absent: explicit equation mapping for this exact
   recombination/diffusion plus series/shunt form in the target device class.
7. Required metadata for physical interpretation: device stack, active material,
   ETL, HTL, temperature, current-density units, active area, and enough forward
   data to support two semilog slopes.
8. Required diagnostic plot: forward semilog two-slope plot, recombination and
   diffusion component curves, residual by region, and parameter-boundary
   warnings.
9. Allowed interpretation level: `first-stage physical candidate`.
10. Recommended action: keep as the primary physical candidate. Promote only when
    fit evidence, semilog evidence, metadata, and boundary checks agree.

### 7. `cqd_srh_diffusion`

1. Branch name: `cqd_srh_diffusion`.
2. Exact formula in code: same dual recombination/diffusion formula as
   `clean_double_diode`, with `n_rec=2.0`, `n_diff=1.0`, no empirical `k`.
3. Current claimed mechanism: source-backed compact SRH-like recombination plus
   diffusion branch.
4. Direct literature support status: source DOI list is present through the
   shared dual recombination/diffusion diagnostics, but this variant is not
   included in the current `run_post_fit_models` candidate list.
5. Source DOI / paper / equation if present in code:
   `10.1007/s40820-017-0159-z`, `10.1021/acs.jpcc.4c04316`,
   `10.1038/ncomms7180`. No equation number is present in the read code.
6. Missing source if absent: exact equation mapping and a clear reason to keep a
   separate variant from `clean_double_diode`.
7. Required metadata for physical interpretation: same as `clean_double_diode`.
8. Required diagnostic plot: same as `clean_double_diode`.
9. Allowed interpretation level: `first-stage physical candidate` if wired and
   validated; otherwise dormant implementation detail.
10. Recommended action: either wire intentionally with UI wording or remove/merge
    with `clean_double_diode` to avoid maintenance ambiguity.

### 8. `perovskite_double_interface`

1. Branch name: `perovskite_double_interface`.
2. Exact formula in code: same dual recombination/diffusion formula, but with:

   ```text
   n_rec = 4.0
   n_diff = 2.0
   ```

3. Current claimed mechanism: source-backed double-heterojunction branch with
   perovskite effective idealities.
4. Direct literature support status: source DOI list is present, but this branch
   is only appropriate when stack metadata supports a perovskite or similar
   double-interface interpretation.
5. Source DOI / paper / equation if present in code:
   `10.1007/s40820-017-0159-z`, `10.1021/acs.jpcc.4c04316`,
   `10.1038/ncomms7180`. No equation number is present in the read code.
6. Missing source if absent: direct source tying `n_rec=4`, `n_diff=2` to the
   measured device stack and exact circuit form.
7. Required metadata for physical interpretation: perovskite or double-interface
   stack evidence, layer identities, temperature, area/current-density units, and
   polarity.
8. Required diagnostic plot: recombination/diffusion component split, residual
   by voltage region, and stack-gating metadata panel.
9. Allowed interpretation level: `metadata-gated diagnostic`.
10. Recommended action: gate by stack. If this appears for PbS CQD devices
    without matching metadata, label it diagnostic or rename.

### 9. `cqd_heterointerface_s25`

1. Branch name: `cqd_heterointerface_s25`.
2. Exact formula in code:

   ```text
   J0_s25 = n0 * KB * T / (tau * Eeq)
   exponent = 2 * B * U / (Eeq * Vbi)
   J_branch(U) = J0_s25 * (exp(exponent) - 1)
   J_branch(U) = (V - U) / Rs_area
   J(V) = J_branch(U)
   ```

   Supporting derived terms include `Eeq` from Arya SI Eq. S10, `B` from SI
   Eq. S7/S9, Richardson velocity, zero-bias drift velocity, diffusion, band
   bending width, and `beta`.
3. Current claimed mechanism: Shockley-like Arya SI Eq. S25 CQD
   heterointerface dark-current approximation.
4. Direct literature support status: direct source present in code.
5. Source DOI / paper / equation if present in code:
   `10.1021/acs.nanolett.3c02899`, `nl3c02899_si_001.pdf Eq. S25`.
6. Missing source if absent: not absent. What is missing for interpretation is
   device matching, not formula support.
7. Required metadata for physical interpretation: device stack, active material,
   ETL, active area, current-density units, absorber thickness, temperature,
   QD spacing/diameter, lifetime or lifetime prior, and sign convention.
8. Required diagnostic plot: measured/fitted current density, internal voltage
   or inferred field, derived `Eeq/B/D/W` sanity panel, residual by voltage
   region, and parameter boundary checks.
9. Allowed interpretation level: `metadata-gated diagnostic`.
10. Recommended action: keep direct-source status, but do not auto-promote from a
    single dark JV curve without metadata.

### 10. `cqd_heterointerface_s20`

1. Branch name: `cqd_heterointerface_s20`.
2. Exact formula in code:

   ```text
   E(U) = Eeq * (1 - U/Vbi)
   drift(U) = v_r * exp(-B/E(U))
   gamma(U) = drift/(2*D) + sqrt((drift/(2*D))^2 + 1/(tau*D))
   beta_d_minus_v(U) = beta*D - drift(U)
   numerator = q*n0*beta_d_minus_v*(1/tau - beta*(gamma*D - drift))
   denominator = 1/tau - beta*beta_d_minus_v
   J_branch(U) = numerator / denominator
   J_branch(U) = (V - U) / Rs_area
   J(V) = J_branch(U)
   ```

3. Current claimed mechanism: Arya SI Eq. S20 CQD heterointerface dark-current
   expression with area-normalized series resistance.
4. Direct literature support status: direct source present in code.
5. Source DOI / paper / equation if present in code:
   `10.1021/acs.nanolett.3c02899`, `nl3c02899_si_001.pdf Eq. S20`.
6. Missing source if absent: not absent. Missing metadata can still block
   physical interpretation.
7. Required metadata for physical interpretation: same as S25, plus stronger
   need for thickness, lifetime, QD spacing, and unit consistency because more
   derived physical quantities are exposed.
8. Required diagnostic plot: S20 component/derived-field sanity plots,
   measured/fitted current density, internal-voltage trace, residual by bias,
   and parameter-boundary warnings.
9. Allowed interpretation level: `metadata-gated diagnostic`.
10. Recommended action: keep as a high-information diagnostic. Do not rank it as
    final physical output without matching stack and units.

### 11. `reverse_field_assisted`

1. Branch name: `reverse_field_assisted`.
2. Exact formula in code:

   ```text
   J_base(U) = J0*(exp(A*U/n)-1) + U/Rsh + k*abs(U)^m*sign(U)
   x = max(-U, 0)
   J_extra(U) = -A_pf * x * exp(B_pf * sqrt(x))
   J_branch(U) = J_base(U) + J_extra(U)
   J_branch(U) = (V - U) / Rs
   J(V) = (V - U) / Rs
   ```

3. Current claimed mechanism: reverse-bias field-assisted leakage term.
4. Direct literature support status: no direct source in code. The implemented
   term is voltage-domain because `x=max(-U,0)`, not electric-field-domain.
5. Source DOI / paper / equation if present in code: none.
6. Missing source if absent: PF-like or field-assisted leakage source with an
   explicit formula. A field-domain mapping requires thickness and field
   metadata.
7. Required metadata for physical interpretation: absorber thickness, electric
   field calibration, permittivity, trap/barrier parameters, temperature,
   voltage polarity, stack, and current-density units.
8. Required diagnostic plot: if field metadata exists, plot PF-style
   `ln(abs(J_extra)/E)` vs `sqrt(E)`; without metadata, plot voltage-domain
   `ln(abs(J_extra)/abs(U))` vs `sqrt(abs(U))` and label it diagnostic only.
9. Allowed interpretation level: `diagnostic only`; upgrade only to
   `metadata-gated diagnostic` after adding a direct PF-like source and field
   metadata.
10. Recommended action: rename to a voltage-domain residual name or add a
    metadata gate and direct PF-like citation before using mechanism language.

### 12. `reverse_trap_saturation`

1. Branch name: `reverse_trap_saturation`.
2. Exact formula in code:

   ```text
   J_base(U) = J0*(exp(A*U/n)-1) + U/Rsh + k*abs(U)^m*sign(U)
   x = max(-U, 0)
   J_extra(U) = -A_trap * x * exp(-C_trap * x)
   J_branch(U) = J_base(U) + J_extra(U)
   J_branch(U) = (V - U) / Rs
   J(V) = (V - U) / Rs
   ```

3. Current claimed mechanism: reverse-bias trap-saturation diagnostic term that
   can capture a peak or rollover.
4. Direct literature support status: no direct source in code.
5. Source DOI / paper / equation if present in code: none.
6. Missing source if absent: direct trap-assisted tunneling/trap-saturation
   source with the same `x*exp(-C*x)` voltage-domain form, or a replacement
   model with a sourced expression.
7. Required metadata for physical interpretation: trap density or trap prior,
   thickness, field calibration, temperature dependence, polarity, stack, and
   evidence that the rollover is not measurement compliance/noise.
8. Required diagnostic plot: reverse-bias extra-current component, rollover
   voltage, residual before/after term, and temperature or repeated-sweep check
   if available.
9. Allowed interpretation level: `should be renamed/replaced`; until then,
   `empirical residual only`.
10. Recommended action: flag for rename or replacement. Do not present as a
    sourced physical trap model.

### 13. `high_forward_power`

1. Branch name: `high_forward_power`.
2. Exact formula in code:

   ```text
   J_base(U) = J0*(exp(A*U/n)-1) + U/Rsh + k*abs(U)^m*sign(U)
   x = max(U - Vt_hf, 0)
   J_extra(U) = A_hf * x^2
   J_branch(U) = J_base(U) + J_extra(U)
   J_branch(U) = (V - U) / Rs
   J(V) = (V - U) / Rs
   ```

3. Current claimed mechanism: high-forward transport power term activated above
   a fitted threshold.
4. Direct literature support status: no direct source in code.
5. Source DOI / paper / equation if present in code: none.
6. Missing source if absent: SCLC or power-law transport source with matching
   exponent, geometry assumptions, and voltage/thickness domain.
7. Required metadata for physical interpretation: active-layer thickness,
   permittivity, mobility or mobility prior, trap-filling voltage, current
   density units, contact regime, area, and temperature.
8. Required diagnostic plot: log-log `J_extra` vs `U - Vt_hf`, slope check,
   forward-region residual, and thickness-scaling check if multiple devices are
   available.
9. Allowed interpretation level: `diagnostic only`; upgrade only to
   `metadata-gated diagnostic` with SCLC/power-law source and metadata.
10. Recommended action: rename as high-forward power residual until a direct
    source and metadata gate exist.

