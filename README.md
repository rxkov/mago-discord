# mago-discord

Discord bot that runs MAGO OSINT scans via slash commands.

## Commands

- `/mago ping` — check connectivity + credits
- `/mago credits` — show credit balance
- `/mago quote target:<target> [ai] [passive_only]` — estimate cost
- `/mago scan target:<target> [ai] [passive_only]` — start scan (charges credits)
- `/mago status order_id:<id>` — scan status
- `/mago report order_id:<id>` — report summary

## Setup

1. Create a Discord application + bot at https://discord.com/developers/applications
2. Copy `.env.example` to `.env` and fill values
3. Install & register commands:
   ```bash
   npm install
   npm run register
   ```
4. Run locally:
   ```bash
   npm run dev
   ```
5. Set the Interactions Endpoint URL in the Discord app to:
   `https://<your-service>/interactions`

## MAGO API

Uses MAGO public v1 (`X-API-Key`, Detective+ plan):
- `POST /api/v1/quote`
- `POST /api/v1/scans`
- `GET /api/v1/scans/{order_id}`
- `GET /api/v1/reports/{order_id}`
- `GET /api/v1/credits`

## Deploy (Render free)

- New Web Service from this repo
- Build: `npm install && npm run build`
- Start: `npm run start`
- Env vars: see `.env.example`
- After deploy, set Discord Interactions Endpoint URL to `https://<render-url>/interactions` and run `npm run register` locally (or as a one-off) with the same env.
