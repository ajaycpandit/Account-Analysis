# Where it went

`where-it-went.html` is the whole app: one file, no server, no accounts, no outside requests.

## Use it
- **On one computer:** double-click the file.
- **On several devices or phones:** host the file on any https static host. Only the empty app is hosted; statements never go there. Each browser keeps its own data. Move data with Files and privacy > Download encrypted backup, then Restore on the other device.
- Opening the file from disk and from a website are separate storage areas. Pick one, or move data with a backup.

## Privacy design
- The page's Content-Security-Policy sets `connect-src 'none'` and allows only the one built-in script, by hash.
- Each person's data is one AES-256-GCM blob in IndexedDB. The key comes from their passphrase by PBKDF2-SHA-256, 600,000 rounds, and is never stored.
- Visible without a passphrase: the names people chose, and roughly how much data they have.
- Not protected against: a weak passphrase, malware or a browser extension with access to the page, or someone altering the hosted HTML file.
- Anyone using the same browser profile can delete another person's data, but not read it. Keep backups.

## Rebuild
    npm ci
    npm test
    npm run build      # writes dist/where-it-went.html

`test/browser.py` is the end-to-end test (Python, Playwright, reportlab); its paths assume /home/claude/wiw.
