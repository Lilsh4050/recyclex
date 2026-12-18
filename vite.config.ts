import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { handle } from './api/auth.ts'

/** Serves api/auth.ts during `npm run dev`, as Vercel does once deployed. */
const signIn = (mode: string): Plugin => ({
  name: 'sign-in-function',
  configureServer(server) {
    const env = loadEnv(mode, '.', 'VITE_')
    server.middlewares.use('/api/auth', async (req, res) => {
      const chunks: Uint8Array[] = []
      for await (const chunk of req) chunks.push(chunk)
      const request = new Request(`http://local/api/auth${req.url?.slice(1) ?? ''}`, {
        method: 'POST',
        headers: req.headers as Record<string, string>,
        body: new Blob(chunks as BlobPart[]),
      })
      const response = await handle(request, env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)
      res.statusCode = response.status
      for (const [name, value] of response.headers) res.setHeader(name, value)
      res.end(await response.text())
    })
  },
})

// assetsInlineLimit 0: nothing is inlined as a data: URL, because the strict CSP blocks data: fonts.
export default defineConfig(({ mode }) => ({ plugins: [react(), signIn(mode)], build: { assetsInlineLimit: 0 } }))
