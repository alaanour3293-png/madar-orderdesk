# Order desk — AI intake for distributors

Live: https://madar-orderdesk.pages.dev

A customer message arrives, the agent reads it against the organisation's own customers and products, and proposes the work: the order, the items, the reply. Nothing is written until a person approves it.

## What is real

- **Real Postgres** (Supabase). Schema `orderdesk`: orgs, customers, products, messages, orders, order_items, proposals, audit. Row level security enabled; every query is scoped by `org_id`.
- **Live agent loop** on Cloudflare Workers AI (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`), up to 5 steps, read-only tools (`find_customer`, `list_products`), then a proposal.
- **Approval before writes.** `/api/approve` runs one transaction: creates the order, inserts items, decrements stock, writes audit rows for both the agent and the owner.
- **Email-in endpoint** `/api/inbound`, authenticated by a per-organisation token.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/session` | sign in with org slug + access key |
| GET | `/api/inbox` | messages and proposals |
| POST | `/api/agent` | run the agent on one message, store a proposal |
| POST | `/api/approve` | approve or reject a proposal |
| GET | `/api/records` | customers, products, orders, audit |
| POST | `/api/inbound` | email-in with the org token |

Auth: `x-org` and `x-key` headers.

## Known limitation

The Cloudflare Workers runtime in this account cannot complete a TLS handshake with the Supabase pooler, so the connection currently runs with `ssl: false` (see `functions/_lib/db.js`). That must be fixed before any real client data goes in: Cloudflare Hyperdrive, a small VPS for the API, or Supabase's REST API with a service key.

## Run it

```bash
npm install
npx wrangler pages project create madar-orderdesk
# secrets: PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD
npx wrangler pages deploy . --project-name madar-orderdesk
```

Schema and a seed organisation: `schema.sql`, `seed.py`.
