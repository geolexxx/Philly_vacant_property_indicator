# Philadelphia residential vacancy risk model

[Project README](../README.md) · [Risk map](https://geolexxx.github.io/Philly_vacant_property_indicator/dashboard.html#/map) · [Deployment guide](DEPLOY.md)

*MUSA Smart Cities Practicum, May 2026. Xiaoqing Chen, Jason Fan, Zhe Fang, Lingxuan Gao.*

> **Reading the results.** This report retains the practicum analysis and figures. The figures use the terminology of the original experiments. “Observed” and “ground truth” in those plots refer to an administrative proxy. The notes below reconcile the published dashboard with the saved Python notebook outputs, including ties in the City comparison and reuse of calibration data. The R Markdown files document the research workflow.

## Executive summary

PhillyStat360 estimates residential vacancy risk using 34 features from Philadelphia’s Office of Property Assessment, Department of Licenses and Inspections and Department of Revenue. Observed Vacancy Status (OVS) combines three administrative signals. The estimates help prioritize independent review.

| Stage | Records | Meaning |
| --- | ---: | --- |
| Feature table | 522,481 | 5,940 OVS positives before modeling filters |
| [Modeling sample](../code/python/04a_tidymodeling.ipynb) | 520,196 | 5,934 positives, 364,137 training records and 156,059 records in the original test split |
| [Parcel export](../code/python/05_output_analysis.ipynb) | 436,290 | Features after joining predictions to PWD geometries |
| [Dashboard ward totals](ward_stats.json) | 436,265 | Parcel counts across 66 wards after [tile aggregation](build_area_stats.py) |

The original ensemble achieved 0.9395 ROC AUC and 0.5461 average precision on the split used for isotonic calibration. Separating calibration from evaluation yielded 0.9375 ROC AUC on 78,030 records. Spatial validation, subgroup analysis and the City comparison below use different samples or models. Each addresses a different question.

The model produces parcel probabilities, scores, flags and rank tiers. The web map shows 4,518 flagged parcels, including 975 without a qualifying OVS signal. The City comparison uses a separate threshold and includes training records. It measures overlap with OVS at different list sizes. Neither list has been verified through a representative field survey.

---

## Background

Philadelphia was early on this problem. The City's Vacant Property Indicator launched in November 2016, when the Office of Innovation and Technology brought together administrative data from L&I, OPA, the Land Bank, and the Water Department into a public, multi-source reliability score. The framework still works. What has changed in the decade since is the data underneath it, the operational questions being asked of it, and the standard for what counts as defensible methodology when a public agency makes flagging decisions on private property.

The 2016 launch sits at the end of a longer trajectory. In 2010, the joint Penn IUR and Econsult study quantified vacancy as a $3.6 billion drag on household wealth in the city. The 2011 Doors and Windows ordinance required actual doors and windows on vacant buildings, building enforcement leverage on top of that economic argument. The Philadelphia Land Bank, established in 2013, consolidated the disposition of city-owned vacant parcels under a single body. By 2016 the data foundation was ready for OIT to launch the VPI as public open data.

The current VPI uses five administrative datasets, each as a binary flag, with weights set by hand from domain expertise in 2016 and no ground-truth performance metric attached. The framework was reasonable for its data and tooling. PhillyStat360 extends it in three ways. First, by replacing hand-set weights with a regression and random forest ensemble trained on the training portion of the labeled sample. Second, by engineering 34 features that capture vacancy as a trajectory rather than a single point in time, drawing on violation history, license activity, transfer history, and building condition. Third, by attaching a full statistical validation layer covering spatial cross-validation, prediction confidence intervals, calibration assessment, equity auditing, and head-to-head comparison against the existing VPI.

Use the score to prioritize review. A flag alone cannot establish occupancy or justify enforcement, liens or seizure.

---

## Data and outcome definition

**Code:** [`00_data_inventory.Rmd`](../code/r_code/00_data_inventory.Rmd), [`00b_new_data_check.Rmd`](../code/r_code/00b_new_data_check.Rmd), [`02_ovs_exploration_JF.Rmd`](../code/r_code/02_ovs_exploration_JF.Rmd), [`03_1_Ovs.Rmd`](../code/r_code/03_1_Ovs.Rmd)

We assembled the dataset from seven raw sources across three city agencies. From OPA: the parcel registry with property characteristics and sale history, plus historical assessment records. From L&I: full code violation history with status and dates, business license history with revenue codes, clean-and-seal records of city-initiated boarding actions, unsafe and imminently dangerous structure orders, and demolition and new-construction permits. From Revenue: the Real Estate Transfer summary, the full deed and transfer history that captures sheriff sales, repeat flips, and inter-deed price changes that the OPA `sale_date` field cannot. We also pulled the City VPI for benchmarking and the 2022 ACS five-year median household income at the census-tract level for the equity audit. Each dataset was profiled into a documented field-level dictionary with example values, types, and missing-value rates before any analysis began.

The outcome variable is the OVS (Observed Vacancy Status) label. A residential parcel has OVS equal to one if it meets any of three administrative conditions. First, a Clean & Seal action recorded within a two-year window of the training cutoff, with no subsequent demolition or new-construction permit. Second, an open code violation matching one of eleven specific vacancy codes (the 9-3904 series, the PM15-901 series, PM15-301, CP-102, CP-103, and the PM-102.4 family). Third, an active business license with revenue code 3219 (residential vacant) or 3634 (commercial vacant). The label is constructed once in [`03_1_Ovs.Rmd`](../code/r_code/03_1_Ovs.Rmd) and carried unchanged through every downstream step, so every analysis sits on the same outcome definition.

Triangulating across three independent administrative systems is more reliable than any single source. Clean & Seal captures severe cases the city has already physically intervened on. The vacancy violation codes capture properties flagged by inspectors during routine or complaint-driven activity. Vacant licenses capture owners who have self-declared vacancy, often to qualify for reduced tax treatment. Each source has its own selection biases, and the union is more complete than any one alone.

A consequence of the source breakdown shapes interpretation. Across the OVS-equal-one population, Clean & Seal dominates: 88.4 percent of vacant parcels are flagged through the C&S source, 6.1 percent overlap across sources, 3.6 percent appear only through open vacancy violations, and 1.9 percent only through active vacant licenses. The model will largely learn to predict which residential properties the city has already physically boarded up, plus catch earlier-stage signals for properties that have not yet reached that point. The final modeling sample has an OVS rate of 1.14 percent.

![OVS class balance](./graphs/ovs_class_balance.png)

![OVS source combinations](./graphs/ovs_combination_plot.png)

![OVS source overlap on residential parcels](./code/03_1_Ovs_files/figure-html/ovs-overlap-plot-1.png)

Validating the OVS label against independent OPA fields confirms it picks up real physical signals, not just administrative artifacts. OVS-equal-one parcels skew heavily toward exterior condition ratings of 5, 6, and 7 (the worst on the assessor's 1-to-7 scale). They tend to be older, with median year-built earlier than occupied parcels. Their median market value sits around $145K against $222K for occupied. Their distribution by OPA category leans toward the categories where vacancy is operationally meaningful.

![Exterior condition by OVS](./code/outputs/exteriorcondition.png)

![Year built by OVS](./code/outputs/year_built.png)

![Market value by OVS](./code/outputs/market_ovs.png)

![OPA category by OVS](./code/outputs/opa_cat.png)

Three case-study parcels tested the label early in the project. A severe-vacancy case with C&S records, open violations, and lapsed licenses confirmed the three-source composite identifies clear vacants. A commercial false-positive (a parking garage flagged by code PM15-901.1) led to the parking and commercial filter that lives in [`03_3_Features.Rmd`](../code/r_code/03_3_Features.Rmd), since that code applies to vacant property maintenance regardless of residential occupancy. A vacant-land false-negative confirmed that genuinely vacant land is largely invisible to the three-source definition, which motivated treating land separately rather than forcing it through the building model.

Vacancy rates also vary widely in space. Per-ZIP rates range from around 0.3 percent in newer or wealthier areas to around 17 percent in areas with concentrated disinvestment. The clustering is not random, which directly motivated the spatial cross-validation work later in the pipeline.

![ZIP-level OVS rates](./code/outputs/zip_summary.png)

![Vacant parcels map](./code/outputs/vacant_parcels_map.png)

---

## Feature engineering

**Code:** [`03_3_Features.Rmd`](../code/r_code/03_3_Features.Rmd)

The full feature matrix is engineered in [`03_3_Features.Rmd`](../code/r_code/03_3_Features.Rmd), the largest and most complex file in the pipeline. The guiding principle throughout is no temporal leakage. Every feature is constructed from data strictly before `TRAIN_CUTOFF`, fixed globally at 2025-10-01.

We built every feature in four windows: the last six months (acute current activity), the last two years (recent trend), the last three years (mid-term life history), and the last five years (long-term trajectory). A property with five violations in the last six months is operationally different from one with five spread over ten years, even though a flat count would treat them the same. Trend and acceleration features extend the same idea, capturing whether a property is getting worse, improving, or holding steady.

![Violation history faceted by OVS](./graphs/violations_faceted_by_ovs.png)

Exterior condition deserves a closer look because of how cleanly it separates. Vacancy rates rise monotonically with the assessor's 1-to-7 condition rating, with rating 7 (the worst) showing dramatically higher vacancy rates than rating 1.

![Vacancy rate by exterior condition](./graphs/exterior_condition_vacancy_rate.png)

The 34 features in the production model fall into six groups. Twelve violation features cover counts (total, four time windows, distinct, repeat), the resolution rate, life-history trends and acceleration, severity flags (maintenance, structural, fire safety), and recency. The eleven OVS-defining violation codes are explicitly excluded from violation features to prevent direct leakage. The model learns instead from the broader 54-code keyword set of vacancy-related violations, the 43 of which are not part of the label itself.

Nine RTT features capture deed and sheriff-sale history: total and windowed transfers, deed count, sheriff-sale flags, log price change between the two most recent deeds, and recency. RTT adds the full ownership history beyond the single most-recent OPA `sale_date`. Frequent re-sales can indicate distressed flipping, a sheriff sale is a direct foreclosure signal, and a log price decline between consecutive deeds suggests the market is pricing in deterioration risk.

Five OPA features cover exterior condition (the 1-7 assessor scale), building age, log livable area, log sale price, and days since last sale. Log market value and value-per-square-foot are deliberately excluded. Assessed values in Philadelphia carry well-documented racial and geographic bias, and including them would import that bias into the predicted score. Three Clean & Seal features capture history rather than current active status, since current active status is itself the OVS C&S rule and using it would be direct leakage. The C&S features the model does see are total events, days since last event, and the span between first and most recent (a chronic-problem measure). One license feature, `had_rental_then_vacant`, captures the lifecycle transition from rental license to later vacancy license, an unusually informative qualitative signal. Four spatial-lag features summarise neighborhood context.

Missing-value handling is conservative. Integer counts and rate fields are filled to zero (a missing parcel means no events occurred). Day-since fields are filled with a large sentinel value meaning no activity on record before the data starts. RTT price fields are left genuinely missing when a parcel has fewer than two arms-length sales, and median imputation handles them inside the modeling recipe. The final feature matrix covers around 522,000 parcels with around 80 columns; the production model uses the 34-feature subset described above.

![Top 20 univariate correlations](./graphs/univariate_correlation.png)

Before adding anything beyond OPA, we fit a baseline logistic regression on four OPA-only features (exterior condition, log market value, building age, log livable area) on around 276,000 parcels with non-missing values. Baseline AUC is 0.798. This is the floor the engineered feature set has to beat, and by enough to justify the engineering effort.

![Baseline ROC curve](./code/03_2_Analysis_files/figure-html/baseline-roc-1.png)

![Baseline predicted probability distribution](./graphs/baseline_prob_distribution.png)

---

## Modeling

**Code:** [`04a_tidymodeling.Rmd`](../code/r_code/04a_tidymodeling.Rmd)

The framing question is straightforward. At a 1.1 percent vacancy prevalence, which family of models ranks parcels best? We tested four base learners through `tidymodels`: logistic regression with L2 regularization via `glmnet`, a 500-tree random forest fit through `ranger`, XGBoost, and LightGBM via `bonsai`. Each was wrapped in the same recipe: median imputation for the few NA-bearing fields, a zero-variance filter, and ROSE synthetic minority oversampling applied only inside the training fold of each cross-validation split. Wrapping ROSE inside the recipe ensures the resampling step never leaks into the test fold. At 1.1 percent prevalence, models drift toward the majority class without correction. ROSE rebalances the training data, and class-weight tuning provides a complementary lever inside each model.

![ROSE versus no subsampling](./graphs/python/rose_subsampling_comparison.png)

The data was split 70/30 stratified random rather than temporally. We evaluated and discarded a temporal split early. Activity recency is itself a vacancy proxy via fields like `days_since_last_viol` and `cs_active_2yr`. A temporal split therefore induces severe distributional shift, with train OVS-equal-one rates around 0.2 percent against test rates around 6.9 percent, and AUC estimates become unreliable. Stratified random keeps both train (around 364K rows) and test (around 156K rows) at production prevalence. A later analysis compares recency cohorts within this snapshot. Future performance remains untested.

![Train versus test density check for overfitting](./graphs/python/overfit_check_density.png)

Once leakage-prone features were removed, the boosters had nothing left to exploit. Logistic regression scored 0.932 ROC-AUC on the test set. Random forest, 0.920. LightGBM dropped to 0.831, XGBoost to 0.810. Logistic regression and random forest captured the signal cleanly. The boosters over-committed to a few features and lost the long tail. We took logistic regression and random forest to production and kept the boosters as diagnostic comparators.

![ROC curves for all four base models](./graphs/python/roc_all_models.png)

The Vacancy Risk Score starts with an equal-weight average of raw logistic regression and random forest predictions. Isotonic regression maps that score to an estimated OVS probability. This monotone transformation can assign the same probability to many raw scores. In [04a](../code/python/04a_tidymodeling.ipynb), the raw-score cutoff of approximately 0.6606 selects 5,202 parcels before the geometry join. The exported `ensemble_flag` uses this rule. The five rank tiers (`qtile_tier`) and the calibrated probability bins (`prob_tier`) are separate fields. The dashboard’s “Citywide top 1% only” filter uses the rank tier within the mapped flagged set.

![Calibration curve for the ensemble](./graphs/python/calibration_curve.png)

![Calibrated versus raw probability distributions](./graphs/python/cal_vs_raw_distribution.png)

On the 156,059 rows also used to fit the original calibrator, ROC AUC was 0.9395, average precision was 0.5461 and the Brier score was 0.0068. The notebook labels average precision as PR-AUC. The positive rate of roughly 1.14 percent gives a reference point for interpreting average precision. Mean predicted probability across the full sample was 1.28 percent. The recalibration experiment below provides separate evaluation results. Variable importance from the random forest places C&S history, vacancy license history, violation trajectories, and recency signals at the top, with `n_violations_total`, `days_since_last_viol`, `n_cs_total`, `n_violations_recent`, and `has_fire_safety_code` the five strongest features.

![Random Forest variable importance, top 20](./graphs/python/rf_variable_importance.png)

Threshold sensitivity (precision and recall as functions of the decision cutoff) and the resulting five-tier probability distribution close out the modeling diagnostics. They establish how the score behaves across operating points before any policy is layered on top.

![Threshold sensitivity precision and recall](./graphs/python/threshold_sensitivity.png)

![Five-tier probability distribution](./graphs/python/tier_distribution.png)

---

## Validation

**Code:** [`04b_model_validation.Rmd`](../code/r_code/04b_model_validation.Rmd), [`04g_temporal_validation.Rmd`](../code/r_code/04g_temporal_validation.Rmd), [`04h_block_cv_rf.Rmd`](../code/r_code/04h_block_cv_rf.Rmd)

The headline test AUC alone is not enough to argue the model generalizes. Several engineered features are spatially smooth: neighborhood vacancy counts, ZIP-level aggregations, and the implicit information that a parcel near many flagged parcels is itself probably flagged. A standard random split puts neighbors on opposite sides of the train/test boundary, so the model effectively sees its training answer through neighborhood features when scoring the test set. We tested four validation regimes to bound how much of the headline number is real.

The first is a 10-fold spatial cross-validation grouped by ZIP code, where all parcels in a given ZIP are kept together (either all in training or all in test, never split across both). Mean AUC across the ten folds is 0.888 plus or minus 0.006. This is the lower-bound, conservative AUC for the random forest component, and the right number to defend against the strongest version of the spatial leakage critique.

![Spatial CV per-fold AUC and J-Index](./graphs/python/spatial_cv_performance.png)

The second is leave-one-ZIP-out cross-validation, holding out one entire ZIP at a time. To bound compute, we sampled 15 of Philadelphia's roughly 45 residential ZIPs and fit a fresh RF for each. Mean LOGO AUC is 0.885, very close to the 10-fold result. Median per-ZIP AUC is 0.95 and above; no sampled ZIP fell below the 0.70 threshold that would have flagged it for manual review. LOGO matters for deployment. If the city ever applies the model to newly annexed areas, or future data includes ZIPs not well represented in the training window, the LOGO result predicts how well the model performs in those situations.

![LOGO AUC by held-out ZIP](./graphs/python/logo_cv_by_zip.png)

The third test groups records by census tract. Each of five folds holds out entire tracts. [04h](../code/python/04h_block_cv_rf.ipynb) reports mean ROC AUC of 0.9677 with a standard deviation of 0.0083 across 320 tracts and 522,421 rows. This experiment uses the random forest alone. The ensemble reference line in the plot uses a different sample and split, so the gap cannot isolate the effect of spatial blocking.

![Block CV AUC by fold](./graphs/python/block_cv_rf_aucs.png)

The fourth compares recency cohorts, using `days_since_last_viol` as a cohort proxy because the training split is stratified random rather than temporal. The old cohort (last violation more than 1,100 days ago, or none on record) covers around 460,820 parcels at an OVS rate of 0.40 percent. The new cohort (violation within 520 days, roughly since early 2024) covers around 35,313 parcels at an OVS rate of 8.9 percent. The model's discrimination is actually higher on the new cohort (AUC 0.976 versus 0.958 on old), where the recent administrative trail is rich. Both cohorts come from the same snapshot. Testing for temporal decay requires a later sample.

![Temporal validation, old versus new cohort](./graphs/python/temporal_validation.png)

The spread of predictions across 500 trees provides a measure of disagreement. The original analysis calls this a confidence interval and reports a mean width around 0.047. Among parcels in the top one percent, around 4.3 percent had a width above 0.30. These widths are descriptive. Statistical coverage has yet to be established, and the dashboard does not automate any action based on them.

![Prediction confidence interval analysis](./graphs/python/prediction_ci_analysis.png)

Four sanity checks confirm the model learns from the right signals. Top features by Gini importance match the domain-sensible expected list. The calibration curve sits close to the 45-degree diagonal, slightly under-predicting by around 0.03 percentage points on average. Parcels carrying `cs_truly_active` score around 2.5 times higher than the no-signal group, and parcels with a vacancy license score around 4.5 times higher. Partial dependence on violation count rises monotonically from the first to the 99th percentile.

![04b feature importance reproduction](./graphs/python/rf_vip_04b.png)

---

## Subgroup performance and equity

**Code:** [`04b_vpi_comparison.Rmd`](../code/r_code/04b_vpi_comparison.Rmd)

Citywide AUC can mask substantial heterogeneity. A model that ranks well on average but poorly in specific neighborhoods or building types is not operationally usable. We split the citywide AUC along three axes (ZIP, building category, ward) and ran an equity audit by census-tract median household income.

[04b](../code/python/04b_vpi_comparison.ipynb) reports a median AUC of 0.973 and a fifth percentile of 0.949 across the 41 ZIPs with at least 50 parcels and five OVS positives. These descriptive results include training rows. The ZIP holdout tests above address geographic generalization separately.

![AUC by ZIP code](./graphs/python/auc_by_zip.png)

![Equity flag rate versus observed vacancy by ZIP](./graphs/python/equity_zip_scatter.png)

Per-category AUC across OPA building types is similarly uniform: single family at 0.980 across about 461,000 parcels, multi-family/duplex/triplex at 0.978 across 41,000 parcels, mixed use at 0.945 across 14,000 parcels, and apartments greater than four units at 0.942 across 3,600 parcels. Mean predicted probability tracks observed rate by category, which the stakeholder summary section examines in more detail.

We grouped tracts by ACS five-year median household income, with Q1 the lowest and Q5 the highest. Full-sample AUC among records with income data ranged from 0.9683 to 0.9775. Q1 had an observed OVS rate of 2.60 percent and a mean prediction of 2.93 percent. In Q5 those rates were 0.31 and 0.28 percent. The figure shows rates, while the notebook also reports AUC by group.

![OVS and predicted rates by census-tract income quintile](./graphs/python/equity_income_quintile.png)

Lower-income tracts have more recorded vacancy signals. Differences in exposure to inspections or complaints can affect both labels and model outputs. Similar ranking performance across groups cannot rule out unequal error rates or inspection burdens. The ward summaries below help reviewers examine where flags concentrate.

![Mean predicted probability by ward](./graphs/python/ward_mean_prob.png)

---

## Comparison to the City VPI

**Code:** [`04c_vs_city_vpi.Rmd`](../code/r_code/04c_vs_city_vpi.Rmd)

The City of Philadelphia publishes a binary Vacant Property Indicator on OpenDataPhilly. Of 8,048 original records, 6,418 residential parcel identifiers remained after filtering and deduplication. Eight lacked a match in the prediction table. This leaves 6,410 City flags in the 520,196-row benchmark.

[04c](../code/python/04c_vs_city_vpi.ipynb) takes the calibrated score at rank 6,410 and selects all scores at or above it. Including ties at that value (approximately 0.191) produces **8,499 flags**. The notebook calls the rule “matched prevalence” because that was the intended target. The actual lists differ by 2,089 records.

| Full-sample rule | Flagged | OVS positive | OVS negative | Precision | Recall |
| --- | ---: | ---: | ---: | ---: | ---: |
| City VPI | 6,410 | 3,416 | 2,994 | 53.3% | 57.6% |
| Ensemble including ties | 8,499 | 4,645 | 3,854 | 54.7% | 78.3% |
| Ensemble at 0.5 | 3,606 | 3,265 | 341 | 90.5% | 55.0% |

The comparison includes training data. It cannot establish performance under a fixed review budget. A future comparison could use a predeclared secondary sort and select exactly 6,410 records on independent data. The continuous ensemble score had full-sample ROC AUC 0.9786 and average precision 0.7538. The binary City flag yielded 0.7849 and 0.3116 respectively. The binary flag provides only one operating point.

![Ensemble versus VPI ROC and PR curves](./graphs/python/vs_city_vpi_roc_pr.png)

The two lists overlap on 3,199 parcels, of which 2,665 (83.3 percent) are OVS positive. Of the 5,300 model-only flags, 1,980 (37.4 percent) are positive. Of the 3,211 City-only flags, 751 (23.4 percent) are positive. Another 538 positives are among the 508,486 parcels flagged by neither method. This last group matters when designing an independent audit.

![Four-bucket disagreement summary](./graphs/python/vs_city_vpi_buckets.png)

![Per-ZIP precision scatter, ensemble vs VPI](./graphs/python/vs_city_vpi_zip_scatter.png)

![Disagreement map snapshot](./graphs/python/vs_city_vpi_map.png)

The review export contains 339 high-scoring parcels with OVS equal to zero. Overlap with the City VPI provides another lead for reviewers. It cannot confirm actual vacancy because administrative sources can overlap. Field verification would help distinguish missing signals from false positives.

![High-probability OVS-equal-zero candidate map](./graphs/python/vs_city_vpi_high_prob_ovs0_map.png)

---

## Operational use, recalibration, and explanations

**Code:** [`04e_operational_thresholds.Rmd`](../code/r_code/04e_operational_thresholds.Rmd), [`04d_recalibration.Rmd`](../code/r_code/04d_recalibration.Rmd), [`04f_local_explanations.Rmd`](../code/r_code/04f_local_explanations.Rmd)

A model that ranks well in the aggregate still has to be deployed at a specific operating point. [`04e_operational_thresholds.Rmd`](../code/r_code/04e_operational_thresholds.Rmd) translates scores into actionable inspection capacity through a per-ward capacity policy: inspect the top N parcels per ward, where N is one percent of that ward's residential parcel count per cycle. The ward-by-ward approach allocates inspection capacity proportionally to local building stock, rather than concentrating it where the score happens to be highest in absolute terms.

In [04e](../code/python/04e_operational_thresholds.ipynb), the one-percent-per-ward policy selects 5,232 parcels with 55.7 percent precision and 49.1 percent recall against OVS. The unchanged City list has 6,410 parcels, 53.3 percent precision and 57.6 percent recall. Their union has 9,874 parcels, 47.9 percent precision and 79.7 percent recall. This policy ranks parcels within each ward. The web export uses a citywide ranking, while the preceding benchmark uses a calibrated cutoff.

![Operational precision at one percent ward capacity](./graphs/python/operational_precision_at_capacity.png)

![Capacity threshold curve](./graphs/python/capacity_threshold_curve.png)

[04d](../code/python/04d_recalibration.ipynb) splits the original test rows into 78,029 calibration records and 78,030 evaluation records. Only the new calibrator excludes those evaluation rows from fitting. On those rows the new score (`ensemble_prob_v2`) had ROC AUC 0.9375, Brier score 0.0067 and mean predicted-to-observed ratio 1.0444. The original score had values of 0.9399, 0.0067 and 1.0208. The published export in [05](../code/python/05_output_analysis.ipynb) uses `ensemble_prob`.

![Reliability curve, original versus recalibrated](./graphs/python/recalibration_reliability.png)

[`04f_local_explanations.Rmd`](../code/r_code/04f_local_explanations.Rmd) addresses the question an inspector asks of any flagged address: why this one. We use TreeSHAP on the random forest component to produce per-parcel attribution. For each of the top 200 flagged parcels, the five features with the largest absolute SHAP value are recorded with magnitude and direction. The global SHAP summary places `days_since_last_cs` at the top. Clean & Seal recency is the single largest signal, with recent C&S pushing probability up and old C&S pushing it down. `n_cs_total`, `days_since_last_viol`, `n_violations_5yr`, and `n_violations_3yr` round out the top five drivers.

![Top SHAP drivers for flagged parcels](./graphs/python/shap_summary_topflags.png)

A useful pattern appears in the local explanations. Some neighborhood-level features push downward at flagged parcels. A high count of vacant parcels in the same ZIP can lower the ensemble probability for a specific parcel, presumably because the model already accounts for the neighborhood baseline elsewhere, and an individual parcel in a high-vacancy ZIP is comparatively less risky than one that looks unusual within its ZIP. [04f](../code/python/04f_local_explanations.ipynb) exports attributions for 200 parcels as an offline analysis. The public dashboard does not provide a live TreeSHAP explanation for each address.

---

## Stakeholder summaries

**Code:** [`05_output_analysis.Rmd`](../code/r_code/05_output_analysis.Rmd)

[`05_output_analysis.Rmd`](../code/r_code/05_output_analysis.Rmd) turns the production predictions into rollups stakeholders can scan without touching the model. None of these add new analytical content. They translate the per-parcel outputs into the units the city's operational and policy workflows actually use.

Per-category prediction summaries show the score doing meaningful work within building type. Mean predicted probability tracks observed rate by category. The probability distribution by category is right-skewed in every type, with mixed-use carrying the heaviest right tail. Per-category calibration sits close to the diagonal, so the model is honest within type and not just on average.

![Mean predicted probability by category](./graphs/python/mean_prob_by_category.png)

![Probability distribution by category](./graphs/python/prob_distribution_by_category.png)

![Category calibration scatter](./graphs/python/category_calibration.png)

The five-tier distribution by category is the unit dashboards display. About 98.88 percent of parcels sit in Very Unlikely (probability under 0.2). The Very Likely tier (above 0.8) holds about 0.47 percent of parcels, which is the operational high-risk pool. Tier counts and observed OVS rates per tier are reported within each category, confirming the probability scores discriminate within building type and not just across the population on average.

![Five-tier distribution by category](./graphs/python/five_tier_distribution.png)

Per-ZIP rollups are the spatial counterpart. Mean predicted probability is bar-charted by ZIP for direct ranking, and the ZCTA-level choropleth is the citywide-at-a-glance view that gets included in stakeholder briefings.

![Mean predicted probability by ZIP](./graphs/python/zip_mean_prob_bar.png)

![ZCTA choropleth of mean P(vacant)](./graphs/python/spatial_zip_choropleth.png)

---

## The application

**Code:** [`05_output_analysis.Rmd`](../code/r_code/05_output_analysis.Rmd), [`06_tiling.Rmd`](../code/r_code/06_tiling.Rmd)

The static [site](./) includes the [project overview](./Vacancy%20Risk%20Landing%20Page.html), [methodology](./PhillyStat360%20v2.html) and [interactive dashboard](./dashboard.html). MapLibre reads parcel tiles from PMTiles. Area summaries cover wards, census tracts and ZIP codes. Search draws from flagged GeoJSON, and the browser stores watchlists locally. Reports include ward briefs and CSV exports. See the [deployment guide](DEPLOY.md) for the web files and hosting requirements.

---

## Limitations and next steps

Three limitations deserve flagging directly. Each maps to a concrete next step.

Label-side bias is unaudited. The OVS label comes from city inspection workflows that visit some neighborhoods more than others. If a real vacancy in a low-poverty tract never gets inspected, the model learns to under-flag those areas, and the equity audit cannot detect that pattern because both the predictions and the observed rate inherit the same selection bias. A meaningful audit requires either an independent ground-truth source (street-view imagery, utility shutoff records, USPS vacancy data), a stratified field-truthed sample across income quintiles, or both. The 339-parcel candidate-review list is a small step in that direction, but a proper audit needs scale.

Residential is half the picture. Vacant land is a large issue in Philadelphia and is largely invisible to the three-source OVS definition; it warrants its own model trained on its own label. Commercial property is also out of scope here and warrants its own. The pipeline architecture supports parallel models, but neither has been built.

There is no inspector feedback loop yet. Field outcomes from inspectors visiting flagged parcels are exactly the data that would close the loop between prediction and ground truth, both validating the model and producing a richer, partially-confirmed label set for the next training run. Building the channel is more an institutional question than a technical one, but it is the highest-value thing the city could do to improve the model's accuracy over time.

A prospective comparison should define a review budget, settle how tied scores will be ordered and record field outcomes for cases unique to each list. Including a sample flagged by neither approach would help estimate how often both miss a vacancy.

## Dashboard Street View setup

A parcel popup can open Google Street View alongside the map. On smaller screens the panel opens below the map. Selecting another parcel updates the open panel. Close it with the close button or Escape.

For embedded imagery, follow these steps.

1. Create a Google Cloud project with billing enabled and enable **Maps Embed API**.
2. Set `googleMapsEmbedApiKey` in `docs/streetview-config.js` to your browser API key.
3. Restrict the key to **Maps Embed API** and the HTTP referrers used by your deployed site; include localhost only if needed for development. Browser keys are visible in page source, so restrictions are required.

See [Google’s setup documentation](https://developers.google.com/maps/documentation/embed/quickstart) for service requirements. Imagery loads on demand. Coverage, camera orientation and image date vary. Check that the image actually depicts the selected parcel.

Without a configured key, the panel displays an unavailable state and a working Google Maps Street View link. The embedded viewer displays Google’s own coverage or authentication errors; because it is cross-origin, an iframe load event does not establish successful imagery availability.
