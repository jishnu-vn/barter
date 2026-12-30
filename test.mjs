import assert from 'node:assert/strict'
import { moderate, resumeIssue } from './moderate.mjs'
process.env.BARTER_DB = ':memory:'
const { handler, db } = await import('./server.mjs')
const cookies = new Map()
async function call(user, p, status = 200, url = '/api') {
  let result,
    code = 200
  await handler(
    {
      headers: { host: '127.0.0.1', 'x-barter': '1', 'x-profile': user, cookie: cookies.get(user) },
      url,
      method: p ? 'POST' : 'GET',
      setEncoding() {},
      async *[Symbol.asyncIterator]() {
        yield JSON.stringify(p)
      },
    },
    {
      setHeader(k, v) {
        if (k === 'Set-Cookie') cookies.set(user, v.split(';')[0])
      },
      writeHead(n) {
        code = n
      },
      end(body) {
        result = body
      },
    },
  )
  assert.equal(code, status, result)
  if (code === 200) return Buffer.isBuffer(result) ? result : JSON.parse(result)
}
const credentials = (username) => ({ action: 'register', username, password: 'long sample pass' })
await call('Ravi', null, 401)
for (const name of ['Ravi', 'Meera', 'Alex']) await call(name, credentials(name), 200, '/account')
await call('Alex', credentials('ravi'), 409, '/account')
await call('Alex', { action: 'profile', city: 'Trichy' }, 200, '/account')
assert.equal((await call('Alex')).profile.city, 'Trichy')
const offer = { action: 'offer', id: 0, give: 3, method: 'Pickup', payer: 'Even swap', amount: 0 }
await call('Meera', offer, 409)
await call('Ravi', { ...offer, give: 1 }, 409)
await call('Ravi', { ...offer, give: 2 }, 409)
await call('Ravi', { ...offer, kind: 'bid', amount: 2600 })
const { key } = (await call('Ravi', offer)).offers[0]
const accept = { action: 'accept', key, revision: 1 }
await call('Ravi', accept, 409)
await call('Meera', { ...accept, action: 'counter', payer: 'Ravi', amount: 300 })
await call('Ravi', accept, 409)
const state = await call('Ravi', { ...accept, revision: 2 })
assert.deepEqual(
  state.items.filter((x) => x.taken).map((x) => x.id),
  [3, 0],
)
assert.equal(state.offers[1].status, 'Closed')
await call('Ravi', offer, 409)
const buy = { action: 'offer', kind: 'purchase', id: 1, amount: 4500, method: 'Shipping' }
await call('Meera', { ...buy, amount: 1 }, 409)
await call('Meera', buy)
await call('Meera', buy, 409)
await call('Ravi', {
  action: 'list',
  mode: 'Sell only',
  price: 300,
  delivery: 'Pickup',
  name: 'Test',
  condition: 'Good',
  cat: 'Home',
  city: 'Trichy',
  img: 'data:image/png;base64,AAAA',
})
assert.equal((await call('Meera')).items[0].name, 'Test')
console.log('Trading checks passed')
const chat = (user, p, status) => call(user, p, status, '/messages')
const sent = await chat('Meera', { key, text: '  Pickup at noon?  ' })
assert.equal(sent.rows[0].body, 'Pickup at noon?')
const first = sent.rows[0].id
assert.deepEqual((await chat('Ravi', { key })).rows, sent.rows)
const reply = await chat('Ravi', { key, after: first, text: 'Yes' })
assert.equal(reply.rows.length, 1)
assert.equal(reply.rows[0].sender, 'Ravi')
assert.equal((await chat('Meera', { key, after: reply.rows[0].id })).rows.length, 0)
for (const text of ['   ', 'x'.repeat(501), 123]) await chat('Ravi', { key, text }, 409)
await chat('Ravi', { key: 9999 }, 409)
await chat('Meera', { key: state.offers[1].key, text: 'Closed' }, 409)
assert.equal((await chat('Meera', { key: state.offers[1].key })).rows.length, 0)
console.log('Message checks passed')
await call('Alex', { key }, 409, '/messages')
await call('Alex', { key, text: 'hello' }, 409, '/messages')
assert.equal((await call('Alex')).offers.length, 0)
const pending = (
  await call('Ravi', { ...offer, kind: 'bid', id: 4, method: 'Shipping', amount: 500 })
).offers[0]
await call('Alex', { action: 'accept', key: pending.key, revision: 1 }, 409)
const old = cookies.get('Alex')
await call('Alex', { action: 'logout' }, 200, '/account')
cookies.set('Alex', old)
await call('Alex', null, 401)
await call(
  'Alex',
  { ...credentials('Alex'), action: 'login', password: 'incorrect password' },
  409,
  '/account',
)
await call('Alex', { ...credentials('Alex'), action: 'login' }, 200, '/account')
assert.equal((await call('Alex')).profile.city, 'Trichy')
console.log('Account and isolation checks passed')
const inbox = (who, p = {}) => call(who, p, 200, '/alerts')
assert.equal((await inbox('Alex')).count, 0)
const meera = await inbox('Meera')
assert.equal(meera.rows[0].deal, pending.key)
assert.ok(meera.rows.some((x) => x.label.includes('accepted')))
assert.ok((await inbox('Ravi')).rows.some((x) => x.label.includes('bought')))
const ravi = await inbox('Ravi')
assert.ok(ravi.rows.some((x) => x.label.includes('counteroffer')))
await chat('Ravi', { key, text: 'See you soon' })
const unread = await inbox('Meera', { through: meera.rows[0].id })
assert.equal(unread.count, 1)
assert.equal(unread.rows[0].label, 'Ravi sent a message')
assert.equal((await inbox('Ravi')).count, ravi.count)
assert.equal((await inbox('Meera', { through: unread.rows[0].id })).count, 0)
await call('Meera', { action: 'decline', key: pending.key, revision: 1 })
assert.equal((await inbox('Ravi')).rows[0].label, 'Meera declined your offer')
console.log('Notification checks passed')

const photo = 'data:image/png;base64,AAAA'
const listing = {
  action: 'list',
  name: 'Books',
  city: 'Delhi',
  cat: 'Home',
  condition: 'Good',
  delivery: 'Both',
  mode: 'Exchange only',
  img: photo,
  extras: [photo, photo],
  description: 'Two volumes',
}
const posted = (await call('Ravi', listing)).items[0]
assert.equal(posted.description, listing.description)
assert.equal(posted.photoCount, 3)
assert.equal(posted.extras, undefined)
assert.deepEqual(await call('Alex', null, 200, '/gallery/' + posted.id), listing.extras)
await call('Guest', null, 401, '/gallery/' + posted.id)
await call('Ravi', { ...listing, extras: Array(5).fill(photo) }, 409)
await call('Ravi', { ...listing, extras: ['invalid'] }, 409)
await call('Ravi', { ...listing, description: 'a'.repeat(1201) }, 409)
console.log('Gallery checks passed')
await call('Alex', { action: 'confirm', key }, 409)
const review = { action: 'review', key, stars: 5, comment: 'Good handover' }
await call('Meera', review, 409)
await call('Meera', { action: 'confirm', key })
await call('Ravi', { action: 'cancelRequest', key }, 409)
await call('Meera', { action: 'confirm', key }, 409)
await call('Ravi', review, 409)
const completed = await call('Ravi', { action: 'confirm', key })
assert.equal(completed.offers.find((x) => x.key === key).status, 'Completed')
await call('Alex', review, 409)
await call('Ravi', { ...review, stars: 6 }, 409)
await call('Ravi', review)
await call('Ravi', review, 409)
await call('Meera', review)
assert.equal((await call('Alex')).reviews.length, 2)
const edit = { action: 'edit', id: posted.id, name: 'New books', description: 'Revised' }
await call('Alex', edit, 409)
await call('Meera', { ...offer, id: posted.id, give: 2 })
const edited = await call('Ravi', edit)
assert.equal(edited.items[0].name, 'New books')
assert.equal(edited.offers[0].status, 'Closed')
await call('Alex', { action: 'unlist', id: posted.id }, 409)
assert.equal((await call('Ravi', { action: 'unlist', id: posted.id })).items[0].taken, 1)
console.log('Handover, review and listing checks passed')
const pref = (person, p, status) => call(person, p, status, '/preferences')
const favorite = { action: 'favorite', id: 4, on: true }
assert.deepEqual((await pref('Alex', favorite)).saved, [4])
assert.deepEqual((await call('Ravi')).saved, [])
assert.deepEqual((await pref('Alex', { ...favorite, on: false })).saved, [])
await pref('Alex', { ...favorite, id: 0 }, 409)
const search = {
  action: 'saveSearch',
  q: 'lamp',
  city: 'Trichy',
  cat: 0,
  sort: 'Lowest price',
  intent: 'Buy',
  min: '500',
  max: '1500',
  delivery: '',
  condition: '',
}
const savedSearch = (await pref('Alex', search)).searches[0]
assert.equal(savedSearch.min, '500')
await pref('Alex', search, 409)
await pref('Alex', { ...search, min: '1600' }, 409)
assert.deepEqual((await call('Ravi')).searches, [])
const remove = { action: 'removeSearch', id: savedSearch.id }
await pref('Ravi', remove, 409)
assert.equal((await pref('Alex', remove)).searches.length, 0)
console.log('Discovery checks passed')
const beforeAlerts = await inbox('Ravi')
const eventId = beforeAlerts.rows[0].id
await inbox('Alex', { read: eventId })
assert.equal((await inbox('Ravi')).count, beforeAlerts.count)
assert.equal((await inbox('Ravi', { read: eventId })).count, beforeAlerts.count - 1)
const report = { action: 'report', id: 4, reason: 'Spam', details: 'Duplicate' }
await call('Meera', report, 409)
await call('Ravi', { ...report, reason: 'invalid' }, 409)
await call('Ravi', { ...report, details: 'x'.repeat(501) }, 409)
const flagged = await call('Ravi', report)
assert.deepEqual(flagged.hidden, [4])
assert.equal(flagged.reports[0].status, 'Pending')
assert.equal((await call('Alex')).reports.length, 0)
assert.equal((await call('Meera')).hidden.length, 0)
await call('Ravi', report, 409)
assert.deepEqual((await call('Ravi', { action: 'restore', id: 4 })).hidden, [])
assert.deepEqual((await call('Alex', { action: 'hide', id: 4 })).hidden, [4])
assert.equal(posted.img, '/cover/' + posted.id)
console.log('Reports, visibility and alert checks passed')
const photoItem = (await call('Ravi', listing)).items[0]
assert.deepEqual(await call('Alex', null, 200, photoItem.img), Buffer.from('AAAA', 'base64'))
await call('Guest', null, 401, photoItem.img)
const reportId = db.prepare('SELECT id FROM reports WHERE item=4').get().id
moderate(db, 'dismiss', reportId)
assert.equal((await call('Ravi')).reports[0].status, 'Dismissed')
assert.throws(() => moderate(db, 'remove', reportId))
const proposal = await call('Alex', {
  action: 'offer',
  id: 4,
  kind: 'bid',
  amount: 500,
  method: 'Shipping',
})
const openKey = proposal.offers[0].key
await call('Alex', report)
const second = db.prepare("SELECT id FROM reports WHERE status='Pending'").get().id
moderate(db, 'remove', second)
const after = await call('Alex')
assert.equal(after.reports[0].status, 'Removed')
assert.equal(after.items.find((x) => x.id === 4).taken, 1)
assert.equal(after.offers.find((o) => o.key === openKey).status, 'Closed')
assert.equal((await inbox('Alex')).rows[0].deal, openKey)
console.log('Moderation and cover access checks passed')
const createItem = async (name, person) =>
  (await call(person, { ...listing, name, delivery: 'Shipping' })).items[0].id
const firstItem = await createItem('Lamp', 'Ravi')
const secondItem = await createItem('Chair', 'Meera')
const swap = (await call('Ravi', { ...offer, id: secondItem, give: firstItem, method: 'Shipping' }))
  .offers[0]
const act = (person, action, fields = {}, status = 200) =>
  call(person, { action, key: swap.key, ...fields }, status)
await act('Meera', 'counter', { revision: 1, amount: 200, payer: 'Ravi' })
const accepted = (await act('Ravi', 'accept', { revision: 2 })).offers[0]
assert.deepEqual(
  accepted.revisions.map((x) => x.amount),
  [0, 200],
)
const parcel = { carrier: 'Sample courier', tracking: 'DEMO-123' }
await act('Ravi', 'confirm', {}, 409)
await act('Alex', 'dispatch', parcel, 409)
await act('Ravi', 'receive', {}, 409)
await act('Ravi', 'dispatch', { ...parcel, tracking: ' ' }, 409)
await act('Ravi', 'dispatch', parcel)
await act('Meera', 'cancelRequest', {}, 409)
await act('Ravi', 'dispatch', parcel, 409)
await act('Ravi', 'receive', {}, 409)
const paused = (await act('Meera', 'dispute', { reason: 'Parcel missing', details: 'Delayed' }))
  .offers[0]
assert.equal(paused.status, 'Disputed')
assert.equal(paused.parcels.length, 1)
assert.equal(JSON.stringify(await call('Alex')).includes('DEMO-123'), false)
await act('Meera', 'dispatch', parcel, 409)
await act('Meera', 'receive', {}, 409)
await chat('Ravi', { key: swap.key, text: 'Checking with carrier' })
const resolution = { issue: paused.issues[0].id }
await act('Alex', 'resolve', resolution, 409)
await act('Ravi', 'resolve', resolution, 409)
await act('Meera', 'resolve', resolution)
const nextIssue = (
  await act('Ravi', 'dispute', { reason: 'Other', details: 'Tracking mismatch' })
).offers[0].issues.at(-1)
assert.throws(() => resumeIssue(db, nextIssue.id, ''))
resumeIssue(db, nextIssue.id, 'Tracking confirmed with both members')
assert.throws(() => resumeIssue(db, nextIssue.id, 'Duplicate'))
const partial = (await act('Meera', 'receive')).offers[0]
assert.equal(partial.issues.at(-1).resolution, 'Tracking confirmed with both members')
assert.equal(partial.status, 'Accepted')
await act('Meera', 'receive', {}, 409)
await act('Meera', 'dispatch', { ...parcel, tracking: 'DEMO-456' })
const delivered = (await act('Ravi', 'receive')).offers[0]
assert.equal(delivered.status, 'Completed')
assert.ok(delivered.parcels.every((p) => p.received))
await act('Meera', 'receive', {}, 409)
const direct = (await call('Meera')).offers.find((d) => d.kind === 'purchase')
await call('Meera', { action: 'dispatch', key: direct.key, ...parcel }, 409)
await call('Ravi', { action: 'dispatch', key: direct.key, ...parcel })
await call('Ravi', { action: 'receive', key: direct.key }, 409)
const purchase = await call('Meera', { action: 'receive', key: direct.key })
assert.equal(purchase.offers.find((o) => o.key === direct.key).status, 'Completed')
console.log('Shipment, dispute and revision checks passed')
const giveId = await createItem('Desk lamp', 'Ravi')
const askId = await createItem('Floor lamp', 'Meera')
const trade = (await call('Ravi', { ...offer, id: askId, give: giveId, method: 'Shipping' }))
  .offers[0]
const cancelKey = trade.key
await call('Meera', { action: 'accept', key: cancelKey, revision: 1 })
const askCancel = { action: 'cancelRequest', key: cancelKey }
const request = (await call('Ravi', askCancel)).offers[0].cancellations[0].id
const approve = { action: 'cancelAnswer', request, decision: 'approve', key: cancelKey }
await call('Ravi', approve, 409)
await call('Alex', approve, 409)
await call('Meera', { action: 'dispatch', key: cancelKey, ...parcel }, 409)
await call('Meera', { ...approve, decision: 'decline' })
const again = (await call('Ravi', askCancel)).offers[0].cancellations.at(-1).id
await call('Meera', approve, 409)
const cancelled = await call('Meera', { ...approve, request: again })
assert.equal(cancelled.offers[0].status, 'Cancelled')
assert.equal(cancelled.items.filter((i) => [giveId, askId].includes(i.id) && !i.taken).length, 2)
await call('Meera', { ...approve, request: again }, 409)
await call('Ravi', { ...offer, id: askId, give: giveId, method: 'Shipping' })
console.log('Mutual cancellation checks passed')
const mine = (
  await call('Ravi', { ...listing, name: 'Chair', wanted: 'Sports', delivery: 'Pickup' })
).items[0]
const theirs = (
  await call('Alex', {
    ...listing,
    cat: 'Sports',
    name: 'Bicycle',
    wanted: 'Home',
    delivery: 'Both',
  })
).items[0]
const pairs = async (person) => (await call(person)).mutual
assert.deepEqual(await pairs('Ravi'), [{ id: theirs.id, give: mine.id, method: 'Pickup' }])
assert.deepEqual(await pairs('Alex'), [{ id: mine.id, give: theirs.id, method: 'Pickup' }])
await call('Ravi', { action: 'hide', id: theirs.id })
assert.deepEqual(await pairs('Ravi'), [])
await call('Ravi', { action: 'restore', id: theirs.id })
await call('Alex', { ...listing, cat: 'Sports', wanted: 'Home', delivery: 'Shipping' })
await call('Alex', {
  ...listing,
  cat: 'Sports',
  wanted: 'Home',
  city: 'Mumbai',
  delivery: 'Pickup',
})
await call('Alex', { ...listing, cat: 'Sports', wanted: 'Fashion' })
assert.equal((await pairs('Ravi')).length, 1)
await call('Alex', { action: 'unlist', id: theirs.id })
assert.equal((await pairs('Ravi')).length, 0)
console.log('Reciprocal matching checks passed')
db.close()
