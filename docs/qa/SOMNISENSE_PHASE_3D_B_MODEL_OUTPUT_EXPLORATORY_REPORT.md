# SOMNISENSE — Phase 3D-B Exploratory Model C Output & Calibration Report

> **CRITICAL SCIENTIFIC NOTICE: `EXPLORATORY UCDDB PILOT — NOT STRICT EXTERNAL MODEL VALIDATION`**  
> Frozen Model C (`phase7_model_c:1.0.0`, 16 features, threshold `0.50`) was executed without retraining, weight changes, threshold adjustment, or calibration fitting. Because UCDDB fails strict input-contract equivalence (`8 Hz` smoothed `Pulse`/`SpO2`, `N=25` male-skewed referral cohort, central/mixed burden), these numbers are **strictly descriptive exploratory outputs**, NOT clinical validation or confirmed model accuracy.

| Field | Value |
|---|---|
| **Document ID** | PHASE-3D-B-MODEL-OUTPUT-EXPLORATORY |
| **Date** | 2026-11-28 |
| **Frozen Model Artifacts** | `phase7_model_c:1.0.0` (`5/5` SHA-256 unchanged pre & post) |
| **Statistical Resampling** | `2,000`-replicate patient-cluster bootstrap (`seed=42`, `N=25` subjects) |
| **Evidence File** | [ucddb_exploratory_model_metrics.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/ucddb_exploratory_model_metrics.json) |

---

## 1. Cross-Branch Model Score, Discrimination & Calibration Comparison

| Branch / Target | Eval Windows (`Pos/Neg`) | Median / Mean Score | `AUROC` (`95% Cluster CI`) | `AUPRC` (`95% CI`) | `Sens` / `Spec` (`@0.50`) | `PPV` / `F1` / `Bal Acc` | `Brier` / `LogLoss` | **`10-bin ECE` (`Slope / Int`)** |
|---|---|---:|---:|---:|---:|---:|---:|---|
| **`B1` Block-Mean / `Target A (Obstr)`** | `36,642` (`6,104 / 30,538`) | `0.3438 / 0.3892` | `0.8622` `[0.8175, 0.8956]` | `0.6076` `[0.4459, 0.7306]` | `0.7217` / `0.8386` | `0.4720 / 0.5707 / 0.7801` | `0.1486 / 0.4722` | **`0.2226` (`1.616 / -1.404`)** |
| **`B1` Block-Mean / `Target B (All A+H)`** | `41,508` (`10,970 / 30,538`) | `0.3642 / 0.4112` | `0.8380` `[0.7939, 0.8752]` | `0.6861` `[0.5662, 0.7747]` | `0.6815` / `0.8386` | `0.6027 / 0.6397 / 0.7601` | `0.1576 / 0.4921` | **`0.1492` (`1.493 / -0.770`)** |
| **`B1m` Mask `>100` / `Target B`** | `41,508` (`10,970 / 30,538`) | `0.3642 / 0.4112` | `0.8380` `[0.7939, 0.8752]` | `0.6861` `[0.5662, 0.7747]` | `0.6815` / `0.8386` | `0.6027 / 0.6397 / 0.7601` | `0.1576 / 0.4921` | **`0.1492` (`1.493 / -0.770`)** |
| **`B2` Decimate / `Target A (Obstr)`** | `36,263` (`5,921 / 30,342`) | `0.3531 / 0.3982` | `0.8546` `[0.8111, 0.8881]` | `0.5683` `[0.4106, 0.6929]` | `0.7219` / `0.8267` | `0.4396 / 0.5465 / 0.7743` | `0.1538 / 0.4834` | **`0.2359` (`1.608 / -1.492`)** |
| **`B2` Decimate / `Target B (All A+H)`** | `40,815` (`10,473 / 30,342`) | `0.3716 / 0.4193` | `0.8280` `[0.7838, 0.8662]` | `0.6481` `[0.5318, 0.7429]` | `0.6796` / `0.8267` | `0.5696 / 0.6197 / 0.7531` | `0.1634 / 0.5048` | **`0.1634` (`1.478 / -0.853`)** |
| **`B3` ECG-HR / `Target A (Obstr)`** *(non-strict HR sensitivity)* | `32,430` (`5,442 / 26,988`) | `0.4437 / 0.4785` | `0.8447` `[0.7927, 0.8827]` | `0.5597` `[0.4247, 0.6786]` | **`0.8444`** / **`0.6765`** | `0.3448 / 0.4897 / 0.7604` | `0.2007 / 0.5900` | **`0.3120` (`1.346 / -2.046`)** |
| **`B3` ECG-HR / `Target B (All A+H)`** *(non-strict HR sensitivity)* | `36,770` (`9,782 / 26,988`) | `0.4723 / 0.5021` | `0.8281` `[0.7865, 0.8594]` | `0.6525` `[0.5474, 0.7376]` | **`0.8266`** / **`0.6765`** | `0.4808 / 0.6080 / 0.7516` | `0.1984 / 0.5870` | **`0.2370` (`1.290 / -1.392`)** |

*Bootstrap Integrity Note:* All `2,000 / 2,000` bootstrap replicates contained both positive and negative classes (`invalid_single_class_replicates = 0`) across `B1`, `B2`, and `B3` primary evaluations because all `25` UCDDB clinic subjects exhibited both positive and negative sleep windows (`pos_subj = 25`, `neg_subj = 25`; `Target D` had `24` pos / `25` neg subjects, still yielding valid multi-class resamples).

---

## 2. Per-Subject Distribution & Diagnostic Findings

1. **Wide Between-Subject Heterogeneity (`N = 25`):**
   - On `B1 / Target A`: per-subject AUROC spans **`[0.7731 p05, 0.9270 p95]`** (`mean = 0.8589 ± 0.0558`, `median = 0.8487`, `IQR = 0.0744`), with per-subject median Sensitivity `0.7149` and median Specificity `0.8187`.
   - On `B1 / Target B`: per-subject AUROC spans **`[0.7512 p05, 0.9166 p95]`** (`mean = 0.8330 ± 0.0767`, `median = 0.8411`, `IQR = 0.1143`).
   - Wide patient-clustered confidence intervals (e.g. `Target A` `AUPRC [0.446, 0.731]`, `Sens [0.597, 0.812]`; `Target B` `AUROC [0.794, 0.875]`) prove that `N = 25` subjects is severely underpowered for tight precision/calibration confirmation.
2. **Severe Probability Calibration Mismatch (`ECE = 14.9%–31.2%`):**
   - Model C emits `mean score = 0.389` vs `16.66%` positive rate on `Target A` (`ECE = 0.2226`, `intercept = -1.4044`) and `mean score = 0.411` vs `26.43%` positive rate on `Target B` (`ECE = 0.1492`).
   - Switching to raw ECG-derived HR (`B3`) systematically shifts `hr_mean_absolute_diff` upward (`coef=+0.166`, plus lower `hr_min` & higher `hr_max`), pushing median predicted score from `0.344 -> 0.444`, raising `@0.50` sensitivity (`0.722 -> 0.844`) at the cost of collapsing specificity (`0.839 -> 0.677`) and inflating `ECE` to `31.20%`.
   - This quantitatively reinforces **SOMNISENSE Step 2F's warning (`Probability calibration has not been established`)**: raw Model C outputs are uncalibrated discriminative scores and **must NOT be interpreted as clinical disease probabilities**.
3. **Block-Mean (`B1`) Slightly Outperforms Naive Decimation (`B2`):** `B1` retains `379` more `Target A` windows (`693` more `Target B`) under SQE and delivers higher AUPRC (`0.6076 vs 0.5683`) and lower ECE (`0.2226 vs 0.2359`) because `8`-sample intra-second averaging reduces quantization jitter (`mad`) without delaying windows across seconds.
