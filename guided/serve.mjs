// Run with node guided/serve.mjs [port]. No backend, proxy, or directory listing.
import { createServer } from 'node:http'
import { readFile, realpath } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const host = '127.0.0.1'
const port = Number(process.argv[2] ?? process.env.PORT ?? 43227)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('端口号应为 1 至 65535 之间的整数。')

const root = fileURLToPath(new URL('../', import.meta.url))
const files = new Set([
  '/index.html',
  '/guided/dock.html', '/guided/dock.css', '/guided/dock.mjs', '/guided/spotlight.mjs',
  '/guided/trial-steps.mjs', '/guided/monitor-steps.mjs', '/guided/more-steps.mjs', '/guided/commands.mjs',
  '/guided/bridge.mjs', '/guided/icons.mjs', '/guided/monitor.mjs',
])
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
}
const policy = [
  "default-src 'none'", "base-uri 'none'", "form-action 'none'", "connect-src 'none'",
  "frame-ancestors 'self'", "frame-src 'self'", "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:",
  "media-src 'self' data: blob:", "worker-src 'none'",
].join('; ')

createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('Content-Security-Policy', policy)
  if (req.headers.host !== host + ':' + port && !(port === 80 && req.headers.host === host)) {
    return res.writeHead(403).end()
  }
  if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
  let path
  try {
    path = decodeURIComponent(req.url.split('?')[0])
  } catch {
    return res.writeHead(400).end()
  }
  if (path === '/' || path === '/guided' || path === '/guided/') return res.writeHead(302, { Location: '/guided/dock.html' }).end()
  if (!files.has(path)) return res.writeHead(404).end()
  try {
    const file = join(root, path)
    if (await realpath(file) !== file) return res.writeHead(404).end()
    const data = await readFile(file)
    // Keep links in the embedded original from launching third-party windows.
    if (path === '/index.html') {
      res.setHeader('Content-Security-Policy', policy + '; sandbox allow-same-origin allow-scripts allow-forms')
    }
    res.writeHead(200, { 'Content-Type': types[extname(path)], 'Content-Length': data.length })
    res.end(req.method === 'HEAD' ? undefined : data)
  } catch {
    res.writeHead(404).end()
  }
}).listen(port, host, () => console.log('http://' + host + ':' + port + '/guided/dock.html'))
