# Tabletop Tally

A board game scoring app that installs on an iPhone Home Screen and works offline. It has no build step, accounts or tracking. Scores stay on the device that recorded them.

- `model.js`: scoring rules, archive and backup checks
- `app.js`, `styles.css`: the screens
- `sw.js`: offline support. Raise `VERSION` here and in `app.js` with every release so that phones fetch the new files.

Run `npm test` for the scoring tests, and `python3 -m http.server` to try the app at `http://localhost:8000`.
