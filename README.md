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

## Data
All data is in `data/app.db` (SQLite). Copy this file to back up the whole system.
Each user also has "Download backup / Restore backup" in the sidebar.

## Development
`npm run dev` starts both the API on :3000 and the frontend on :5173.
