# Expense Tracker

A small offline-first expense tracker you can install on your phone like an app.
No build step, no dependencies, no account. Your data stays in your browser.

## Features
- Income / expense entries with categories, notes and dates
- Month view (previous / next / this month / all time) with Net, Income and Expenses
- "Where it went" category breakdown
- Search and filter, edit, delete with Undo
- Export backup (JSON), export CSV, import backup
- Works offline and can be installed to the home screen

## Project structure
```
index.html          page markup
manifest.json       app name, colours and icons (makes it installable)
service-worker.js   caches the app so it opens offline
css/styles.css      all styles (responsive: 2 panes on wide screens, 1 column on phones)
icons/              app icons
js/
  config.js         constants (limits, default categories)
  utils.js          money (integer paise) and date helpers
  state.js          in-memory UI state (selected month, filters, edit mode)
  storage.js        localStorage read/write, in-memory fallback, old-data upgrade
  logic.js          validation, totals, filtering, CSV, backup import (pure functions)
  ui.js             drawing the page (safe DOM building, no innerHTML with user text)
  app.js            user actions, event wiring, service worker registration
```
Scripts are plain (not ES modules) on purpose, so the app also opens by double-clicking `index.html`.
Load order matters and is set in `index.html`.

## Run it on your computer
Double-click `index.html` to try it. For everything (offline mode, install), use a local server:

```
cd expense-tracker
python3 -m http.server 8000
```
Then open http://localhost:8000

## Use it on your phone
Phones only allow "install" and offline mode on **https**, so host it once (both options are free):

**Netlify (quickest):** go to https://app.netlify.com/drop and drag the `expense-tracker` folder in. You get an https link.

**GitHub Pages:** create a repository, upload the contents of this folder, then Settings -> Pages -> Deploy from branch (main, root).

Then open the link on your phone:
- **Android (Chrome):** menu -> Install app / Add to Home screen
- **iPhone (Safari):** Share -> Add to Home Screen

Open it once with internet so the fonts and files get saved; after that it works offline.

## Your data
- Data is stored **per browser and per device**. Your phone and laptop do not sync.
  To move data: Export backup (JSON) on one, Import backup on the other.
- Clearing browser data erases it. Export a backup now and then.
- Saving to the Home Screen on iPhone protects the data from Safari's cleanup of unused websites.

## Updating the app
After changing any file, open `service-worker.js` and change the version in
`CACHE_NAME` (for example `expense-tracker-v7` to `expense-tracker-v8`).
If you add a new file, also add it to the `APP_SHELL` list there.
Phones then fetch the new files on the next open.
