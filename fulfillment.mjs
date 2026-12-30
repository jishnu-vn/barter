export function fulfillment(db, notify, check) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS cancellations(
  id INTEGER PRIMARY KEY,deal INTEGER REFERENCES deals(key),requestedBy TEXT,
  requested INTEGER,decision TEXT,decided INTEGER);
 CREATE UNIQUE INDEX IF NOT EXISTS active_cancellation ON cancellations(deal) WHERE decision IS NULL;
 CREATE TABLE IF NOT EXISTS parcels(
  deal INTEGER REFERENCES deals(key), sender TEXT, recipient TEXT,
  carrier TEXT, tracking TEXT, shipped INTEGER, received INTEGER,
  PRIMARY KEY(deal,sender));
 CREATE TABLE IF NOT EXISTS issues(
  id INTEGER PRIMARY KEY,deal INTEGER REFERENCES deals(key),openedBy TEXT,
  reason TEXT,details TEXT,opened INTEGER,closed INTEGER,resolution TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS open_issue ON issues(deal) WHERE closed IS NULL;
 CREATE TABLE IF NOT EXISTS revisions(
  deal INTEGER REFERENCES deals(key),revision INTEGER,author TEXT,payer TEXT,amount INTEGER,
  created INTEGER,PRIMARY KEY(deal,revision));
 INSERT OR IGNORE INTO revisions SELECT key,revision,author,payer,amount,NULL FROM deals;
 CREATE TRIGGER IF NOT EXISTS first_terms AFTER INSERT ON deals BEGIN
  INSERT INTO revisions VALUES(NEW.key,NEW.revision,NEW.author,NEW.payer,NEW.amount,unixepoch()*1000);
 END;
 CREATE TRIGGER IF NOT EXISTS revised_terms AFTER UPDATE OF revision ON deals BEGIN
  INSERT INTO revisions VALUES(NEW.key,NEW.revision,NEW.author,NEW.payer,NEW.amount,unixepoch()*1000);
 END;`)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  const all = (sql, ...args) => db.prepare(sql).all(...args)
  function details(deals) {
    const index = new Map(deals.map((d) => [d.key, d]))
    for (const table of ['parcels', 'issues', 'revisions', 'cancellations']) {
      for (const d of deals) d[table] = []
      if (!deals.length) continue
      const ids = JSON.stringify([...index.keys()])
      for (const row of all(
        'SELECT * FROM ' + table + ' WHERE deal IN (SELECT value FROM json_each(?)) ORDER BY rowid',
        ids,
      )) {
        index.get(row.deal)[table].push(row)
      }
    }
    return deals
  }
  function handle(user, p) {
    const d = all('SELECT * FROM deals WHERE key=?', p.key)[0]
    check(d && [d.buyer, d.seller].includes(user), 'Trade unavailable')
    const other = d.buyer === user ? d.seller : d.buyer
    const key = d.key
    if (p.action === 'cancelRequest') {
      check(d.status === 'Accepted', 'Only active trades can be cancelled')
      check(
        !all(
          'SELECT 1 FROM parcels WHERE deal=? UNION ALL SELECT 1 FROM confirmations WHERE deal=?',
          key,
          key,
        ).length,
        'Handover already started',
      )
      run(
        'INSERT INTO cancellations(deal,requestedBy,requested) VALUES(?,?,?)',
        key,
        user,
        Date.now(),
      )
      run("UPDATE deals SET status='Cancelling' WHERE key=?", key)
      notify(other, key, user + ' requested cancellation')
      return
    }
    if (p.action === 'cancelAnswer') {
      const request = all('SELECT * FROM cancellations WHERE deal=? AND decision IS NULL', key)[0]
      check(
        d.status === 'Cancelling' && request?.id === p.request,
        'Cancellation is no longer pending',
      )
      const owner = request.requestedBy === user
      check(
        owner ? p.decision === 'withdraw' : ['approve', 'decline'].includes(p.decision),
        'Invalid cancellation decision',
      )
      const approved = p.decision === 'approve'
      run(
        'UPDATE cancellations SET decision=?,decided=? WHERE id=?',
        p.decision,
        Date.now(),
        request.id,
      )
      run('UPDATE deals SET status=? WHERE key=?', approved ? 'Cancelled' : 'Accepted', key)
      if (approved) run('UPDATE items SET taken=0 WHERE id=? OR id=?', d.id, d.give)
      notify(
        other,
        key,
        approved
          ? 'Trade cancelled. Listings available again'
          : 'Cancellation ' + (owner ? 'withdrawn' : 'declined') + '. Handover resumed',
      )
      return
    }
    if (p.action === 'resolve') {
      const issue = all('SELECT * FROM issues WHERE deal=? AND closed IS NULL', key)[0]
      check(
        d.status === 'Disputed' && issue?.openedBy === user && p.issue === issue.id,
        'Only the person who raised this issue can close it here',
      )
      run(
        'UPDATE issues SET closed=?,resolution=? WHERE id=?',
        Date.now(),
        'Resolved by ' + user,
        issue.id,
      )
      run("UPDATE deals SET status='Accepted' WHERE key=?", key)
      notify(other, key, 'Issue resolved. Handover resumed')
      return
    }
    check(d.status === 'Accepted', 'Trade must be active')
    if (p.action === 'dispute') {
      check(
        [
          'Parcel missing',
          'Damaged item',
          'Item differs from listing',
          'Missed pickup',
          'Other',
        ].includes(p.reason),
      )
      check(typeof p.details === 'string' && p.details.trim().length > 0 && p.details.length <= 500)
      run(
        'INSERT INTO issues(deal,openedBy,reason,details,opened) VALUES(?,?,?,?,?)',
        key,
        user,
        p.reason,
        p.details.trim(),
        Date.now(),
      )
      run("UPDATE deals SET status='Disputed' WHERE key=?", key)
      notify(other, key, user + ' paused the trade to report an issue')
      return
    }
    check(d.method === 'Shipping', 'Pickup trades do not have parcels')
    if (p.action === 'dispatch') {
      check(user === d.seller || d.kind === 'swap', 'No outgoing parcel')
      check(
        typeof p.carrier === 'string' && p.carrier.trim() && p.carrier.length <= 60,
        'Enter a carrier',
      )
      check(
        typeof p.tracking === 'string' && /^[A-Za-z0-9-]{3,60}$/.test(p.tracking),
        'Use a valid tracking reference',
      )
      check(
        run(
          'INSERT OR IGNORE INTO parcels VALUES(?,?,?,?,?,?,NULL)',
          key,
          user,
          other,
          p.carrier.trim(),
          p.tracking,
          Date.now(),
        ).changes,
        'Already dispatched',
      )
      notify(other, key, user + ' recorded a shipment')
      return
    }
    check(
      run(
        'UPDATE parcels SET received=? WHERE deal=? AND recipient=? AND received IS NULL',
        Date.now(),
        key,
        user,
      ).changes,
      'No parcel awaiting receipt',
    )
    const done =
      all('SELECT sender FROM parcels WHERE deal=? AND received IS NOT NULL', key).length ===
      (d.kind === 'swap' ? 2 : 1)
    if (done) run("UPDATE deals SET status='Completed' WHERE key=?", key)
    notify(other, key, done ? 'Delivery complete. Leave a review' : user + ' confirmed receipt')
  }
  return { handle, details }
}
