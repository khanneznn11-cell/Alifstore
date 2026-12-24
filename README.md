# ALIF STORE

Premium digital marketplace — Express + SQLite + vanilla JS frontend.

## Local dev

1. `npm install`
2. `.env.example` ko `.env` me copy karo, required values bharo
3. `npm run dev` → http://localhost:3000

## Render deploy

1. Render → New → Web Service → connect this repo
2. Region: Singapore (or closest)
3. Build: `npm install`
4. Start: `npm start`
5. Health check: `/healthz`
6. Environment tab me ye set karo (required):
   - `ADMIN_EMAIL`
   - `ADMIN_PASSWORD`
   - `JWT_SECRET` — 96 char random hex (generate: `openssl rand -hex 48`)
   - `TRC20_ADDRESS`
7. Optional: `SMTP_*`, `GOOGLE_CLIENT_ID`, `CLOUDINARY_*`, `BINANCE_*`
8. Deploy.

## Important — Render free tier

- `/tmp` is ephemeral. DB + uploads wipe on redeploy.
- Production me Render Disk mount karo aur `DATA_DIR=/var/data` set karo.
- Backup endpoint: `GET /api/admin/backup/download` (Part 4 me aayega).

## Admin access

- Pehla login `ADMIN_EMAIL` / `ADMIN_PASSWORD` se — role `admin` seed ho jaata hai.
- Admin panel: `/admin.html`

## Health check

`GET /healthz` → `{ "ok": true, "db": "up" }`
