# Ecom Growth Station — Technologies, File Roles & JS/CSS Implementation (Viva Guide)

This document explains **what technologies are used**, **which file does what**, and **where/how JavaScript and CSS are implemented**, written so you can explain the project confidently during a viva voce (oral exam / project defense).

---

## 1. Technologies Used

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Markup** | HTML5 | Semantic page structure (`index.html`, `services.html`, `account.html`, etc.) |
| **Styling** | CSS3 (custom properties / CSS variables) | Colors, spacing, dark/light theme, responsive layout, animations |
| **UI Framework** | Bootstrap 5 (`vendor/bootstrap.min.css`, `vendor/bootstrap.bundle.min.js`) | Grid system, modals, buttons, form components, responsive utilities |
| **Interactivity** | Vanilla JavaScript (ES5-style, IIFE modules, no build step, no framework) | Theme toggle, nav, animations, forms, auth, workspace logic |
| **Icons / Fonts** | HTML entities + Google Fonts (Cormorant Garamond, Inter) | Typography; no icon font library used |
| **Backend / Database** | Supabase (PostgreSQL + Auth + Realtime + Row Level Security) | Form submissions, visitor accounts, admin dashboard, team workspace |
| **Excel Export** | SheetJS (`js/xlsx.js`) | Export workspace reports/tasks to real `.xlsx` workbooks |
| **Ads / Promo** | Custom lightbox (`js/promo-slide.js`) | Bottom-right promo card that opens an image lightbox |
| **Analytics** | Google Tag Manager (`GTM-W78KLB37`) | Site tracking |
| **Hosting / Deployment** | Static site host (Vercel, Netlify, Cloudflare Pages, GitHub Pages, cPanel) | No server required — pure static files |
| **Server Config** | `vercel.json`, `.htaccess`, `nginx-security.conf`, `_headers`, `_redirects` | Clean URLs, security headers, redirects for different hosts |

**Key point for viva:** This is a **static frontend + Supabase backend** architecture. There is no Node/Python/PHP build step — you open `index.html` in a browser and it works (forms fall back to your mail app until Supabase is configured).

---

## 2. Which File Is For What

### Root HTML pages (public site)

| File | Role |
|------|------|
| `index.html` | Home page — hero canvas orb, services overview, platforms, process, gallery preview, CTA |
| `services.html` | All services detail page (account management, order processing, product hunting, LLC & LTD, academy, eBay, VA) |
| `ebay-account-management.html` | Dedicated eBay account management service page |
| `virtual-assistant.html` | Virtual assistant service page |
| `academy.html` | E-commerce academy / training enrollment page |
| `team.html` | Team / about page |
| `gallery.html` | Photo/video gallery with category filters and image lightbox |
| `hire.html` | "Hire us / give us work" lead form page |
| `join.html` | Join-the-team application form |
| `contact.html` | General contact form |
| `account.html` | Visitor sign-up, sign-in, enquiry history, password change/recovery |
| `purbana.html` | Private **admin dashboard** — view all enquiries, search/filter, status & notes, CSV export, email via Gmail |
| `workspace.html` | Private **team workspace** — divisions/sub-teams, tasks, reports, product data, transfers, Excel export |
| `404.html` | Not-found page (also redirects local clean URLs during localhost preview) |

### Stylesheets (`css/`)

| File | Role |
|------|------|
| `css/style.css` | **Main stylesheet** — CSS variables (theme), nav, hero, sections, responsive, dark/light mode, scroll progress, reveals, counters |
| `css/account.css` | Styles specific to `account.html` (auth forms, dashboard table, avatar, pills) |
| `css/admin.css` | Styles specific to `purbana.html` (admin login, dashboard, detail modal, status pills) |
| `css/workspace.css` | Styles specific to `workspace.html` (team cards, task/report lists, modals, product grids) |

### JavaScript (`js/`)

| File | Role | Loaded on |
|------|------|-----------|
| `js/config.js` | Supabase URL, anon key, contact email (you fill this in) | All public pages |
| `js/local-links.js` | Rewrites clean URLs (`/services`) to `.html` files on `localhost` so navigation works without a rewrite-capable server | All public pages |
| `js/main.js` | **Core site logic** — theme, hero canvas, nav, scroll progress, reveal-on-scroll, counters, gallery filter/lightbox, forms (Supabase + mailto fallback), auth session prefill | All public pages |
| `js/admin.js` | Admin dashboard auth, submissions CRUD, status/notes, CSV export, Gmail compose | `purbana.html` |
| `js/account.js` | Visitor sign-up/sign-in, profile, enquiry history, password reset/change, recovery link | `account.html` |
| `js/workspace.js` | Team workspace — teams, tasks, reports, product rows, transfer, export, role-based UI | `workspace.html` |
| `js/xlsx.js` | SheetJS library — Excel (`.xlsx`) generation for workspace exports | `workspace.html` |
| `js/promo-slide.js` | Promo slide-in card with enlarge-on-click lightbox | `index.html` |

### Vendor (third-party, do not edit)

| File | Role |
|------|------|
| `vendor/bootstrap.min.css` | Bootstrap 5 CSS |
| `vendor/bootstrap.bundle.min.js` | Bootstrap 5 JS (modals, dropdowns) |
| `vendor/supabase.js` | Supabase client library |

### Media (`media/`)

| Folder | Role |
|--------|------|
| `media/photos/` | Site photos (logos, service images, gallery) with `.jpg` + `.webp` pairs |
| `media/video/` | Brand reel MP4 + poster image |
| `media/gallery/walmart/` | Walmart marketplace proof screenshots |

### Configuration / hosting files (stay at root — do not move)

| File | Role |
|------|------|
| `vercel.json` | Vercel deployment config + clean URL rewrites |
| `.htaccess` | Apache config + clean URL rewrites |
| `nginx-security.conf` | Nginx reference config + security headers |
| `_headers` / `_redirects` | Netlify / Cloudflare Pages headers and redirects |
| `robots.txt`, `sitemap.xml` | SEO — crawler rules and sitemap |
| `site.webmanifest`, `favicon.*`, `apple-touch-icon.png` | PWA / app icons and favicons (browsers expect these at root) |
| `llms.txt` | AI crawler standard file |
| `yandex_*.html`, `0d072...txt` | Domain verification files |

### Documentation (`docs/`)

| File | Role |
|------|------|
| `docs/STRUCTURE.md` | Full project tree and why certain files must stay at root |
| `docs/SECURITY_CHECKLIST_2026.txt` | Security checklist |
| `docs/SEO_AUDIT_2026.txt` | SEO audit |
| `TECH_STACK_AND_IMPLEMENTATION.md` | **This file** |

### Email templates (`email-templates/`)

| File | Role |
|------|------|
| `welcome-customer.html`, `order-service-update.html`, `invoice-payment-reminder.html`, `general-contact.html`, `client-inquiry-response.html` | Outbound email HTML (uses absolute URLs to the live site) |

### Database (`supabase/`)

| File | Role |
|------|------|
| `supabase/schema.sql` | SQL to run in Supabase SQL Editor — creates `submissions`, `profiles`, `admins`, workspace tables, RLS policies, triggers |

---

## 3. JavaScript Implementation (Viva Point of View)

If the examiner asks *"How is JavaScript implemented in this project?"*, answer with these points:

### 3.1 No build step, no framework
- All JS is **vanilla JavaScript** written in IIFE (Immediately Invoked Function Expression) modules: `(function(){ 'use strict'; ... })();`
- No Node.js, npm, Webpack, Vite, React, Vue, or Angular. The browser runs the `.js` files directly.
- Files are loaded at the **end of `<body>`** (just before `</body>`) so the DOM is ready:
  ```html
  <script src="vendor/bootstrap.bundle.min.js"></script>
  <script src="vendor/supabase.js"></script>
  <script src="js/config.js"></script>
  <script src="js/local-links.js"></script>
  <script src="js/main.js"></script>
  ```

### 3.2 Configuration first (`js/config.js`)
- `window.EGS_CONFIG` holds Supabase URL, anon key, and contact email.
- `main.js` reads `window.EGS_CONFIG` to create the Supabase client: `window.supabase.createClient(url, key)`.
- If Supabase is not configured, forms fall back to opening the visitor's mail app (`mailto:`) — **nothing breaks**.

### 3.3 Shared auth client (`main.js` → `account.js`)
- `main.js` creates one Supabase client and stores it as `window.EGS_SB`.
- `account.js` reuses it: `var sb = window.EGS_SB || window.supabase.createClient(...)` — so only one auth client runs per page.

### 3.4 What `js/main.js` does (core site)
1. **Theme toggle** — dark/light mode saved in `localStorage` + cookie; applies `data-theme` on `<html>`.
2. **Hero canvas orb** — HTML5 Canvas 2D animation (stars, rotating Fibonacci-sphere points, connection lines, "ember sparks") with `requestAnimationFrame` and `IntersectionObserver`-free render loop.
3. **Navigation** — mobile hamburger menu, services dropdown (click + keyboard arrows + Escape), closes on link click.
4. **Scroll progress bar** + **reveal-on-scroll** (IntersectionObserver, `threshold: 0.12`) + animated counters (`data-count`).
5. **Gallery** — category filter buttons and Bootstrap modal lightbox for full-size images.
6. **Forms** — validate inputs, honeypot (`website` field traps bots), insert into Supabase `submissions` table, or fallback to `mailto:` if Supabase is not configured.
7. **Auth session prefill** — if a visitor is signed in, their name/email are prefilled into contact forms.

### 3.5 Page-specific JS
| File | Key responsibility |
|------|-------------------|
| `js/admin.js` | Admin login (`signInWithPassword`), load submissions, update status/notes, delete, CSV export (formula-injection safe), Gmail compose link |
| `js/account.js` | Sign up (`signUp`), sign in, forgot password (`resetPasswordForEmail`), change password, recovery link handler, load user's own enquiries (RLS filters by `user_id`) |
| `js/workspace.js` | Team/workspace app: divisions & sub-teams, tasks, reports, product rows with validation, transfer between teams, Excel export via SheetJS, role-based UI (admin/lead/member) |
| `js/promo-slide.js` | Delayed slide-in promo card, image lightbox, auto-hide, exclude pages list |
| `js/local-links.js` | Localhost-only: rewrites clean URLs to `.html` so navigation works on simple static servers |
| `js/xlsx.js` | SheetJS library — blob-based `.xlsx` generation (no server needed) |

### 3.6 Viva-ready one-liners
- *"The site uses vanilla JS modules loaded at the end of the body; Bootstrap handles modals and grid, Supabase handles auth/database, and SheetJS handles Excel export."*
- *"There is no build step — you can open any `.html` file directly in a browser and the JS runs natively."*

---

## 4. CSS Implementation (Viva Point of View)

If the examiner asks *"How is CSS implemented in this project?"*, answer with these points:

### 4.1 CSS first, loaded in `<head>`
- Every HTML page links stylesheets in `<head>`:
  ```html
  <link href="vendor/bootstrap.min.css" rel="stylesheet">
  <link href="css/style.css" rel="stylesheet">
  <!-- page-specific: -->
  <link href="css/account.css" rel="stylesheet">   <!-- account.html -->
  <link href="css/admin.css" rel="stylesheet">     <!-- purbana.html -->
  <link href="css/workspace.css" rel="stylesheet"> <!-- workspace.html -->
  ```
- Bootstrap is loaded **first**, then custom `style.css` overrides Bootstrap variables/components where needed.

### 4.2 Design system via CSS variables (`css/style.css`, `:root`)
- Colors defined as custom properties (`--bg`, `--blue`, `--ember`, `--ink`, `--text`, `--line`) so dark/light theme switching only changes `--html[data-theme="light"]` values.
- Fonts: `--serif` (Cormorant Garamond) for headings/logo, `--sans` (Inter) for body.

### 4.3 Dark / Light theme
- `<html data-theme="dark">` by default; JS toggles to `data-theme="light"`.
- `color-scheme` meta tag and `::selection` styling follow the active theme.
- Theme choice persists via `localStorage` and a fallback cookie.

### 4.4 Layout & responsiveness
- Bootstrap 5 grid (`container`, `row`, `col-lg-6`, `col-md-4`, etc.) for responsive columns.
- Custom CSS for: fixed letterbox bars (top/bottom), fixed nav with blur-on-scroll, hero canvas overlay, marquee, reveal animations, scroll progress bar, status pills, media cards, gallery grid.
- `scroll-behavior: smooth` on `html`; `overflow-x: hidden` on `body`.

### 4.5 Page-specific CSS
| File | What it styles |
|------|---------------|
| `css/style.css` | All public pages — theme, nav, hero, sections, footer, gallery, reveal, counters, canvas container |
| `css/account.css` | `account.html` — auth form layout, dashboard table, avatar circles, status pills, form validation states |
| `css/admin.css` | `purbana.html` — admin login card, dashboard stat cards, detail modal, table styling |
| `css/workspace.css` | `workspace.html` — team cards, task/report lists, product grids, modals, toast notifications, empty states |

### 4.6 Viva-ready one-liners
- *"CSS is implemented with CSS custom properties for theming, Bootstrap 5 for the responsive grid and components, and custom CSS in `css/style.css` plus page-specific stylesheets loaded in the `<head>` of each HTML page."*
- *"Dark and light themes are toggled by adding/removing `data-theme` on the `<html>` element, persisted in `localStorage` and a cookie."*

---

## 5. How Everything Fits Together (Summary for Viva)

```
Browser opens index.html
├─ <head>: loads Bootstrap CSS + css/style.css + Google Fonts + favicons + inline theme script
├─ <body>: renders HTML content (hero, nav, sections, footer)
└─ end of <body>: loads Bootstrap JS + Supabase JS + js/config.js + js/local-links.js + js/main.js
      └─ main.js runs: theme, canvas orb, nav, scroll progress, reveals, gallery, forms, auth prefill
```

- **Public site**: HTML + CSS + vanilla JS + Supabase (forms + visitor accounts).
- **Admin** (`purbana.html`): `js/admin.js` + `css/admin.css` — manages all enquiries.
- **Customer account** (`account.html`): `js/account.js` + `css/account.css` — sign up/in, view own enquiries.
- **Team workspace** (`workspace.html`): `js/workspace.js` + `css/workspace.css` + `js/xlsx.js` — divisions, tasks, reports, Excel export.
- **Deployment**: static files uploaded to any static host; `vercel.json` / `.htaccess` / `_redirects` provide clean URLs.

---

**Files you should NOT move** (kept at root for browser/host standards): all `.html` pages, `favicon.*`, `apple-touch-icon.png`, `site.webmanifest`, `robots.txt`, `sitemap.xml`, `llms.txt`, `vercel.json`, `.htaccess`, `nginx-security.conf`, `_headers`, `_redirects`, verification `.html`/`.txt` files.

**Everything else is already foldered**: `css/`, `js/`, `media/`, `vendor/`, `email-templates/`, `supabase/`, `docs/`.
