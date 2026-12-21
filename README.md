# Account Analysis

`where-it-went.html` is the whole app: one file, no server, no accounts, no outside requests.

## Repository layout
This folder is the whole repository, source and site together. GitHub Pages serves the root:
- `index.html` is the app. It is built by `npm run build`, so don't edit it by hand.
- `manifest.webmanifest` and `icons/` give the home screen icon and full-screen mode. `.nojekyll` makes GitHub serve the files as they are.
- `src/`, `test/` and `build.mjs` are the source. `dist/` and `node_modules/` are not committed.

Turn on Pages for the main branch, root folder. Open the address on the phone and choose Add to Home Screen.
- Never commit statements, backups or CSV exports. The repository must be public on a free plan.
- On iPhone, add to the home screen first and add statements from the icon: it has its own storage, separate from Safari.
- Every repository under your-name.github.io shares one browser storage area. Other pages there can't read your data without the passphrase, but they could delete it. Keep backups.

## Use it
- **On one computer:** double-click the file.
- **On several devices or phones:** host the file on any https static host. Only the empty app is hosted; statements never go there. Each browser keeps its own data. Move data with Files and privacy > Download encrypted backup, then Restore on the other device.
- Opening the file from disk and from a website are separate storage areas. Pick one, or move data with a backup.

## Privacy design
- The page's Content-Security-Policy sets `connect-src 'none'` and allows only the one built-in script, by hash.
- Each person's data is one AES-256-GCM blob in IndexedDB. The key comes from their passphrase by PBKDF2-SHA-256, 600,000 rounds, and is never stored.
- A person's name is optional, stored only inside their encrypted data, and shown only after unlocking. It is never on the lock screen or readable in a backup. Visible without a passphrase: how many spaces exist and roughly how much data each has.
- Unlocking tries the passphrase against every space in the browser, so each space needs a different one.
- Not protected against: a weak passphrase, malware or a browser extension with access to the page, or someone altering the hosted HTML file.
- Anyone using the same browser profile can delete another person's data, but not read it. Keep backups.

## Rebuild
    npm ci
    npm test
    npm run build      # writes index.html (the site) and dist/where-it-went.html (for opening from disk)

`test/browser.py` is the end-to-end test (Python, Playwright, reportlab); its paths assume /home/claude/wiw.
