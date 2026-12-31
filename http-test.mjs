import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { tradeTest } from './trade-test.mjs'
process.env.BARTER_DB = ':memory:'
const { handler, db } = await import('./server.mjs')
const server = createServer(handler)
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
function client(username) {
  let cookie = ''
  return async (url, payload, status = 200) => {
    const response = await fetch(origin + url, {
      method: payload ? 'POST' : 'GET',
      headers: { origin, cookie, 'x-profile': username, 'x-barter': '1' },
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(5000),
    })
    const token = response.headers.get('set-cookie')
    if (token) cookie = token.split(';')[0]
    if (Array.isArray(status)) {
      assert.ok(status.includes(response.status))
      return response.status
    }
    assert.equal(response.status, status, url)
    if (status !== 200) return
    if (url.startsWith('/cover/')) return response.arrayBuffer()
    if (url === '/' || url === '/demo.js' || url.startsWith('/web/')) return response.text()
    return response.json()
  }
}
try {
  await tradeTest(client,true)
  console.log('Live HTTP trade lifecycle passed')
} finally {
  server.close()
  db.close()
}
