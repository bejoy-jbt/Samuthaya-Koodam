# Samuthaya Koodam

Responsive Tamil and English venue website with photo galleries, date reservations, and an admin booking page.

## Deploy with GitHub, Vercel, and Supabase

### 1. Create the Supabase database

1. Create a project at [supabase.com](https://supabase.com/).
2. Open **SQL Editor → New query**.
3. Paste and run [`supabase/schema.sql`](supabase/schema.sql).
4. In **Project Settings → API**, copy the project URL and the server-side **Secret key** (`sb_secret_...`). For older projects, the legacy `service_role` key also works. Never put this key in browser code or commit it to GitHub.

The database stores bookings. Its partial unique index allows only one non-cancelled booking per date; cancelling releases the date.

### 2. Push the project to GitHub

1. Create a new empty GitHub repository.
2. In this project folder, run:

   ```powershell
   git add .
   git commit -m "Prepare Samuthaya Koodam for Vercel and Supabase"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
   git push -u origin main
   ```

3. Check that `.env` and `data/bookings.json` are not included in the repository. `.gitignore` excludes them. Do not force-add either file.

This folder already has an empty local Git repository and no remote configured. Do not run `git init`. Add the GitHub URL as `origin` using the command above. If you create a different GitHub repository later, update `origin` with `git remote set-url origin ...`.

### 3. Import the repository into Vercel

1. Sign in to [vercel.com](https://vercel.com/) and choose **Add New → Project**.
2. Import the GitHub repository.
3. Leave the framework preset as **Other**. The site is static HTML/CSS/JS plus a Node serverless function; no build command is required. Keep the output directory blank/default.
4. Before or after the first deployment, open **Project → Settings → Environment Variables** and add these for **Production, Preview, and Development**:

   | Name | Value |
   | --- | --- |
   | `SUPABASE_URL` | Supabase project URL |
   | `SUPABASE_SECRET_KEY` | Supabase server-side secret key |
   | `ADMIN_USERNAME` | A private admin username |
   | `ADMIN_PASSWORD` | A long, unique admin password |
   | `SESSION_SECRET` | A random secret of at least 32 bytes |

   Generate a session secret in PowerShell with:

   ```powershell
   [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
   ```

5. Redeploy after adding or changing environment variables. Vercel can connect the Supabase integration and sync database variables automatically; this app expects the names above.

### 4. Use the deployed site

- Public site: `https://YOUR-VERCEL-DOMAIN/`
- Admin page: `https://YOUR-VERCEL-DOMAIN/admin`

Bookings are created as **reserved**, and the whole date remains blocked until an admin cancels the booking. Confirmation keeps the date blocked. The admin login uses `ADMIN_USERNAME` and `ADMIN_PASSWORD`.

## Local development

1. Copy `.env.example` to `.env` and set the admin credentials and a private session secret. Local development continues to use `data/bookings.json`; the Vercel API uses Supabase.
2. Run `npm start` and open `http://localhost:3000`.

The local JSON bookings are not uploaded automatically. If you already have real requests in `data/bookings.json`, preserve that file and migrate the records into Supabase before switching users to the hosted site.

## Deployment notes

- Files under `api/` expose the public booking, availability, gallery, and admin endpoints as individual Vercel Functions. Shared API logic lives in `lib/vercel-api-handler.js`.
- `vercel.json` includes the gallery photos in the function package and maps `/admin` to the admin page.
- The Supabase secret key is used only by the server function. Row Level Security stays enabled, with no public policies.
- Admin sessions are signed, expiring, and stateless so they work across Vercel function instances.
