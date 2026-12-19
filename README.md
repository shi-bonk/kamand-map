# Kamand Map

An illustrated map of the IIT Mandi Kamand campus, the road down the Uhl valley and Mandi town, made by students for students. It's a Progressive Web App (PWA): one link works on Android, iPhone and laptops, students can "Add to Home Screen", and it keeps working on patchy campus Wi‑Fi.

No build step, no API keys. Plain HTML/CSS/JS.

## The map

`index.html`, `illus.js`, `illus.css`, `icons.js`: one hand-drawn-poster style "diorama" of the whole valley, from Mandi town up the Uhl to IIT Mandi's North and South campuses. It's a raised island of green terraces with layered earth sides, rivers, roads, the key buildings and trees, drawn on a canvas with a custom isometric projection. Key places get red numbered pins and big circular badges with curved names.

- **Go to** dropdown (under the title) flies the camera: whole map, Mandi, the road, IIT Mandi, North campus, South campus. It also has Google Maps links for IIT Mandi and Mandi town.
- **Key** is open on the left (collapse it with the arrow; it starts collapsed on phones)
- **Controls**: drag with one finger or the mouse to pan, pinch or scroll to zoom, twist with two fingers or right-drag to rotate (right-drag up/down tilts), long-press to copy a spot's coordinates
- **Filters** by category (food, pharmacy, market, stationery, buses, ATMs, health…) and **View** sliders for rotate, tilt, hill height and building height
- Search across places, nicknames and ~300 shops, cafés and pharmacies. Places outside the map open in Google Maps.
- **Buses**: the real institute timetable (w.e.f. 9 Nov 2026) with day picker, "leaving after" slider and countdowns; buses on the road are estimated live. Deep link: `…/?buses`
- **Road trip** slider rides the route from North campus to the Mandi bus stand
- Links: `…/#mandi`, `…/#north`, `…/#p/pine-mess`

## Data

| File | What it is |
| --- | --- |
| `data/places.geojson` | Curated places. `key: true` puts a numbered pin on the illustrated map. `verified: false` means the position is approximate. |
| `data/unplaced.json` | Places we know exist but haven't pinned yet (shown under "Not on the map yet") |
| `data/poi.json` | Shops, cafés, pharmacies etc. `[name, category, lon, lat]` from Overture Maps |
| `data/bus.json` | Institute bus timetable. Each trip: `route`, `dir`, `days`, `bus`, `stops: [[name, "HH:MM" or null]]` |
| `data/scenes/world.json` | Baked illustration geometry: island outline, terrace levels, water, roads, buildings, labels |
| `data/scenes/route.json` | The bus route from North campus to Mandi ISBT |

The scene file is generated offline from [Overture Maps](https://overturemaps.org) (roads, buildings, water, places) and AWS Terrain Tiles (elevation), then simplified and projected to metres. To re-bake, run the Python scripts (pyarrow, shapely, scikit-image, scipy, networkx) that read Overture GeoParquet over anonymous S3 for the Mandi bounding box.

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

- Map data © OpenStreetMap contributors (ODbL), via Overture Maps Foundation (CDLA Permissive 2.0 / ODbL)
- Terrain: AWS Terrain Tiles (Mapzen, SRTM and others)
- Bebas Neue font by Dhiti Thongtaeparak, SIL Open Font License 1.1
- Bus timetable: IIT Mandi Institute Vehicle Schedule, w.e.f. 9 Nov 2026
