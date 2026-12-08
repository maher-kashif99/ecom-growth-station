# Ecom Growth Station — project structure

```
ecom_growth_station/                 project root (served at domain root)
├── .git/
├── index.html                       home page (clean URL: /)
├── 404.html
├── academy.html
├── account.html
├── contact.html
├── privacy.html                     privacy policy (clean URL: /privacy)
├── ebay-account-management.html
├── gallery.html
├── hire.html
├── join.html
├── purbana.html
├── services.html
├── team.html
├── virtual-assistant.html
├── workspace.html
├── favicon.ico                      favicons / app icons must stay at root
├── favicon-32.png
├── favicon-48.png
├── favicon-192.png
├── favicon-512.png
├── favicon.svg
├── apple-touch-icon.png
├── og-image.png
├── og-image.svg
├── site.webmanifest
├── sitemap.xml
├── robots.txt
├── llms.txt                         AI crawler standard; expected at root (/llms.txt)
├── README.md                        project manifest
├── yandex_8b1a79e6adda1540.html     domain verification (stays at root)
├── 0d07241cfca74e2c8328af19292254ea.txt
├── vercel.json                      Vercel deployment config (must stay at root)
├── _headers                         Cloudflare/Netlify headers (must stay at root)
├── _redirects                       Cloudflare/Netlify redirects (must stay at root)
├── .htaccess                        Apache config (must stay at root)
├── nginx-security.conf              Nginx reference config
├── .assetsignore                    exclude private files from Cloudflare Workers assets
├── wrangler.jsonc                   Cloudflare Worker config (assets + branded 404)
├── css/                             site stylesheets
│   ├── style.css
│   ├── account.css
│   ├── admin.css
│   └── workspace.css
├── js/                              site scripts
│   ├── main.js
│   ├── config.js
│   ├── local-links.js
│   ├── admin.js
│   ├── account.js
│   ├── workspace.js
│   ├── xlsx.js
│   └── promo-slide.js
├── media/                           site media
│   ├── photos/
│   ├── video/
│   └── gallery/
│       └── walmart/
├── vendor/                          third-party assets
│   ├── bootstrap.min.css
│   ├── bootstrap.bundle.min.js
│   └── supabase.js
├── email-templates/                 outbound email HTML (uses absolute URLs)
│   ├── welcome-customer.html
│   ├── order-service-update.html
│   ├── invoice-payment-reminder.html
│   ├── general-contact.html
│   ├── client-inquiry-response.html
│   └── README.md
├── supabase/                        database schema
│   └── schema.sql
├── scripts/                         local maintenance helpers (not deployed)
│   └── push-both.ps1                push to the public and deployment repositories
└── docs/                            documentation & reports
    ├── SECURITY_CHECKLIST_2026.txt
    ├── SEO_AUDIT_2026.txt
    ├── FIXES_2026-12-06.md          status of the December 2026 testing report
    └── STRUCTURE.md                 this file
```

## Why some files stay at root

These must remain in the project root and are intentionally NOT moved into folders:

- **HTML pages** — the site uses clean URLs (e.g. `/services`, `/academy`) mapped by `vercel.json`, `_redirects`, `.htaccess`, `nginx-security.conf` and `wrangler.jsonc`. Moving pages into subfolders would break those routes unless every link and rewrite rule is also updated.
- **Favicons / `site.webmanifest` / `apple-touch-icon.png`** — browsers and crawlers expect these at the domain root.
- **`robots.txt`, `sitemap.xml`, `llms.txt`** — standards expect them at root.
- **`vercel.json`, `_headers`, `_redirects`, `.htaccess`, `nginx-security.conf`, `wrangler.jsonc`** — host configuration files are only read from the root.
- **Domain-verification files** (`yandex_*.html`, `0d072...txt`) — verification crawlers check them at root.

## What was reorganized

- `promo-slide.js` → `js/promo-slide.js` (script tag in `index.html` and the image path inside `promo-slide.js` were updated accordingly).
- `SECURITY_CHECKLIST_2026.txt`, `SEO_AUDIT_2026.txt` → `docs/`.
- Added `docs/STRUCTURE.md`.
- Added `scripts/push-both.ps1`; block `scripts/` from public access like the other internal folders.

All internal page links use clean URLs (no `.html`), so they continue to resolve as long as the HTML pages stay at root and the deployment rewrite config is present.
