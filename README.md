# Ecom Growth Station: website

Static website (HTML/CSS/JS, no build step) with a Supabase database, optional visitor accounts and a private admin dashboard.

## Pages
`index.html` Home · `services.html` · `ebay-account-management.html` (eBay account management) · `virtual-assistant.html` (eBay virtual assistant) · `academy.html` · `team.html` · `gallery.html` (video + photos) · `hire.html` (hire us / give us work) · `join.html` · `contact.html` · `account.html` (visitor sign-up, sign-in and enquiry history) · `purbana.html` (private admin) · `workspace.html` (private team workspace)

## 1. Connect Supabase (5 minutes)
1. Create a project at https://supabase.com.
2. Open **SQL Editor**, paste all of `supabase/schema.sql`, click **Run**. This creates the `submissions` table (every form on the site saves here), the `profiles` table (visitor accounts) and the `admins` table, with Row Level Security:
   - the public can only **insert** enquiries,
   - signed-in visitors can read enquiries submitted by their own account,
   - only users listed in `admins` can read, update or delete every enquiry.
3. **Project Settings > API**: copy the **Project URL** and the **anon public** key into `js/config.js`.
   (The anon key is meant to be public. Never put the `service_role` key in this site.)
4. **Authentication > Providers > Email**: keep **"Allow new users to sign up"** ON so visitors can create their own accounts at `account.html`. Keep **"Confirm email"** ON so addresses are verified before sign-in. If signup returns *"Signups not allowed for this instance"*, this switch is OFF in the dashboard.
5. **Authentication > URL Configuration**: set the **Site URL** to `https://ecomgrowthstation.store` and add `https://ecomgrowthstation.store/account` to the **Redirect URLs** list. Also keep `https://ecomgrowthstation.store/account.html` in the list if it is already there, because older reset links redirect to the clean URL. This makes confirmation and password-reset emails return to the account page (including admin resets started from `purbana.html`).
6. **Authentication > Users > Add user**: create the admin (email + strong password, tick "Auto confirm"). Visitors can also register themselves at `account.html`; registering does **not** give admin access.
7. In the SQL Editor run (with the admin's real email):
   ```sql
   insert into public.admins (user_id, email)
   select id, email from auth.users where email = 'ADMIN_EMAIL_HERE';
   ```
8. Open `purbana.html`, sign in, and you will see every enquiry: search, filter by form type and status, open details, add private notes, mark contacted/closed, email the person, export CSV.

Visitors who create an account can sign in at `account.html`, see the enquiries they submitted while signed in, check their status and change their password. Visitors use **Forgot password?** on the sign-in form; admins use **Forgot password?** on `purbana.html`. Both send a Supabase reset link that opens the recovery form on `account.html`.

Until `js/config.js` is filled in, the forms fall back to opening the visitor's mail app (addressed to ecomgrowthstation00547@gmail.com), so nothing breaks.

## 2. Team workspace (private)
`workspace.html` is the internal team area. It uses the same Supabase Auth accounts as `account.html`; there is no second login system.

After the schema has been run once, re-run all of `supabase/schema.sql` to add the workspace tables and seed the eBay, Walmart and Etsy divisions plus the eBay **Product Hunting**, **Listing** and **Management** teams. The file is idempotent.

- **Admins** (anyone listed in `public.admins`) can create divisions and sub-teams, add members, assign tasks, review submitted reports, download Excel (`.xlsx`) files and transfer product data to another team.
- **Members** sign in with their own account and see only their teams. They open assigned tasks, fill in product-hunting fields (title, URL, source, supplier, cost, sale price, currency, quantity, category, notes) and submit a report for review.
- **Reports** are stored in Supabase. The workspace can export all filtered reports or one report to a real Excel workbook: a **Product Hunting** sheet (one row per product) and a **Reports** sheet.
- **Transfer** creates a new linked task in the target team (for example Product Hunting → eBay Listing) with the product data attached. The receiving member sees the products when submitting their listing report.
- **Noindex**: `/workspace` is disallowed in `robots.txt` and receives `noindex, nofollow` + `no-store` headers. It is not in the sitemap.

Add members either in **Workspace → Members → Add Member** (admin) or in the SQL Editor:
```sql
insert into public.team_members (team_id, user_id, role)
select t.id, u.id, 'member'
from public.teams t, auth.users u
where t.slug = 'ebay-product-hunting'
  and u.email = 'MEMBER_EMAIL_HERE'
on conflict (team_id, user_id) do nothing;
```
The person must already have an account. If public sign-ups are disabled, create their account in **Authentication → Users → Add user** first and share the temporary password.

Workspace access is surfaced from the signed-in account page and from the admin header. Admin access is still controlled by `public.admins`; team membership alone does not grant admin rights.

## 3. Photos and videos
- Photos: `media/photos/` (six illustrative images are included; overwrite them with real photos using the same file names, or edit `gallery.html` / `build` list).
- Video: `media/video/brand-reel.mp4` + `brand-reel-poster.jpg`. Replace with your own video (MP4, H.264 is the safest), or add more `<video>` blocks.

## 4. Hosting
Upload the whole folder to any static host (Netlify, Vercel, Cloudflare Pages, GitHub Pages, cPanel). Then in Supabase **Authentication > URL Configuration**, set the Site URL to `https://ecomgrowthstation.store`.

### Local preview
The live site uses clean URLs such as `/virtual-assistant`. While previewing on `localhost` or a private network address, `js/local-links.js` automatically points internal links at the matching `.html` file, so navigation works with simple static servers that do not support clean URLs. The deployed site is not affected.

Opening a clean URL directly still depends on the local server. Use `virtual-assistant.html` directly, or use a server that maps extensionless URLs to `.html` files. If the server uses `404.html` for unknown paths, that page redirects local clean URLs to the matching file automatically.

## Contact details used on the site
Email ecomgrowthstation00547@gmail.com · Phone +92 345 7077263 · Pakistan
