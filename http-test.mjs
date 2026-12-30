import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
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
  const owner = client('Owner'),
    buyer = client('Buyer'),
    other = client('Other')
  assert.match(await owner('/'), /window.barterServer=true/)
  const markup=await owner('/')
  for(const [,asset] of markup.matchAll(/(?:src|href)="((?:web\/)?[a-z]+\.(?:js|css))"/g)){
    assert.ok((await owner('/'+asset)).length>100,asset)
  }
  assert.match(await owner('/web/dashboard.js'), /function dashboard/)
  await buyer('/api', null, 401)
  for (const [fn, username] of [
    [owner, 'Owner'],
    [buyer, 'Buyer'],
    [other, 'Other'],
  ]) {
    await fn('/account', { action: 'register', username, password: randomUUID(), city: 'Trichy' })
  }
  const img =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  const listing = {
    action: 'list',
    name: 'Desk',
    city: 'Trichy',
    mode: 'Sell or exchange',
    price: 1200,
    cat: 'Home',
    condition: 'Good',
    delivery: 'Pickup',
    img,
  }
  const item = (await owner('/api', listing)).items[0]
  assert.ok((await buyer(item.img)).byteLength > 0)
  const bid = { action: 'offer', kind: 'bid', amount: 950, id: item.id, method: 'Pickup' }
  const deal = (await buyer('/api', bid)).offers[0]
  const rival = (await other('/api', bid)).offers[0]
  const key = deal.key
  await buyer('/messages', { key, text: 'Can we meet tomorrow?' })
  assert.equal((await owner('/messages', { key })).rows.length, 1)
  await other('/messages', { key }, 409)
  const results = await Promise.all(
    [key, rival.key].map((k) =>
      owner('/api', { key: k, revision: 1, action: 'accept' }, [200, 409]),
    ),
  )
  assert.deepEqual(results.sort(), [200, 409])
  const trades = (await owner('/api')).offers
  const winner = trades.find((x) => x.status === 'Accepted')
  assert.equal(trades.filter((x) => x.status === 'Closed').length, 1)
  const participant = winner.buyer === 'Buyer' ? buyer : other
  for (const fn of [owner, participant]) await fn('/api', { action: 'confirm', key: winner.key })
  await participant('/api', { action: 'review', key: winner.key, stars: 5, comment: 'On time' })
  assert.equal((await owner('/api')).reviews[0].stars, 5)
  await buyer('/account', { action: 'logout' })
  await buyer('/api', null, 401)
  console.log('Live HTTP trade lifecycle passed')
} finally {
  server.close()
  db.close()
}
