# Kamand Map

An illustrated map of the IIT Mandi Kamand campus, the road down the Uhl valley and Mandi town, made by students for students. It's a Progressive Web App (PWA): one link works on Android, iPhone and laptops, students can "Add to Home Screen", and it keeps working on patchy campus Wi‑Fi.

No build step, no API keys. Plain HTML/CSS/JS.

## Two maps in one app

**Illustrated map** (`index.html`, `illus.js`, `illus.css`, `icons.js`): a hand-drawn-poster style "diorama". Each scene is a raised island of green terraces with layered earth sides, rivers, roads, little buildings and trees, drawn on a canvas with a custom isometric projection. Key places get red numbered pins and big circular badges with curved names; a numbered key lists them.

- Three scenes: **Kamand** (North + South campus), **The Road** (Kamand → Mandi, 20 km) and **Mandi** town
- Pan, pinch/scroll to zoom, two-finger or Shift+scroll to rotate; View menu with rotate, tilt, hill height and building height sliders
- Glass windows that melt in with an arrow pointing at what you tapped
- Search across places, nicknames and ~300 shops, cafés and pharmacies
- Show menu to filter by category (food, pharmacy, market, stationery, buses, ATMs, health…)
- **Buses**: the real institute timetable (w.e.f. 9 Nov 2026) with day picker, "leaving after" time slider and countdowns; buses on the road are estimated live on the Road scene. Deep link: `…/?buses`
- **Road trip** slider: ride the route from North campus to the Mandi bus stand
- Shareable links per scene and place: `…/#kamand/pine-mess`
- Right-click (desktop) or long-press (phone) to copy the coordinates and a ready-to-paste GeoJSON snippet

**Live 3D map** (`live.html`, `live.js`, `styles.css`): real streets, 3D buildings and terrain with [MapLibre GL](https://maplibre.org), [OpenFreeMap](https://openfreemap.org) vector tiles and AWS terrain tiles. Use it for every shop OpenStreetMap knows about.

## Data

| File | What it is |
| --- | --- |
| `data/places.geojson` | Curated places. `key: true` puts a numbered pin on the illustrated map. `verified: false` means the position is approximate. |
| `data/unplaced.json` | Places we know exist but haven't pinned yet (shown under "Not on the map yet") |
| `data/poi.json` | Shops, cafés, pharmacies etc. `[name, category, lon, lat]` from Overture Maps |
| `data/bus.json` | Institute bus timetable. Each trip: `route`, `dir`, `days`, `bus`, `stops: [[name, "HH:MM" or null]]` |
| `data/scenes/*.json` | Baked illustration geometry: island outline, terrace levels, water, roads, buildings, labels |

The scene files are generated offline from [Overture Maps](https://overturemaps.org) (roads, buildings, water, places) and AWS Terrain Tiles (elevation), then simplified and projected to metres. To re-bake, run the Python scripts (pyarrow, shapely, scikit-image, scipy, networkx) that read Overture GeoParquet over anonymous S3 for the Mandi bounding box.

### Fixing a place

1. Long-press the real spot on the map and paste the snippet.
2. In `data/places.geojson`, update the `coordinates` (**order is `[longitude, latitude]`**) and set `"verified": true`.

You can also edit visually at [geojson.io](https://geojson.io).

## Run locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

(Service workers and GPS need `localhost` or HTTPS.)

## Hosting

GitHub Pages: Settings → Pages → Deploy from branch → `main` / root. After changing JS/CSS, bump `VERSION` in `sw.js` so installed phones pick up the new version. Data changes show up on their own.

## Credits

- Map data © OpenStreetMap contributors (ODbL), via Overture Maps Foundation (CDLA Permissive 2.0 / ODbL) and OpenFreeMap
- Terrain: AWS Terrain Tiles (Mapzen, SRTM and others)
- MapLibre GL JS (BSD-3)
- Bebas Neue font by Dhiti Thongtaeparak, SIL Open Font License 1.1
- Bus timetable: IIT Mandi Institute Vehicle Schedule, w.e.f. 9 Nov 2026
