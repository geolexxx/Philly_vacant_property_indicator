# Run and publish the Philadelphia vacancy dashboard

[Project README](../README.md) · [Technical report](TECHNICAL_REPORT.md) · [Public map](https://geolexxx.github.io/Philly_vacant_property_indicator/dashboard.html#/map)

The site on `main` is static. The browser reads precomputed files directly from the published `docs/` directory. You can serve it without setting up Python, Flask, a tile server or a database.

## Preview a checkout

From the repository root, use Node.js and npm to run a server that supports HTTP byte ranges.

```sh
npx --yes http-server@14.1.1 docs -a 127.0.0.1 -p 8080 -c-1
```

Open the [landing page](http://127.0.0.1:8080/), [risk map](http://127.0.0.1:8080/dashboard.html#/map) or [Ward 40](http://127.0.0.1:8080/dashboard.html#/map?ward=40). The app needs HTTP or HTTPS to load data. Keep an internet connection available for external JavaScript, styles and OpenStreetMap tiles.

## Publish with GitHub Pages

1. Keep the HTML, scripts, styles, fonts, data and supporting materials together under `docs/`. Retain the existing filenames and capitalization.
2. In repository **Settings → Pages**, select **Deploy from a branch**, choose `main` and `/docs`, then save. The site starts at [index.html](index.html), which redirects to the project overview.
3. After the Pages deployment completes, test the project URL and its `dashboard.html#/map` route. Hash routes share one HTML entry point.

A different static host can serve the same directory. Keep the files on the same origin where possible. If you move the archive, update the archive URL in [dashboard.html](dashboard.html) and allow cross-origin range requests from the site.

## Verify the release

Run this check in a second terminal while the preview server is active. Replace the base URL to check another host.

```sh
base=http://127.0.0.1:8080
curl -sS -D - -o /dev/null -H 'Range: bytes=0-126' "$base/vacancy_predictions.pmtiles"
```

Expect `206 Partial Content` and `Content-Range: bytes 0-126/46368088` for the current archive. A `200` response with the full archive means the server ignored the range request. A tiny text response may indicate a Git LFS pointer or an HTML fallback. The tracked archives in this repository are binary files.

| Check | Expected result for the current snapshot |
| --- | --- |
| Open the risk map | Philadelphia shows 436,265 scored parcels and 4,518 flags. |
| Select Ward 40 and show flagged parcels | The ward has 275 flags. Selecting **No recorded city signal** leaves 71 on the map. |
| Return to the area map and zoom to level 13 or closer in a residential block | Parcel polygons appear. Check the archive request if area shading works but parcels are absent. |
| Open **Areas** and switch geography | Ward, census tract and ZIP tables show their respective summaries. |
| Select Ward 40 in **Reports and exports** | The print preview identifies the ward. CSV downloads contain column headers and data rows. |

## Files used by the site

| Function | Files under `docs/` |
| --- | --- |
| Entry points | `index.html`, `Vacancy Risk Landing Page.html`, `PhillyStat360 v2.html`, `dashboard.html` |
| Navigation, panel and styling | `app-shell.js`, `app-shell.css`, `map-controls.js`, `map-controls.css`, `colors_and_type.css`, `assets/`, `fonts/` |
| Parcel polygons | `vacancy_predictions.pmtiles`, layer `parcels` |
| Area shading and summaries | Matching `*_boundaries.geojson` and `*_stats.json` files for `ward`, `tract` and `zip` |
| Flagged points, search and exports | `vacancy_predictions_flagged.geojson` |
| Methodology and documentation | `code/`, `graphs/`, `readme/` and the Markdown files |
| Optional imagery | `streetview-config.js` |

The tiling workflow also produces `vacancy_flagged.pmtiles`. The dashboard uses the flagged GeoJSON for interactive review. Keep visible OpenStreetMap attribution and follow the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

## Refresh the data

1. Follow the [research workflow](../README.md#reproduce-the-research). The [export notebook](../code/python/05_output_analysis.ipynb) joins predictions to `PWD_PARCELS.geojson`. The [tiling notebook](../code/python/06_tiling.ipynb) runs Tippecanoe.
2. Copy the newly built PMTiles archives and `vacancy_predictions_flagged.geojson` from the same run into `docs/`. Keep the large intermediate parcel GeoJSON and raw extracts out of the published folder.
3. Rebuild the three statistics files from the repository root in a Python environment with the required packages.

```sh
python3 -m pip install pmtiles mapbox-vector-tile
python3 docs/build_area_stats.py
```

[build_area_stats.py](build_area_stats.py) reads the highest zoom level, deduplicates by parcel number and groups records by geography. It writes the three summary files and fetches missing tract and ZIP boundaries. Keep ward boundaries available separately. Check boundary identifiers, compare the flagged export with the ward totals, and update snapshot counts and screenshots when they change.

## Optional Street View

Set `googleMapsEmbedApiKey` in `streetview-config.js` only if you use embedded imagery. Browser keys are visible to visitors. Restrict the key to the Maps Embed API and the intended HTTP referrers. A local preview and the hosted site have different origins.

Without a configured key, the panel offers an external Google Maps link. If a configured key shows an authorization error, check the allowed referrers. Confirm the location and image date before using any imagery in a review.
