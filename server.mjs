// Model test range: static page + thin proxy to the FreeLLM gateway.
// Binds 0.0.0.0 so a phone on the same Wi-Fi can reach it too.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

const GATEWAY = 'http://127.0.0.1:31415'
const KEY = 'freellmapi-696329aa26eb19843351d856d2ff9f6e90fa986987c0fd3f'
const PORT = Number(process.env.PORT || 3400)
const here = path.dirname(fileURLToPath(import.meta.url))

async function proxy(target, init) {
  const response = await fetch(target, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}`, ...init.headers },
  })
  return new Response(response.body, {
    status: response.status,
    headers: { 'Content-Type': response.headers.get('content-type') || 'application/json' },
  })
}

const server = createServer(async (request, response) => {
  const route = request.url.split('?')[0]
  try {
    if (route === '/proxy/models' && request.method === 'GET') {
      const upstream = await proxy(`${GATEWAY}/v1/models`, { method: 'GET' })
      response.writeHead(upstream.status, { 'Content-Type': 'application/json' })
      response.end(await upstream.text())
      return
    }
    if (route === '/proxy/chat' && request.method === 'POST') {
      const body = await new Promise((resolve, reject) => {
        let data = ''
        request.on('data', chunk => data += chunk)
        request.on('end', () => resolve(data))
        request.on('error', reject)
      })
      const upstream = await proxy(`${GATEWAY}/v1/chat/completions`, {
        method: 'POST',
        body,
        headers: { 'X-Proxy-Through': 'model-test' },
      })
      response.writeHead(upstream.status, { 'Content-Type': 'application/json' })
      response.end(await upstream.text())
      return
    }
    if (request.method === 'GET' || request.method === 'HEAD') {
      const file = route === '/' ? 'index.html' : route.slice(1)
      try {
        const contents = await readFile(path.join(here, file))
        response.writeHead(200, {
          'Content-Type': file.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/html; charset=utf-8',
        })
        response.end(request.method === 'HEAD' ? undefined : contents)
      } catch {
        response.writeHead(404, { 'Content-Type': 'text/plain' })
        response.end('Not found')
      }
      return
    }
    response.writeHead(405, { 'Content-Type': 'text/plain' })
    response.end('Method not allowed')
  } catch (error) {
    response.writeHead(502, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ error: String(error.message || error) }))
  }
})

server.listen(PORT, '0.0.0.0', () => {
  const nets = os.networkInterfaces()
  const lan = Object.values(nets).flat().find(n => n.family === 'IPv4' && !n.internal)?.address
  console.log(`Model test range:  http://localhost:${PORT}`)
  if (lan) console.log(`On your phone:     http://${lan}:${PORT}`)
})
