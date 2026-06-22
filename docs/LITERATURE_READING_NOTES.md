# Literature Reading Notes

Date: 2026-06-22

Scope: first pass on academic papers only. Wikipedia, search snippets, and generic
web pages are excluded from evidence. This round distinguishes `abstract_read`
from `read_verified`: no formula is promoted unless the full paper/SI equation
is mapped to code.

## Evidence Levels Used Here

- `crossref_verified`: title, venue, year, DOI verified through Crossref.
- `abstract_read`: abstract or publisher metadata page was read, but no equation
  was mapped to code.
- `read_verified`: full paper/SI equation and assumptions have been mapped to a
  code branch. No new item reached this level in this pass.
- `blocked_fulltext`: publisher PDF/XML was unavailable from this environment.

## Round 1 Papers Read Or Checked

### Sah, Noyce, Shockley 1957

- DOI: `10.1109/JRPROC.1957.278528`
- Venue: Proceedings of the IRE
- Access level: `abstract_read`; IEEE page reachable through metadata link, full
  paper equation not extracted.
- Relevant branch: M4 `clean_double_diode`, baseline diode interpretation.
- What it supports now: candidate Source A for recombination-generation dark
  current and for explaining deviation from a pure diffusion diode.
- What it does not yet support: specific numeric bounds for `Jr`, `Jd`, `Rs`, or
  `Rsh`; the exact project M4 implementation; any fitted n-grid expansion.
- Required next read: full paper equations and assumptions for recombination
  current, diffusion current, and voltage/temperature dependence.

### Hurkx, Klaassen, Knuvers 1992

- DOI: `10.1109/16.121690`
- Venue: IEEE Transactions on Electron Devices
- Access level: `abstract_read`; IEEE page reachable, full PDF not extracted.
- Relevant branch: replacement candidate for `reverse_trap_saturation`.
- What it supports now: candidate Source A for a sourced trap-assisted tunneling
  model under forward and reverse bias, not for the current saturating residual
  formula.
- What it does not yet support: the current code formula
  `-A_trap*x*exp(-C_trap*x)`; current optimizer bounds; direct PbS CQD device
  interpretation.
- Required next read: full model equations, field/temperature dependence,
  parameter definitions, and required diagnostic plots.

### Yan et al. 2024

- DOI: `10.1109/ted.2024.3427611`
- Title: Trap-Assisted Tunneling in PbS Colloidal Quantum Dots Photodetector
- Venue: IEEE Transactions on Electron Devices
- Access level: `abstract_read`; publisher page reachable, full paper equation
  not extracted.
- Relevant branch: PbS CQD device-context source for a future TAT branch.
- What it supports now: TAT is a directly relevant mechanism in PbS CQD
  photodetectors and is tied to dark-current analysis.
- What it does not yet support: the current `reverse_trap_saturation` formula;
  any physical promotion without the exact equations/plots.
- Required next read: full paper equations, device stack, bias region, diagnostic
  plot, and whether it uses Hurkx-like TAT or a different expression.

### Kim et al. 2026

- DOI: `10.1002/adom.202502664`
- Title: Dark Current Suppression and Field-Assisted Charge Extraction in
  Colloidal Quantum Dot Near-Infrared Photodetectors Using Vertically
  Phase-Separated Polymer Layers
- Venue: Advanced Optical Materials
- Access level: `abstract_read` from Crossref abstract; Wiley PDF/XML blocked by
  403 in this environment.
- Relevant branch: `reverse_field_assisted` device-context; metadata for
  field-assisted extraction and dark-current suppression.
- What it supports now: field-assisted charge extraction and dark-current
  suppression are relevant to CQD NIR photodetectors.
- What it does not yet support: Poole-Frenkel formula, current voltage-domain
  `A_pf*x*exp(B_pf*sqrt(x))`, or any field-domain parameter bounds.
- Required next read: full text/SI for field definition, layer thickness,
  electric-field mapping, and diagnostic plot.

### Wu et al. 2023 Tutorial

- DOI: `10.1063/5.0133809`
- Title: Tutorial: Lead sulfide colloidal quantum dot infrared photodetector
- Venue: Journal of Applied Physics
- Access level: `abstract_read` from Crossref abstract; AIP PDF blocked by 403.
- Relevant branch: broad PbS CQD photodetector metadata and device-prior source.
- What it supports now: useful background source for materials, device classes,
  and required metadata. It is not yet formula validation.
- Required next read: full tutorial sections on dark current, device structure,
  bias conventions, and performance metrics.

### Tran et al. 2025

- DOI: `10.1021/acsami.4c22853`
- Title: Enhanced SWIR Photodetection in Colloidal Quantum Dot Photodiodes via
  Tunneling Current Suppression
- Venue: ACS Applied Materials & Interfaces
- Access level: `crossref_verified`; ACS PDF blocked by 403.
- Relevant branch: device-context for tunneling-current suppression.
- What it supports now: high-priority paper to read for a future TAT/tunneling
  suppression branch. It does not yet validate any code formula.

### Ma et al. 2026

- DOI: `10.1021/acs.nanolett.6c00907`
- Title: Ultralow Dark Current Density in PbS Colloidal Quantum Dot SWIR
  Photodetectors with Homogeneous Energy Landscape
- Venue: Nano Letters
- Access level: `crossref_verified`; no abstract returned by Crossref in this
  environment.
- Relevant branch: device-context for dark-current suppression and energy
  landscape priors.
- Required next read: full text/SI.

## Branch Consequences After Round 1

### Keep unchanged for now

- M0-M3 baseline diode/Rs/Rsh: still production equivalent-circuit branch.
- M4 clean double diode: still first-stage physical candidate, but n profiling
  remains diagnostic.
- CQD S20/S25: still the only new branch with direct formula source already in
  code/docs.

### Rename or replace candidates

- `reverse_trap_saturation`: no academic source was found for its current
  saturating residual formula. Round 1 strengthened the case for replacing it
  with a sourced TAT branch, likely starting from Hurkx 1992 plus Yan 2024 as
  PbS CQD device context.
- `reverse_field_assisted`: should not be called physical PF yet. Round 1 found
  relevant field-assisted CQD device context, but the code must become
  field-domain and metadata-gated before physical interpretation.
- `high_forward_power`: still diagnostic. It needs SCLC/power-law formula reading
  plus QLED/OLED/CQD LED device-context reading before becoming a QLED mode.

## Required Metadata For Future Physical Branches

- active area and current-density conversion
- layer thickness for field-domain models
- dielectric constant / permittivity for PF or SCLC
- mobility or mobility prior for SCLC
- trap energy/density or validated surrogate for TAT
- temperature and any temperature-series data
- dark/light state and polarity convention
- stack direction: normal/reverse device structure

## Next Reading Order

1. Full Yan 2024 PbS CQD TAT paper: decide replacement target for
   `reverse_trap_saturation`.
2. Full Hurkx 1992 paper: extract equations for a proper TAT formula source.
3. Full Tran 2025 ACS AMI paper: map tunneling suppression device context and
   metadata.
4. Full Kim 2026 AOM paper: map field-assisted extraction to a field-domain
   diagnostic, if possible.
5. Full Wu 2023 tutorial: collect PbS CQD device priors and metadata standards.

## Round 2 - User-Provided PDF Pass

Input directory: `userdata/literature/`

Text extraction succeeded for the major PDFs. This upgrades several sources from
`blocked_fulltext` or `abstract_read` to `fulltext_extracted`. They are still not
`read_verified` until formulas are transcribed and mapped to code.

### Files detected

- `041101_1_5.0133809.pdf`: Wu 2023 PbS CQD infrared photodetector tutorial.
- `205_1_online.pdf`: Mark & Helfrich 1962 SCLC in organic crystals.
- `213302_1_5.0173674.pdf`: Yang 2023 interfacial oxide / reverse dark-current suppression.
- `Advanced Optical Materials - 2025 - Kim - Dark Current Suppression...pdf`: Kim 2026 field-assisted charge extraction.
- `A_new_recombination_model_for_device_simulation_including_tunneling.pdf`: Hurkx 1992 TAT model.
- `colloidal-pbs-quantum-dot-photodiode-imager-with-suppressed-dark-current.pdf`: Wang 2023 imager; duplicate copy also present.
- `d3tc04746f1.pdf`: Chen 2024 supporting information for CuInSeS interfacial layer.
- `enhanced-swir-photodetection-in-colloidal-quantum-dot-photodiodes-via-tunneling-current-suppression.pdf`: Tran 2025 tunneling-current suppression.
- `P_N_Murgatroyd_1970_J._Phys._D__Appl._Phys._3_151.pdf`: Murgatroyd 1970 field-enhanced SCLC.
- `Trap-Assisted_Tunneling_in_PbS_Colloidal_Quantum_Dots_Photodetector.pdf`: Yan 2024 PbS CQD TAT.
- `ultralow-dark-current-density-in-pbs-colloidal-quantum-dot-short-wave-infrared-photodetectors-with-homogeneous-energy.pdf`: Ma 2026 ultralow dark current.

### Source status upgrades

#### Yan 2024 PbS CQD TAT

- Status: `fulltext_extracted`, formula pages located.
- Strong keyword concentration: dark current, trap-assisted tunneling,
  tunneling, trap, recombination, shunt, temperature.
- Relevant pages: 1-4 contain the dark-current component discussion and TAT
  mechanism; pages 3-4 contain the likely formula region.
- Branch implication: strongest device-context source for replacing
  `reverse_trap_saturation` with a sourced PbS CQD TAT diagnostic.
- Next step: transcribe equations and determine whether the branch should follow
  Hurkx-like TAT, a paper-specific TAT expression, or a reduced diagnostic form.

#### Hurkx 1992 TAT model

- Status: `fulltext_extracted`, formula pages located.
- Strong keyword concentration: trap-assisted tunneling, tunneling, trap,
  Poole-Frenkel, recombination, temperature.
- Relevant pages: 1-4 for model formulation and PF discussion; later pages for
  temperature/recombination behavior.
- Branch implication: candidate Source A for a proper TAT replacement branch.
- Next step: extract the analytical enhancement terms, required field/temperature
  metadata, and decide which reduced form is feasible for single JV curves.

#### Tran 2025 tunneling suppression

- Status: `fulltext_extracted`, formula pages located.
- Strong keyword concentration: dark current, tunneling, thickness, oxide,
  shunt, series resistance, Shockley, recombination.
- Relevant pages: 1-4 identify tunneling-current suppression, Simmons/Fowler-
  Nordheim tunneling context, interfacial blocking layer thickness, and dark
  current under reverse bias.
- Branch implication: strong device-context source for a tunneling-suppression
  diagnostic and for requiring barrier/layer-thickness metadata.
- Next step: extract the Simmons/Fowler-Nordheim equations and decide whether
  this supports a separate reverse tunneling branch rather than the current
  empirical `reverse_trap_saturation`.

#### Ma 2026 ultralow dark-current density

- Status: `fulltext_extracted`, mechanism pages located.
- Strong keyword concentration: trap, recombination, temperature, Poole-Frenkel,
  homogeneous energy landscape.
- Relevant pages: 4-7 discuss temperature/mobility, Shockley-related
  generation-recombination current, trap-associated processes, and PF context.
- Branch implication: strong device-context source for metadata gates and for
  dark-current suppression by reducing traps/energy disorder.
- Next step: extract any explicit dark-current equation and decide whether it
  updates M4 priors, PF diagnostics, or only device metadata.

#### Kim 2026 field-assisted charge extraction

- Status: `fulltext_extracted`.
- Strong keyword concentration: dark current, trap, tunneling, SCLC, thickness,
  field-assisted.
- Relevant pages: 1-5 contain most mechanism terms.
- Branch implication: device-context support for field-assisted extraction, but
  not yet formula validation for `reverse_field_assisted`.
- Next step: identify whether it provides a quantitative field-dependent dark
  current model or only a qualitative/device-design explanation.

#### Wu 2023 PbS CQD photodetector tutorial

- Status: `fulltext_extracted`.
- Strong keyword concentration: dark current, tunneling, trap, recombination,
  diffusion, thickness, temperature.
- Relevant pages: 8-14 contain dark-current and mechanism context.
- Branch implication: likely best metadata/background source for PbS CQD PD
  device classes, operating regions, and required measurements.
- Next step: extract a metadata checklist and integrate with
  `DEVICE_METADATA_TEMPLATE.md`.

#### Mark & Helfrich 1962 SCLC

- Status: `fulltext_extracted`, formula pages located.
- Strong keyword concentration: trap, space-charge, dark current, temperature.
- Relevant pages: 2-9 cover SCLC theory and experimental dark-current curves in
  organic crystals.
- Branch implication: Source A candidate for SCLC/power-law mode, not for PbS PD
  physical promotion by itself.
- Next step: extract the trap-free/trap-limited SCLC equations and required
  thickness/mobility/permittivity metadata.

#### Murgatroyd 1970 field-enhanced SCLC

- Status: `fulltext_extracted`, formula pages located.
- Strong keyword concentration: Frenkel, space-charge, trap.
- Relevant pages: 2-4 contain Mott-Gurney and Frenkel-enhanced SCLC derivation.
- Branch implication: Source A candidate for field-enhanced SCLC, relevant to
  future QLED/high-forward mode.
- Next step: extract the final J-V approximation and required thickness/field
  terms.

#### Yang 2023 interfacial oxide

- Status: `fulltext_extracted`.
- Strong keyword concentration: dark current, oxide, trap, temperature.
- Branch implication: device-context support for reverse-bias dark-current
  suppression by interfacial oxide layers.
- Next step: determine whether it provides a usable model equation or only
  structural/device evidence.

#### Wang 2023 imager with suppressed dark current

- Status: `fulltext_extracted`; duplicate PDF exists.
- Strong keyword concentration: dark current, oxide, recombination,
  trap-assisted tunneling, shunt, series resistance, Shockley.
- Branch implication: strong device-context source for suppressed dark current,
  recombination, shunt/series interpretation, and TAT discussion.
- Next step: remove duplicate PDF after confirmation, then extract model or
  equivalent-circuit details.

### Round 2 model consequences

- `reverse_trap_saturation` should be treated as obsolete naming. The replacement
  direction is now clearer: build a sourced TAT diagnostic from Hurkx 1992 plus
  Yan 2024 and Tran 2025 device context.
- `reverse_field_assisted` should remain diagnostic. Kim 2026 and Ma 2026 support
  field-assisted or PF-related device context, but the code must become
  field-domain and metadata-gated before physical interpretation.
- `high_forward_power` should stay separate from PbS PD. Mark-Helfrich 1962 and
  Murgatroyd 1970 support SCLC/field-enhanced SCLC theory, but a QLED/high-
  forward mode needs thickness, mobility, permittivity, and turn-on voltage
  metadata.
- M4 `clean_double_diode` is strengthened as a first-stage candidate by the
  recombination/diffusion literature path, but numerical ideality profiling still
  remains diagnostic.

## Round 3: Formula-Mapping Pass From User-Provided PDFs

This pass starts the transition from `fulltext_extracted` toward
`read_verified`. Code formulas are still unchanged.

### Yan 2024 PbS CQD TAT

- DOI: `10.1109/ted.2024.3427611`.
- Direct relevance: strongest current Source B for PbS CQD reverse dark-current
  decomposition and a strong Source A candidate for a future TAT branch.
- Extracted formulas on page 3:
  - diffusion current `Idiff`;
  - generation-recombination current `Ig-r`;
  - trap-assisted tunneling current `Itat`;
  - band-to-band tunneling current `Ibtb`;
  - shunt current `Ish = V / Rsh`;
  - total dark current as the sum of these components.
- Required variables explicitly include absorber thickness `d`, mobility `mu`,
  diffusion length `L`, carrier lifetimes, depletion width, trap energy location,
  trap density, tunneling effective mass, trap-potential matrix element, built-in
  voltage, permittivity, and maximum electric field.
- Diagnostic plot implications:
  - component-resolved dark-current plot;
  - reverse-bias second-derivative or onset evidence for TAT;
  - temperature comparison if available;
  - field/voltage mapping with `Emax`, not only raw voltage.
- Code consequence: this does not validate the current
  `reverse_trap_saturation = -A*x*exp(-C*x)` formula. It supports replacing that
  empirical branch with a named TAT diagnostic/physical candidate that is
  metadata-gated.

### Wang 2023 PbS CQD Imager

- DOI: `10.1021/acsami.3c12918`.
- Direct relevance: PbS CQD photodiode device-context source for the existing
  baseline-style decomposition.
- Extracted model statement: the dark-current fit includes diode current, ohmic
  leakage, and non-ohmic leakage; the paper associates non-ohmic leakage with
  tunneling through midgap defect states at the p-n junction interface.
- Code consequence: this is useful device-context support for the project
  baseline `J0 + Rsh + k|V|^m sign(V)` structure, but it does not by itself make
  the `k` term a fully physical branch. It should be reported as empirical or
  semi-empirical non-ohmic leakage unless the exact paper equation, variables,
  and fitting assumptions are fully mapped.

### Tran 2025 Tunneling Suppression

- DOI: `10.1021/acsami.4c22853`.
- Direct relevance: strong PbS/CQD device-context source for high-reverse-bias
  tunneling-current suppression by an injection-blocking layer.
- Extracted mechanism: dark J-V characteristics are analyzed with the Simmons
  approximation for metal-semiconductor tunneling barriers, and Fowler-Nordheim
  tunneling threshold shifts with MoOx barrier thickness.
- Required metadata: injection-blocking material, barrier thickness, barrier
  height, electrode/interface identity, and reverse-bias range.
- Code consequence: supports a future tunneling/barrier diagnostic and metadata
  requirements; it does not validate the current voltage-only
  `reverse_field_assisted` or `reverse_trap_saturation` expressions.

### Murgatroyd 1970 Field-Enhanced SCLC

- DOI: `10.1088/0022-3727/3/2/308`.
- Direct relevance: Source A candidate for a future field-enhanced SCLC branch,
  especially for QLED/high-forward data, not for default PbS photodiode mode.
- Extracted formula direction: starts from the Mott-Gurney law and adds a
  Frenkel field-enhancement factor. The final usable approximation is a
  thickness- and field-dependent current density, not a voltage-only quadratic
  term.
- Required metadata: layer thickness, dielectric constant, mobility, trap
  assumptions, and field mapping.
- Code consequence: current `high_forward_power = A*max(U - Vt, 0)^2` remains
  an empirical high-forward residual. A proper SCLC mode should be separate and
  metadata-gated.

### Mark & Helfrich 1962 SCLC

- DOI: `10.1063/1.1728487`.
- Direct relevance: foundational Source A for trap-limited and trap-free SCLC in
  organic crystals.
- Extracted formula direction: trap-limited SCLC and Child/Mott-Gurney style
  trap-free SCLC depend on thickness, mobility, permittivity, trap density or
  trap distribution parameters.
- Code consequence: useful for a QLED/high-forward physical mode, but not enough
  to promote `high_forward_power` without device metadata.

### Ma 2026 and Kim 2026 Field/Trap Context

- Ma DOI: `10.1021/acs.nanolett.6c00907`.
- Kim DOI: `10.1002/adom.202502664`.
- Direct relevance: recent PbS/CQD device-context sources for trap density,
  energy landscape, Poole-Frenkel-like field dependence, and field-assisted
  extraction/dark-current suppression.
- Code consequence: both support metadata requirements and mechanism labels, but
  neither should be used to validate a voltage-only PF branch without an actual
  field-domain formula and thickness/permittivity metadata.

### Next extraction tasks

1. Convert Yan 2024 formulas into a proposed `reverse_tat_yan` candidate spec,
   still disabled by default until metadata gates are decided.
2. Compare Yan 2024 TAT with Hurkx 1992 and decide whether the code should use
   a Hurkx-style recombination-rate model or Yan's dark-current decomposition.
3. Transcribe Tran 2025 Simmons/Fowler-Nordheim equations and map required
   barrier/layer metadata.
4. Transcribe Mark-Helfrich and Murgatroyd SCLC equations for a future QLED mode.
5. Extract Wu 2023 metadata checklist into `DEVICE_METADATA_TEMPLATE.md`.
6. Decide whether `reverse_trap_saturation` is renamed to empirical residual or
   replaced by a new `reverse_tat_hurkx` candidate.
