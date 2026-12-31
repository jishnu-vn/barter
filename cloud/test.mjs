import { endpoint } from './adapter.mjs'
import { tradeTest } from '../trade-test.mjs'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

let bytes, etag
const memory = {
  async get() {
    return bytes ? { stream: new Response(bytes).body, blob: { etag: 'W/"' + etag + '"' } } : null
  },
  async put(key, data, options) {
    if (options.ifMatch !== etag || options.allowOverwrite !== !!bytes) {
      const error = Error()
      error.name = 'BlobPreconditionFailedError'
      throw error
    }
    bytes = data
    etag = randomUUID()
  },
}
const store = process.argv.includes('--remote') ? await import('@vercel/blob') : memory
const key = 'checks/' + randomUUID() + '.sqlite'
const serve = endpoint(store, key)
function client(username) {
  let cookie = ''
  return async (route, body, status = 200) => {
    const req = {
      headers: {
        host: 'test.invalid',
        origin: 'https://test.invalid',
        cookie,
        'x-profile': username,
        'x-barter': '1',
      },
      url: route.startsWith('/api/market?')
        ? route
        : '/api/market?route=' + encodeURIComponent(route),
      method: body ? 'POST' : 'GET',
      body: JSON.stringify(body),
    }
    const res = {
      setHeader(name, value) {
        if (name === 'Set-Cookie') {
          assert.match(value, /; Secure/)
          cookie = value.split(';')[0]
        }
      },
      end(value) {
        this.output = value
      },
    }
    await serve(req, res)
    if (Array.isArray(status)) {
      assert.ok(status.includes(res.statusCode), route + ' ' + res.statusCode)
      return res.statusCode
    }
    assert.equal(res.statusCode, status, route + ' ' + res.statusCode)
    if (status === 200) return Buffer.isBuffer(res.output) ? res.output : JSON.parse(res.output)
  }
}
try {
  await tradeTest(client)
  console.log('Shared marketplace lifecycle passed')
} finally {
  if (store !== memory) await store.del(key)
}
