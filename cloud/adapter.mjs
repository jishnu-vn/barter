import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFile, writeFile, unlink } from 'node:fs/promises'
import { createMarket } from '../market.mjs'

export function endpoint({ get, put }, key) {
  return async function serve(req, res) {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    const fail = (code, message) => {
      res.statusCode = code
      res.end(message)
    }
    const route = new URL(req.url, 'https://localhost').searchParams.get('route')
    if (!/^\/(api|account|preferences|alerts|messages|(cover|gallery)\/\d+)$/.test(route))
      return fail(404, 'Unknown route')
    if (req.method === 'POST') {
      if (req.headers['x-barter'] !== '1' || req.headers.origin !== 'https://' + req.headers.host)
        return fail(403, 'Invalid origin')
    } else if (req.method !== 'GET') return fail(405, 'Unsupported method')
    if (route !== '/account' && !req.headers.cookie?.includes('barter='))
      return fail(401, 'Sign in')
    const path = join(tmpdir(), randomUUID() + '.sqlite')
    let db
    try {
      const body = req.body
      const raw = Buffer.isBuffer(body)
        ? body.toString()
        : typeof body === 'string'
          ? body
          : JSON.stringify(body ?? {})
      if (Buffer.byteLength(raw) > 3000000)
        return fail(413, 'Use at most 2 MB of photos per listing.')
      const current = await get(key, { access: 'private', useCache: false })

      if (current) {
        if (!current.stream || !current.blob.etag) throw Error('Incomplete snapshot')
        const bytes = Buffer.from(await new Response(current.stream).arrayBuffer())
        if (!bytes.length) throw Error('Empty snapshot')
        await writeFile(path, bytes, { flag: 'wx', mode: 0o600 })
      }
      const market = createMarket(path, true)
      db = market.db
      const changes = () => db.prepare('SELECT total_changes() AS n').get().n
      const before = changes()
      // Hold the response, including session cookies, until the write succeeds.
      let status = 200,
        output
      const headers = {}
      await market.handler(
        {
          method: req.method,
          headers: req.headers,
          url: route,
          setEncoding() {},
          async *[Symbol.asyncIterator]() {
            yield raw
          },
        },
        {
          setHeader(name, value) {
            headers[name] = name === 'Set-Cookie' ? value + '; Secure' : value
          },
          writeHead(code) {
            status = code
          },
          end(value) {
            output = value
          },
        },
      )
      const dirty = changes() !== before
      db.close()
      db = null
      if (dirty && status < 400) {
        const bytes = await readFile(path)
        if (bytes.length > 16 * 1024 * 1024 && route === '/api' && JSON.parse(raw).img)
          return fail(507, 'Beta photo storage full. Try again later.')
        // Private GETs may wrap the storage version in a weak HTTP ETag.
        await put(key, bytes, {
          access: 'private',
          addRandomSuffix: false,
          contentType: 'application/octet-stream',
          ...(current
            ? {
                allowOverwrite: true,
                ifMatch: current.blob.etag.replace(/^W\//, '').replaceAll('"', ''),
              }
            : { allowOverwrite: false }),
        })
      }
      for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
      res.statusCode = status
      res.end(output)
    } catch (e) {
      if (/Precondition|AlreadyExists/.test(e.name + ' ' + e.constructor.name))
        return fail(409, 'Another update was saved first. Refresh and retry.')
      return fail(503, 'Shared storage unavailable. Please retry.')
    } finally {
      db?.close()
      await unlink(path).catch(() => {})
    }
  }
}
