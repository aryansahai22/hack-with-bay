# Aven Context Brain

Aven is a HackwithBay MVP for building a personal/company context brain from Slack, Gmail, and Google Drive.

## Demo Flow

1. Sign in at `/login`.
2. Connect Slack, Gmail, and Google Drive at `/connect`.
3. Activate demo billing at `/billing`.
4. Build the brain and ask questions at `/brain`.

## Architecture

- Butterbase: auth/database/payment adapter boundary with local demo persistence in `data/local-butterbase.json`.
- Composio: one-click OAuth connect links for Slack, Gmail, and Drive.
- RocketRide Cloud: optional `ROCKETRIDE_PIPELINE_URL` for extraction orchestration.
- Cognee: `npm run cognee:bridge` starts the local bridge that writes/recalls user-scoped memory under `brain_${user_id}`.
- Neo4j: optional graph upserts and relationship queries.

If RocketRide/Cognee/Neo4j are not configured, the app uses deterministic local fallbacks so the hackathon demo still runs.

## Setup

```bash
npm install
cp .env.example .env
npm run cognee:bridge
npm run dev
```

Use a standard Composio project API key for real OAuth. Playground keys are locked to their playground user and will not work for arbitrary Butterbase users.

For real Cognee memory, set `OPENAI_TOKEN` in `.env` before starting the bridge. The app still runs without Cognee, but `/brain` will label answers as local fallback until the bridge is healthy.

## Useful Commands

```bash
npm run typecheck
npm run build
npm run composio -- status gmail
npm run composio -- connect gmail work-gmail
npm run cognee:bridge
```
