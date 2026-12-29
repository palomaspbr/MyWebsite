# Trips of the Year (/trips/)

- `trips/`: the page. `globe.js` draws the globe and the 9:16 video, `trips.js` is the page, the login and the editor.
- The video is made frame by frame with WebCodecs and `trips/vendor/mp4-muxer.mjs` (5.2.2, MIT); browsers without it record live.
- `trips/competitions/`: the competitions map. Its data is the HTML list (`data-at="lat,lon"` puts a pin on the map).
- `worker/trips/`: API and storage (Durable Object). Login: user Paloma + the secret `MYDRIVE_PASSWORD`, checked there.
- City, country and month are stored, plus the exact days (of the trip and of each leg) if Paloma fills them in (optional). There are no fields for flight numbers or hotels.
- `seed.js` fills the database once, the first time. After that, trips are edited on the site.
- `build_data.py` rebuilds the map picture, country shapes, flags and city list.
- Test: `tests/trips/api.test.mjs` (how to run it is at the top of the file).
