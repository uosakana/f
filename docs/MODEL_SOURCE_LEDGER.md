# Model Source Ledger

Date: 2026-06-22

Purpose: make every fitting branch auditable before changing formulas or bounds.
This document separates formula support from optimizer bounds. A branch may fit
well numerically but still remain diagnostic if its formula source, device-use
source, or required metadata is missing.

## Evidence Standard

Each branch should have two evidence types before it can be promoted beyond
`diagnostic`:

- Source A: transport / dark-current formula source. This validates the branch
  equation, diagnostic plot, and required variables.
- Source B: device-class usage source. This shows a similar photodiode, LED,
  QLED, CQD, or organic device community actually used the mechanism.

Evidence levels:

- `crossref_verified`: Crossref returned the expected paper title, venue, year, and DOI.
- `fulltext_extracted`: the paper PDF was provided and relevant pages/equation
  locations were extracted, but the exact implementation mapping is not yet
  accepted as code.
- `read_verified`: the paper/SI has been read and the exact formula/equation has been mapped to code.
- `candidate_to_verify`: plausible source; must be read before code promotion.
- `missing`: no acceptable source yet.

Evidence exclusion:

- Wikipedia, generic web pages, and summaries are not model evidence. They may only be used as search leads and must not justify formulas, bounds, or physical interpretation.

## Boundary Policy

- `formula bounds` are physical or literature-backed constraints.
- `optimizer bounds` are numerical search limits and must not be reported as
  physical priors.
- `metadata gates` are required before converting a diagnostic fit into a
  physical interpretation. Examples: active area, layer thickness, stack,
  polarity, current-density units, temperature, dielectric constant, mobility,
  trap density, and field mapping.

## Branch Ledger

### M0-M3 Baseline: Shockley + Rs + Rsh + Empirical k

Code formula:

```text
J_diode(U) = J0 * (exp(qU / (n kT)) - 1)
J_ohmic(U) = U / Rsh
J_nonohmic(U) = k * abs(U)^m * sign(U)
J_branch(U) = J_diode + J_ohmic + J_nonohmic
J_branch(U) = (V - U) / Rs
```

Source A - formula:

- Shockley p-n junction / diode equation: verified general source, but exact
  staged M0-M3 fitting protocol is project-specific.
- Sah, Noyce, Shockley recombination-generation dark-current foundation:
  candidate_to_verify for ideality/recombination interpretation.
- Wang 2023 PbS CQD imager, DOI `10.1021/acsami.3c12918`: status
  `fulltext_extracted`; reports a dark-current fitting formula with diode,
  shunt/ohmic leakage, and non-ohmic power leakage in a PbS CQD photodiode.
  This is a close formula/context source for the baseline non-ohmic term, but
  exact sign convention, voltage-drop mapping, and unit assumptions still need
  final `read_verified` mapping.

Source B - device usage:

- Wang 2023 PbS CQD imager, DOI `10.1021/acsami.3c12918`: direct PbS CQD
  photodiode device context for diode/ohmic/non-ohmic dark-current
  decomposition.
- Fang PbS CQD normal photodiode prior, DOI `10.1002/inc2.70003`:
  verified as device prior, not formula validation.
- Zhong PbS CQD normal photodiode prior, DOI `10.1002/admt.70952`:
  verified as device prior, not formula validation.

Interpretation:

- diode/Rs/Rsh: production equivalent-circuit fit.
- k branch: semi-empirical non-ohmic leakage when reported against Wang 2023;
  still not a standalone physical tunneling branch without trap/interface
  metadata and diagnostic plots.

Bounds status:

- Current `J0/Rs/Rsh/k` bounds are optimizer bounds until individually backed by
  PbS CQD device priors or user metadata.

Action:

- Keep the baseline.
- Report the k branch as semi-empirical non-ohmic leakage, not as a fully
  physical tunneling branch.
- Add a bounds ledger for `J0`, `Rs`, `Rsh`, and `k` before changing defaults.

### M4 clean_double_diode: Recombination + Diffusion + Rs + Rsh

Code formula:

```text
J_rec(U) = Jr * (exp(qU / (n_rec kT)) - 1)
J_diff(U) = Jd * (exp(qU / (n_diff kT)) - 1)
J_ohmic(U) = U / Rsh
J_branch(U) = J_rec + J_diff + J_ohmic
J_branch(U) = (V - U) / Rs
```

Source A - formula:

- Shockley diode equation: verified general diode source.
- Sah/Noyce/Shockley recombination current: candidate_to_verify for n~2
  recombination branch.
- Diffusion current branch with n~1: candidate_to_verify through semiconductor
  diode dark-current literature.

Source B - device usage:

- Fang 2025 and Zhong 2026: verified PbS CQD photodiode priors only; they do not
  validate the exact code formula unless the same equation is found in the
  paper/SI.

Interpretation:

- first-stage physical candidate when semilog evidence supports two branches.
- ideality profiling away from n_rec=2/n_diff=1 is diagnostic unless supported by
  independent slope evidence.

Bounds status:

- `Jr/Jd/Rs/Rsh` bounds are optimizer bounds.
- `n_rec/n_diff` overdrive grid is diagnostic profiling, not a literature prior.

Action:

- Keep M4 as the preferred physical candidate branch.
- Add diagnostic plots: semilog slope split, component fractions, boundary-hit
  report.

### constrained_double_diode / free_n2_double_diode

Code formula: two diode branches plus Rsh, Rs, and the empirical k residual.

Source A - formula:

- Double-diode equivalent circuit: candidate_to_verify.
- Wang 2023 supports a single-diode PbS CQD dark-current formula with a
  non-ohmic power leakage term, but not the exact double-diode plus empirical-k
  mixed branch.

Source B - device usage:

- Solar-cell double-diode literature likely exists, but PbS CQD normal PD usage
  remains missing for the exact mixed formula.

Interpretation:

- diagnostic only, even when it wins lowest mean error.

Bounds status:

- optimizer bounds.

Action:

- Keep for Super numerical search.
- Do not promote as physical without removing/replacing empirical k or adding a
  direct source.

### CQD Heterointerface S20/S25

Code formula: Arya CQD heterointerface dark-current expression, with S25 as a
simplified approximation and S20 as the fuller expression.

Source A - formula:

- Arya CQD heterointerface source in code/docs: verified, DOI
  `10.1021/acs.nanolett.3c02899`, SI Eq. S20/S25.

Source B - device usage:

- Same source provides CQD heterointerface device context.
- Fang/Zhong can serve as PbS CQD normal PD priors but not direct validation of
  Arya S20/S25.

Interpretation:

- metadata-gated diagnostic.

Bounds status:

- `phi`, `Vbi`, `tau`, `n0`, and `Rs_area` bounds must be connected to device
  metadata before physical reporting.

Action:

- Keep.
- Require active area, temperature, CQD bandgap/absorption, lifetime, and stack
  metadata before physical interpretation.

### reverse_field_assisted

Code formula:

```text
J_extra(U) = -A_pf * x * exp(B_pf * sqrt(x)), x = max(-U, 0)
```

Source A - formula:

- Poole-Frenkel / field-assisted conduction: candidate_to_verify through
  Frenkel 1938 and Simmons 1967.
- Current code is voltage-domain and does not use electric field `E = V/L`, so
  it is not yet a physical PF formula.

Source B - device usage:

- Missing for PbS CQD PD in this exact branch.

Interpretation:

- diagnostic only unless thickness, dielectric constant, field mapping, and a
  PF diagnostic plot are present.

Required diagnostic plot:

- ln(J/E) versus sqrt(E), or the exact plot required by the adopted PF formula.

Bounds status:

- optimizer bounds only.

Action:

- Rename to `reverse_voltage_field_residual` unless a true field-domain PF model
  is implemented.

### reverse_trap_saturation

Code formula:

```text
J_extra(U) = -A_trap * x * exp(-C_trap * x), x = max(-U, 0)
```

Source A - formula:

- Missing for this exact saturating reverse residual.
- Yan 2024 PbS CQD TAT provides a sourced TAT current component, but it is not
  mathematically equivalent to `-A*x*exp(-C*x)`.

Source B - device usage:

- Yan 2024, Tran 2025, and Wang 2023 support reverse-bias tunneling/dark-current
  device context, but not this exact branch formula.

Interpretation:

- should be renamed/replaced.

Bounds status:

- optimizer bounds only.

Action:

- Rename as empirical reverse rollover residual or replace with a sourced TAT,
  PF saturation, or trap-filled model after reading.

### high_forward_power

Code formula:

```text
J_extra(U) = A_hf * max(U - Vt_hf, 0)^2
```

Source A - formula:

- Mott-Gurney / SCLC power-law: candidate_to_verify through Mark-Helfrich and
  Murgatroyd.
- Current code lacks thickness, permittivity, mobility, and current-density
  normalization, so it is not a physical SCLC model yet.

Source B - device usage:

- Missing for this exact code branch. QLED/OLED high-forward device papers need
  to be collected separately.

Interpretation:

- diagnostic only for PbS PD.
- possible first-stage QLED/high-forward diagnostic after adding a dedicated
  QLED mode.

Required diagnostic plot:

- log(J) versus log(V - Vt), plus thickness/current-density metadata if making
  SCLC claims.

Bounds status:

- optimizer bounds only; current `Vt_hf` bounds are inappropriate for wide-range
  QLED `-2..6 V` data.

Action:

- Keep as diagnostic for now.
- For QLED, add a separate high-forward mode rather than stretching PbS PD
  bounds.

## Academic Source Queue

Crossref-verified papers to read next. These are academic sources only; `crossref_verified` is not yet `read_verified`. A branch can use a paper for formula support only after the exact equation and assumptions are mapped to code.

- Shockley, W. The Theory of p-n Junctions in Semiconductors and p-n Junction
  Transistors. Bell System Technical Journal, 1949. Crossref verified DOI:
  `10.1002/j.1538-7305.1949.tb03645.x`.
- Sah, C. T.; Noyce, R. N.; Shockley, W. Carrier Generation and Recombination in
  P-N Junctions and P-N Junction Characteristics. Proceedings of the IRE, 1957.
  Status: `abstract_read`; Crossref verified DOI: `10.1109/JRPROC.1957.278528`. See `docs/LITERATURE_READING_NOTES.md`.
- Frenkel, J. On Pre-Breakdown Phenomena in Insulators and Electronic
  Semi-Conductors. Physical Review 54, 647, 1938. Crossref verified DOI: `10.1103/PhysRev.54.647`.
- Simmons, J. G. Poole-Frenkel Effect and Schottky Effect in Metal-Insulator-
  Metal Systems. Physical Review 155, 657, 1967. Crossref verified DOI: `10.1103/PhysRev.155.657`.
- Mark, P.; Helfrich, W. Space-Charge-Limited Currents in Organic Crystals.
  Journal of Applied Physics, 1962. Status: `fulltext_extracted`; DOI: `10.1063/1.1728487`.
- Murgatroyd, P. N. Theory of space-charge-limited current enhanced by Frenkel
  effect. Journal of Physics D, 1970. Status: `fulltext_extracted`; DOI: `10.1088/0022-3727/3/2/308`.
- Hurkx, G. A. M.; Klaassen, D. B. M.; Knuvers, M. P. G. A new recombination model for device simulation including tunneling. IEEE Transactions on Electron Devices, 1992. Status: `abstract_read`; Crossref verified DOI: `10.1109/16.121690`. Status upgraded to `fulltext_extracted`; full equations still need manual transcription before any TAT branch is added.
- Arya CQD heterointerface branch. DOI verified in code/docs:
  `10.1021/acs.nanolett.3c02899`.
- Fang 2025 PbS CQD normal PD prior: `10.1002/inc2.70003`.
- Zhong 2026 PbS CQD normal PD prior: `10.1002/admt.70952`.


Crossref-verified QLED/CQD device-use papers:

- Anikeeva, P. O. et al. Quantum Dot Light-Emitting Devices with Electroluminescence Tunable over the Entire Visible Spectrum. Nano Letters, 2009. DOI: `10.1021/nl9002969`.
- Supran, G. J. et al. High-Performance Shortwave-Infrared Light-Emitting Devices Using Core-Shell (PbS-CdS) Colloidal Quantum Dots. Advanced Materials, 2015. DOI: `10.1002/adma.201404636`.
- Kwak, J. et al. High-Power Genuine Ultraviolet Light-Emitting Diodes Based On Colloidal Nanocrystal Quantum Dots. Nano Letters, 2015. DOI: `10.1021/acs.nanolett.5b00392`.
- Jin, W. et al. Water-induced high-performance quantum-dot light-emitting diodes. Nature Photonics, 2025. DOI: `10.1038/s41566-025-01757-3`.
- Zhong 2026 PbS CQD photodetector prior. Advanced Materials Technologies, 2026. DOI: `10.1002/admt.70952`.
- Fang 2026 PbS CQD photodetector prior. InfoScience, 2026. DOI: `10.1002/inc2.70003`.
- Enhanced SWIR Photodetection in Colloidal Quantum Dot Photodiodes via Tunneling Current Suppression. ACS Applied Materials & Interfaces, 2025. DOI: `10.1021/acsami.4c22853`. Candidate source for tunnel-suppression device context; read before use.



## Recent CQD Photodiode / Photodetector Device-Context Queue

These papers are recent academic device-context candidates for dark-current,
tunneling, interfacial suppression, field-assisted extraction, thickness, band
alignment, or QLED/SWIR operation. They are not formula validation until the
paper/SI is read and the exact equation or diagnostic method is mapped to code.

### High priority for dark-current/tunneling cleanup

- Ma et al. Ultralow Dark Current Density in PbS Colloidal Quantum Dot Short-Wave Infrared Photodetectors with Homogeneous Energy Landscape. Nano Letters, 2026. Status: `fulltext_extracted`; DOI: `10.1021/acs.nanolett.6c00907`.
- Xia et al. Ultralow Dark Current and Broadband PbS Colloidal Quantum Dot Photodetectors. ACS Photonics, 2026. DOI: `10.1021/acsphotonics.6c00366`.
- Kim et al. Dark Current Suppression and Field-Assisted Charge Extraction in Colloidal Quantum Dot Near-Infrared Photodetectors Using Vertically Phase-Separated Polymer Layers. Advanced Optical Materials, 2026. Status: `fulltext_extracted`; DOI: `10.1002/adom.202502664`.
- Yan et al. Trap-Assisted Tunneling in PbS Colloidal Quantum Dots Photodetector. IEEE Transactions on Electron Devices, 2024. Status: `fulltext_extracted`; DOI: `10.1109/ted.2024.3427611`.
- Tran et al. Enhanced SWIR Photodetection in Colloidal Quantum Dot Photodiodes via Tunneling Current Suppression. ACS Applied Materials & Interfaces, 2025. Status: `fulltext_extracted`; DOI: `10.1021/acsami.4c22853`.
- Yang et al. Self-formed interfacial oxide layer minimizes reverse bias dark current in PbS colloidal quantum dot photodiodes. Applied Physics Letters, 2023. Status: `fulltext_extracted`; DOI: `10.1063/5.0173674`.
- Chen et al. Suppression of the dark current in PbS quantum dot infrared photodetectors through the introduction of a CuInSeS interfacial layer. Journal of Materials Chemistry C, 2024. DOI: `10.1039/d3tc04746f`.
- Wang et al. Colloidal PbS Quantum Dot Photodiode Imager with Suppressed Dark Current. ACS Applied Materials & Interfaces, 2023. Status: `fulltext_extracted`; DOI: `10.1021/acsami.3c12918`.

### Device priors and operating-window context

- Wu et al. Tutorial: Lead sulfide colloidal quantum dot infrared photodetector. Journal of Applied Physics, 2023. Status: `fulltext_extracted`; DOI: `10.1063/5.0133809`.
- Lu et al. High-performance PbS colloidal quantum dot photodiode for short-wave infrared imaging based on energy band alignment engineering. Optical Materials, 2025. DOI: `10.1016/j.optmat.2025.116714`.
- Choi et al. Tailoring of colloidal quantum dot layer thickness for highly efficient short-wavelength infrared photodiode. Applied Physics Letters, 2024. DOI: `10.1063/5.0188574`.
- Pang et al. A silicon photonics waveguide-coupled colloidal quantum dot photodiode sensitive beyond 1.6 ?m. APL Photonics, 2024. DOI: `10.1063/5.0206386`.
- Wu et al. Organic Buffer Layer Depressed Dark Current of Short-Wave Infrared PbS Quantum Dot Photodetector. SID Symposium Digest of Technical Papers, 2024. DOI: `10.1002/sdtp.17960`.
- Lu. Decoding Non-Ohmic Leakage Mechanisms in Dark Current Analysis of PbS Quantum Dot Photodiodes. SID Symposium Digest of Technical Papers, 2025. DOI: `10.1002/sdtp.19127`.
- Xu et al. Ultrafast Colloidal Quantum Dot Infrared Photodiode. ACS Photonics, 2020. DOI: `10.1021/acsphotonics.0c00363`.

### QLED / high-forward context, separate from PbS PD interpretation

- Supran et al. High-Performance Shortwave-Infrared Light-Emitting Devices Using Core-Shell (PbS-CdS) Colloidal Quantum Dots. Advanced Materials, 2015. DOI: `10.1002/adma.201404636`.
- Anikeeva et al. Quantum Dot Light-Emitting Devices with Electroluminescence Tunable over the Entire Visible Spectrum. Nano Letters, 2009. DOI: `10.1021/nl9002969`.
- Jin et al. Water-induced high-performance quantum-dot light-emitting diodes. Nature Photonics, 2025. DOI: `10.1038/s41566-025-01757-3`.

## Cleanup Notes

- `MODEL_BRANCH_LITERATURE_AUDIT.md` remains a detailed snapshot.
- This file is the active branch-source ledger.
- `CURRENT_DIFF_REVIEW.md` is obsolete after the UI baseline and later Super
  changes; it should not guide staging anymore.
