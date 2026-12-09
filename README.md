# Monthly Expense Tracker

## Run on your PC (Windows)
1. Install Node.js LTS (v20+): https://nodejs.org
2. Double-click `start.bat`  (first run installs and builds automatically)
3. Open http://localhost:3000
4. First login: admin / admin123  -> open "Admin · Users", reset the admin password, then create users.

## Other devices on your WiFi
http://<your-PC-IP>:3000   (allow Node.js through Windows Firewall when asked)

## Public internet link
cloudflared tunnel --url http://localhost:3000     (or: ngrok http 3000)

## Deploy on Netlify
Netlify serves the frontend and runs the API as a Netlify Function. The API requires a hosted PostgreSQL database; the local SQLite file is not available to Netlify Functions.

1. Create a PostgreSQL database with a pooled connection URL (for example, Neon).
2. In Netlify site environment variables, set `DATABASE_URL` to that connection URL and `JWT_SECRET` to a random secret of at least 32 characters. Generate one locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`; do not commit or share it.
3. To keep the current users, admin password, and expense records, run `$env:DATABASE_URL = Read-Host "Hosted PostgreSQL URL"` in PowerShell, then run `npm run migrate:postgres` once. The migration copies the local `data/app.db` into an empty PostgreSQL database and preserves password hashes. It does not modify the local database. Do not open the deployed site before migration. Run `Remove-Item Env:DATABASE_URL` after it completes.
4. Redeploy the Netlify site. `netlify.toml` configures the API function and routes `/api/*` requests to it.

For a brand-new database instead of migrating, set `INITIAL_ADMIN_PASSWORD` in Netlify (and optionally `INITIAL_ADMIN_USERNAME`; it defaults to `admin`). The first API request creates the admin account. The password must be at least 6 characters. Do not use the initial-admin variables when expecting a different existing admin account.

## Data
All data is in `data/app.db` (SQLite). Copy this file to back up the whole system.
Each user also has "Download backup / Restore backup" in the sidebar.

## Development
`npm run dev` starts both the API on :3000 and the frontend on :5173.
