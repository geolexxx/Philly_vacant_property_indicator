# Philadelphia Vacant Property Indicator

*MUSA Smart Cities Practicum, May 2026. Xiaoqing Chen, Jason Fan, Zhe Fang, Lingxuan Gao.*

**Which residential properties should a field team review first?** This interactive map helps Philadelphia analysts compare neighborhoods, examine individual parcels and prepare a ward brief. It brings a machine learning model and city records into the same review workflow.

[**Open the risk map**](https://geolexxx.github.io/Philly_vacant_property_indicator/dashboard.html#/map) · [Project overview](https://geolexxx.github.io/Philly_vacant_property_indicator/) · [Methodology](https://geolexxx.github.io/Philly_vacant_property_indicator/PhillyStat360%20v2.html) · [Technical report](docs/TECHNICAL_REPORT.md) · [Run locally](#run-locally)

[![Philadelphia risk map showing mean predicted risk across wards, the area selector and citywide totals](docs/readme/map.jpg)](https://geolexxx.github.io/Philly_vacant_property_indicator/dashboard.html#/map)

The published map covers **436,265 parcels** across **66 wards**. Of the **4,518 flagged parcels**, **975** have no qualifying vacancy signal in the records used to construct the study label. Those cases give reviewers a concrete place to look for gaps in the data.

> **Experimental research tool.** A high score suggests where to investigate. Confirm occupancy independently before making any decision about a property or its residents.

## Try a review in Ward 40

A large ward can generate a long review list even when relatively few of its parcels are flagged. In [Areas](https://geolexxx.github.io/Philly_vacant_property_indicator/dashboard.html#/areas), Ward 40 has 275 flags across 15,538 parcels (1.77%). Ward 13 has fewer flags, 243, but nearly twice the flagged share (3.49%). Use the count to plan staff time and the share to compare concentrations.

1. **Choose an area.** [Open Ward 40](https://geolexxx.github.io/Philly_vacant_property_indicator/dashboard.html#/map?ward=40) or use **Find a ward** on the map. Switch to census tracts or ZIP codes to examine the same pattern at a different scale.
2. **Narrow the list.** Select **Show flagged parcels**, then **No recorded city signal**. The map shows 71 of the 275 flags. The area totals stay visible so you can see how much of the list the filter removed.
3. **Review a parcel.** Select a dot to inspect the score and recorded signals. Search by address or parcel number within the flagged set. Check the date and location of any Street View imagery before drawing conclusions.

![Ward 40 outlined in blue with the 71 flagged locations lacking an observed vacancy signal shown in red](docs/readme/ward.jpg)

Save candidates to **Watchlist** in the current browser. To prepare for a visit, open [Reports and exports](https://geolexxx.github.io/Philly_vacant_property_indicator/dashboard.html#/reports), select Ward 40 and print the brief. It includes the ward’s full flagged list, ordered by risk, with space for field notes. CSV downloads support further analysis.

| Compare areas | Prepare a ward brief |
| --- | --- |
| [![Ward counts and flagged shares in the sortable Areas table](docs/readme/areas.jpg)](docs/readme/areas.jpg) | [![Ward 40 selected for printing above four CSV downloads](docs/readme/reports.jpg)](docs/readme/reports.jpg) |

## How the web map works

The full parcel GeoJSON export is about 405 MB. Tippecanoe converts the polygons and their attributes into a **46.4 MB PMTiles archive**. MapLibre GL JS requests byte ranges from the archive as the map moves. At zoom level 13, parcel polygons become visible. An analyst can start with a ward overview without downloading every parcel polygon in Philadelphia.

```mermaid
flowchart TD
    A["City records"] --> B["R · labels and features"]
    B --> C["Python · parcel scores"]
    D["Parcel boundaries"] --> E["Spatial join"]
    C --> E
    E --> F["Tippecanoe · PMTiles"]
    E --> G["Flagged GeoJSON"]
    F --> H["Area statistics"]
    F --> I["MapLibre · parcel map"]
    H --> J["Area maps and tables"]
    G --> K["Search and ward briefs"]
    G --> I
    L["Area boundaries"] --> J
```

The [dashboard](docs/dashboard.html) runs as static HTML, CSS and JavaScript on GitHub Pages. On the main branch, `app-shell.js` handles navigation, watchlists and exports. `map-controls.js` manages geographic selection, layers and parcel filters. Small JSON summaries and GeoJSON boundaries drive the area views. A separate GeoJSON file supplies flagged locations on demand for search, filters and reports. The map uses an OpenStreetMap basemap, and the browser stores the watchlist locally. Serving the published data requires no application server or database.

**Why the counts differ.** The [modeling notebook](code/python/04a_tidymodeling.ipynb) scores 520,196 records. The [geometry join](code/python/05_output_analysis.ipynb) exports 436,290 features. The [area aggregation script](docs/build_area_stats.py) counts parcel identifiers once across tiles and groups them by available geography. The dashboard totals above come from the [ward summaries](docs/ward_stats.json).

## What the score measures

The team combined property assessments, licenses, violations, permits, Clean & Seal actions and transfer records from three Philadelphia agencies. **Observed Vacancy Status (OVS)** is positive when a parcel has at least one of these signals.

- A Clean & Seal action within two years of the study cutoff, with no subsequent demolition or new construction permit.
- An open violation under a qualifying vacancy code.
- An active vacant property license.

Of 520,196 modeling records, 5,934 (1.14%) met this definition. The model uses 34 features, including time since the last violation, patterns of property transfers and building condition. It averages raw logistic regression and random forest scores, then applies isotonic calibration. The dashboard’s review flag comes from the top 1% of raw scores before the geometry join. The optional **Citywide top 1% only** filter checks a separate rank tier, so it can narrow that list further.

### How well does it rank parcels?

The original run used a stratified 70/30 split. Its calibrator used the same 156,059 records later scored for evaluation. A [second experiment](code/python/04d_recalibration.ipynb) separated calibration from evaluation, giving a better estimate of performance on unseen records.

| Evaluation | Records evaluated | ROC AUC | Brier score |
| --- | ---: | ---: | ---: |
| Original calibration sample | 156,059 | 0.9395 | 0.0068 |
| Separate evaluation half after recalibration | 78,030 | 0.9375 | 0.0067 |

The original run also reported **0.5461 average precision**. Random ranking would yield about 0.0114 at the observed positive rate. With such a rare outcome, average precision helps show how effectively the ranking brings positive examples toward the top of the list.

### What does the model add to the City indicator?

The [benchmark notebook](code/python/04c_vs_city_vpi.ipynb) compares the City’s published Vacant Property Indicator (VPI) and the ensemble against OVS across the **full modeling sample**, including training rows. Precision is the share of flags that are OVS positive. Recall is the share of all OVS positives the list captures.

| Selection rule | Flagged | OVS positives found | Precision | Recall |
| --- | ---: | ---: | ---: | ---: |
| City VPI, matched residential records | 6,410 | 3,416 | 53.3% | 57.6% |
| Ensemble, calibrated score ≥ 0.5 | 3,606 | 3,265 | 90.5% | 55.0% |
| Ensemble, all ties at the 6,410th score | 8,499 | 4,645 | 54.7% | 78.3% |

The last rule adds **2,089 reviews** for a net gain of **1,229 OVS positives** over the City list. Ties at the cutoff expand the workload. The City list also captures 751 positives that this model rule misses. A team with a fixed budget would need an explicit tie-breaking rule and a fresh evaluation at that budget.

### Geography and equity

A [five-fold test](code/python/04h_block_cv_rf.ipynb) held out entire census tracts. The random forest alone averaged 0.9677 ROC AUC across folds on a separate 522,421-row sample. The [income analysis](code/python/04b_vpi_comparison.ipynb) grouped parcels by census-tract median household income and compared mean scores with observed signal rates.

| Tract-level cross-validation | Observed and predicted rates by income |
| --- | --- |
| ![Random forest AUC by held-out tract fold, ranging from 0.9564 to 0.9789](docs/graphs/python/block_cv_rf_aucs.png) | ![Mean predicted risk and OVS rates for five tract income groups, from lowest to highest income](docs/graphs/python/equity_income_quintile.png) |

In the lowest-income group, mean predicted risk was 2.93% and the OVS rate was 2.60%. Both measures depend on where inspections and reporting occur. An independent field sample across neighborhoods, including unflagged parcels, would help measure missed cases and unequal review burdens. The study covers residential property and leaves vacant land and commercial-only properties outside its scope.

## Run locally

With Node.js and npm installed, run these commands from a terminal.

```sh
git clone https://github.com/geolexxx/Philly_vacant_property_indicator.git
cd Philly_vacant_property_indicator
npx --yes http-server@14.1.1 docs -a 127.0.0.1 -p 8080 -c-1
```

Open the [local dashboard](http://127.0.0.1:8080/dashboard.html#/map). The repository includes the map data. Internet access supplies external libraries and basemap tiles. If parcels stay blank when you zoom in, check HTTP range support in the [deployment guide](docs/DEPLOY.md).

## Reproduce the research

The repository includes code, notebook outputs and published map files. A full rebuild requires the original source extracts and local path configuration. Raw data, intermediate tables and trained models are excluded from Git.

| Stage | Where to start |
| --- | --- |
| Inventory and prepare inputs | Review the [data inventory](code/r_code/00_data_inventory.Rmd) and set the raw data paths in the [R Markdown files](code/r_code/). |
| Build labels and features | Run [03_1](code/r_code/03_1_Ovs.Rmd) and [03_3](code/r_code/03_3_Features.Rmd) to produce the residential feature table. |
| Train and evaluate | Update the Colab paths in the [Python notebooks](code/python/). Start with `04a`, then use `04b` through `04h` for diagnostics and policy comparisons. |
| Publish map data | Run [05](code/python/05_output_analysis.ipynb) and [06](code/python/06_tiling.ipynb), copy the web exports into [docs](docs/) and rebuild area statistics. |

The [technical report](docs/TECHNICAL_REPORT.md) includes the full analysis, figures, limitations and links to the corresponding code.

## Team

**Xiaoqing Chen, Jason Fan, Zhe Fang and Lingxuan Gao**

University of Pennsylvania · Master of Urban Spatial Analytics · Smart Cities Practicum · May 2026

Developed in collaboration with the City of Philadelphia’s Office of Innovation and Technology and PhillyStat360. Basemap © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
