// Runs api/auth.ts for the click-through, pointed at the local stand-in.
import { createServer } from 'node:http'
import { handle } from '../../api/auth.ts'

createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const request = new Request(`http://local${req.url}`, { method: 'POST', headers: req.headers, body: Buffer.concat(chunks) })
  const response = await handle(request, 'http://127.0.0.1:4000', 'local-anon')
  res.writeHead(response.status, Object.fromEntries(response.headers))
  res.end(await response.text())
}).listen(4001, '127.0.0.1')
