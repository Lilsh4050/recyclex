# Environment variables

| Name | Where | Secret | Purpose |
|---|---|---|---|
| `VITE_SUPABASE_URL` | `.env`, Vercel | No | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | `.env`, Vercel | No (public by design; RLS protects data) | Publishable key |

Everything starting `VITE_` is visible to anyone in the browser. Never put the service-role key, AI, SMS or email keys there. Future server secrets belong in Supabase Edge Function secrets. None are needed yet.
