# Kamand Map

An interactive map of the IIT Mandi Kamand campus and Mandi town, made by students for students. It's a Progressive Web App (PWA): one link works on Android, iPhone and laptops, students can "Add to Home Screen", and it keeps working on patchy campus Wi‑Fi.

No build step, no API keys. Plain HTML/CSS/JS + [MapLibre GL](https://maplibre.org) (3D), [OpenFreeMap](https://openfreemap.org) vector tiles from OpenStreetMap, and free AWS terrain tiles for the hills.

## Features

- Search across names and nicknames ("pine", "library", "TT", "ISBT")
- Category filters: hostels, food, academic, health, sports, transport, sights…
- "You are here" GPS dot, with distance and rough walking time to a place
- Directions via Google Maps (walking on campus, driving in town)
- Shareable link per place (`…/#place=pine-mess`) for "meet me at…"
- Jump to North campus, South campus, Mandi town or the wider region
- Bus timings panel with the next departure highlighted
- Works offline: app, places and map tiles you've already viewed are cached
- Dark mode follows the phone's setting
- Right-click (desktop) or long-press (phone) on the map to get coordinates and a ready-to-paste GeoJSON snippet for a new place

## ⚠️ Before sharing with students: fix the starter data

The names in `data/places.geojson` come from the Dean of Students hostel page and the infra office pages, but **most pin positions are approximate** (placed around each campus's centre). Every place has `"verified": false` and shows an "Approx. location" tag in the app until someone checks it.

To fix a place:
1. Open the app, long-press the real spot on the map, and note the coordinates.
2. In `data/places.geojson`, update that place's `coordinates` (**order is `[longitude, latitude]`**) and set `"verified": true`.

`data/bus.json` holds **sample** timings. Replace them with the official timetable and set `"verified": true`.

## Data format

```json
{
  "type": "Feature",
  "properties": {
    "id": "pine-mess",            // unique, used in share links
    "name": "Pine Mess",
    "category": "food",           // academic | hostel | food | health | sports | admin | transport | shop | sight | other
    "area": "North Campus",
    "description": "Mess / dining hall.",
    "aliases": ["Pine", "mess"],  // optional: extra search words
    "timings": "7:30–9:30, 12:30–2:30, 7:30–9:30", // optional
    "phone": "",                  // optional
    "verified": false
  },
  "geometry": { "type": "Point", "coordinates": [76.9950, 31.7815] }
}
```

You can also edit visually at [geojson.io](https://geojson.io): open the file, drag pins, save.

## Run locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

(Service workers and GPS need `localhost` or HTTPS.)

## Host it (free)

- **GitHub Pages**: Settings → Pages → Deploy from branch → `main` / root. Needs a public repo on a free GitHub plan.
- **Netlify / Vercel / Cloudflare Pages**: import the repo, no build command, publish directory `/`. Works with private repos.

After deploying, bump `VERSION` in `sw.js` whenever you change `app.js`/`styles.css` so phones pick up the new version. Data changes show up on their own.

## Ideas for next steps

- Trace building outlines (polygons) and draw them under the pins
- In-app walking routes with OSRM / GraphHopper (campus paths need to be in OpenStreetMap first)
- Contribute verified places back to OpenStreetMap so every map app benefits
- Photos per place, mess menus, shop opening hours

## Credits

Map data © OpenStreetMap contributors (ODbL). Leaflet © Volodymyr Agafonkin (BSD-2, see `vendor/leaflet/LICENSE`).
