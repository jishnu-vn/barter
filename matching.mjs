// A preference is a discovery hint. Other categories can still make offers.
export function reciprocal(items, user, hidden, limit = 12) {
  const buckets = new Map()
  const eligible = (x) => !x.taken && x.mode !== 'Sell only' && x.wanted && !hidden.has(x.id)
  const key = (from, to) => JSON.stringify([from, to])
  for (const x of items) {
    if (x.owner !== user || !eligible(x)) continue
    const k = key(x.cat, x.wanted)
    if (!buckets.has(k)) buckets.set(k, [])
    buckets.get(k).push(x)
  }
  const results = []
  for (const x of items) {
    if (!eligible(x) || x.owner === user) continue
    for (const mine of buckets.get(key(x.wanted, x.cat)) || []) {
      const pickup =
        mine.delivery !== 'Shipping' &&
        x.delivery !== 'Shipping' &&
        mine.city.trim().toLowerCase() === x.city.trim().toLowerCase()
      const ship = mine.delivery !== 'Pickup' && x.delivery !== 'Pickup'
      if (!pickup && !ship) continue
      results.push({ id: x.id, give: mine.id, method: pickup ? 'Pickup' : 'Shipping' })
      if (results.length >= limit) return results
      break
    }
  }
  return results
}
