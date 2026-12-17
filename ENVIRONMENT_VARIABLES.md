# Environment variables

| Name | Where | Secret | Purpose |
|---|---|---|---|
| `VITE_SUPABASE_URL` | `.env`, Vercel | No | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | `.env`, Vercel | No (public by design; RLS protects data) | Publishable key |
| `ANTHROPIC_API_KEY` | Supabase function secret | **Yes** | AI assistant. Not set yet |
| `SITE_URL` | Supabase function secret | No | Allowed browser origin for the AI function (defaults to `http://localhost:5173`) |
| `AI_MODEL` | Supabase function secret, optional | No | Overrides the AI model |

Everything starting `VITE_` is visible to anyone in the browser. Never put the service-role key or AI, SMS or email keys there.
