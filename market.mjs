import { reciprocal } from './matching.mjs'
import { fulfillment } from './fulfillment.mjs'
import { accounts } from './accounts.mjs'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'

export function createMarket(filename, hosted = false) {
  const db = new DatabaseSync(filename)
  db.exec(`CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY, owner TEXT, body TEXT, taken INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS deals(key INTEGER PRIMARY KEY, buyer TEXT, seller TEXT, id INTEGER, give INTEGER,
 kind TEXT, amount INTEGER, payer TEXT, method TEXT, author TEXT, revision INTEGER DEFAULT 1, status TEXT DEFAULT 'Pending');`)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  const list = (sql, ...args) => db.prepare(sql).all(...args)
  const modes = ['Exchange only', 'Sell only', 'Sell or exchange']
  const auth = accounts(db)
  if (filename === ':memory:')
    for (let i = 0; i < 8; i++) {
      const item = {
        mode: [modes[2], modes[1], modes[0]][i % 3],
        price: [3200, 4500, 0, 6200, 900, 0, 1100, 1800][i],
        delivery: ['Both', 'Shipping', 'Pickup'][i % 3],
      }
      run(
        'INSERT OR IGNORE INTO items(id,owner,body) VALUES(?,?,?)',
        i,
        i % 2 ? 'Ravi' : 'Meera',
        JSON.stringify(item),
      )
    }
  function check(ok, message = 'Invalid details') {
    if (!ok) throw new Error(message)
  }
  function item(id) {
    const row = db.prepare('SELECT * FROM items WHERE id=?').get(id)
    check(row && !row.taken, 'Item unavailable')
    return { ...JSON.parse(row.body), owner: row.owner }
  }
  function price(n) {
    check(Number.isInteger(n) && n > 0 && n <= 1000000, 'Enter a valid price')
  }
  db.exec(`CREATE TABLE IF NOT EXISTS alerts(
 id INTEGER PRIMARY KEY, recipient TEXT NOT NULL, deal INTEGER NOT NULL,
 label TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER DEFAULT 0);
 CREATE INDEX IF NOT EXISTS unread_alerts ON alerts(recipient,seen,id);`)
  function notify(recipient, key, label) {
    run(
      'INSERT INTO alerts(recipient,deal,label,created) VALUES(?,?,?,?)',
      recipient,
      key,
      label,
      Date.now(),
    )
  }
  function inbox(user, body, res) {
    const { through, read } = JSON.parse(body)
    if (read !== undefined) {
      check(Number.isSafeInteger(read) && read > 0)
      run('UPDATE alerts SET seen=1 WHERE recipient=? AND id=?', user, read)
    }
    if (through !== undefined) {
      check(Number.isSafeInteger(through) && through > 0)
      run('UPDATE alerts SET seen=1 WHERE recipient=? AND seen=0 AND id<=?', user, through)
    }
    const rows = list(
      'SELECT id,deal,label,created FROM alerts WHERE recipient=? AND seen=0 ORDER BY id DESC LIMIT 25',
      user,
    )
    const count = db
      .prepare('SELECT count(*) AS n FROM alerts WHERE recipient=? AND seen=0')
      .get(user).n
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ rows, count }))
  }
  function finish(key, id, give) {
    run("UPDATE deals SET status='Accepted' WHERE key=?", key)
    for (const n of [id, give])
      if (n !== null) {
        item(n)
        run('UPDATE items SET taken=1 WHERE id=?', n)
        run("UPDATE deals SET status='Closed' WHERE status='Pending' AND (id=? OR give=?)", n, n)
      }
  }
  db.exec(
    'CREATE TABLE IF NOT EXISTS gallery(item INTEGER PRIMARY KEY REFERENCES items(id), extras TEXT NOT NULL)',
  )
  db.exec(`CREATE TABLE IF NOT EXISTS confirmations(deal INTEGER, person TEXT, PRIMARY KEY(deal,person));
CREATE TABLE IF NOT EXISTS reviews(deal INTEGER, author TEXT, subject TEXT, stars INTEGER, comment TEXT, PRIMARY KEY(deal,author));`)
  db.exec(`CREATE TABLE IF NOT EXISTS favorites(person TEXT,item INTEGER REFERENCES items(id),PRIMARY KEY(person,item));
CREATE TABLE IF NOT EXISTS searches(id INTEGER PRIMARY KEY AUTOINCREMENT,person TEXT,criteria TEXT,UNIQUE(person,criteria));`)
  function preferences(user) {
    return {
      saved: list('SELECT item FROM favorites WHERE person=?', user).map((x) => x.item),
      searches: list('SELECT id,criteria FROM searches WHERE person=? ORDER BY id DESC', user).map(
        (x) => ({ id: x.id, ...JSON.parse(x.criteria) }),
      ),
    }
  }
  function updatePreferences(user, p) {
    if (p.action === 'favorite') {
      check(Number.isSafeInteger(p.id) && typeof p.on === 'boolean')
      if (p.on) {
        item(p.id)
        run('INSERT OR IGNORE INTO favorites VALUES(?,?)', user, p.id)
      } else run('DELETE FROM favorites WHERE person=? AND item=?', user, p.id)
    } else if (p.action === 'removeSearch') {
      check(
        run('DELETE FROM searches WHERE person=? AND id=?', user, p.id).changes,
        'Search unavailable',
      )
    } else if (p.action === 'saveSearch') {
      const { q, cat, city, min, max, condition, delivery, intent, sort } = p
      check(
        typeof q === 'string' && q.length <= 120 && typeof city === 'string' && city.length <= 40,
      )
      check(
        Number.isInteger(cat) && cat >= 0 && cat <= 5 && ['', 'Buy', 'Exchange'].includes(intent),
      )
      check(
        ['', 'Good', 'Like new', 'Fair'].includes(condition) &&
          ['', 'Shipping', 'Pickup'].includes(delivery),
      )
      check(['Newest', 'Lowest price', 'Highest price'].includes(sort))
      for (const v of [min, max])
        check(typeof v === 'string' && (v === '' || (/^\d{1,7}$/.test(v) && Number(v) <= 1000000)))
      check(!min || !max || Number(min) <= Number(max))
      check(
        list('SELECT id FROM searches WHERE person=?', user).length < 30,
        'Remove a saved search first',
      )
      const criteria = JSON.stringify({ q, cat, city, min, max, condition, delivery, intent, sort })
      check(
        run('INSERT OR IGNORE INTO searches(person,criteria) VALUES(?,?)', user, criteria).changes,
        'Search already saved',
      )
    } else check(false)
  }
  db.exec(`CREATE TABLE IF NOT EXISTS reports(
 id INTEGER PRIMARY KEY, reporter TEXT NOT NULL, item INTEGER REFERENCES items(id),
 reason TEXT NOT NULL, details TEXT NOT NULL, created INTEGER NOT NULL,
 status TEXT DEFAULT 'Pending', UNIQUE(reporter,item));
 CREATE TABLE IF NOT EXISTS hidden(person TEXT,item INTEGER REFERENCES items(id),PRIMARY KEY(person,item));`)
  const shipping = fulfillment(db, notify, check)
  function preferred(mode, value = '') {
    check(['', 'Home', 'Electronics', 'Cameras', 'Sports', 'Fashion'].includes(value))
    return mode === 'Sell only' ? '' : value
  }
  function change(user, p) {
    if (
      ['dispatch', 'receive', 'dispute', 'resolve', 'cancelRequest', 'cancelAnswer'].includes(
        p.action,
      )
    )
      return shipping.handle(user, p)
    if (['report', 'hide', 'restore'].includes(p.action)) {
      check(Number.isSafeInteger(p.id))
      if (p.action === 'restore') {
        run('DELETE FROM hidden WHERE person=? AND item=?', user, p.id)
        return
      }
      const x = item(p.id)
      check(x.owner !== user, 'You cannot hide or report your own item')
      if (p.action === 'report') {
        check(
          ['Misleading listing', 'Spam', 'Prohibited item', 'Suspected scam', 'Other'].includes(
            p.reason,
          ),
        )
        check(typeof p.details === 'string' && p.details.length <= 500)
        check(
          run(
            'INSERT OR IGNORE INTO reports(reporter,item,reason,details,created) VALUES(?,?,?,?,?)',
            user,
            p.id,
            p.reason,
            p.details.trim(),
            Date.now(),
          ).changes,
          'Already reported',
        )
      }
      run('INSERT OR IGNORE INTO hidden VALUES(?,?)', user, p.id)
      return
    }
    if (['edit', 'unlist'].includes(p.action)) {
      const x = item(p.id)
      check(x.owner === user, 'Only the owner can change a listing')
      if (p.action === 'unlist') {
        run('UPDATE items SET taken=1 WHERE id=?', p.id)
      } else {
        check(typeof p.name === 'string' && p.name.trim() && p.name.length <= 65)
        check(typeof p.description === 'string' && p.description.length <= 1200)
        if (x.mode !== modes[0]) {
          price(p.price)
          x.price = p.price
        }
        delete x.owner
        run(
          'UPDATE items SET body=? WHERE id=?',
          JSON.stringify({
            ...x,
            wanted: preferred(x.mode, p.wanted ?? x.wanted),
            name: p.name.trim(),
            description: p.description.trim(),
          }),
          p.id,
        )
      }
      for (const d of list(
        "SELECT * FROM deals WHERE status='Pending' AND (id=? OR give=?)",
        p.id,
        p.id,
      )) {
        run("UPDATE deals SET status='Closed' WHERE key=?", d.key)
        notify(d.buyer === user ? d.seller : d.buyer, d.key, 'Listing changed. Offer closed')
      }
      return
    }
    if (['confirm', 'review'].includes(p.action)) {
      const d = db.prepare('SELECT * FROM deals WHERE key=?').get(p.key)
      check(d && [d.buyer, d.seller].includes(user), 'Trade unavailable')
      const other = d.buyer === user ? d.seller : d.buyer
      if (p.action === 'confirm') {
        check(
          d.status === 'Accepted' && d.method === 'Pickup',
          'Confirm a shipped item using parcel receipt',
        )
        check(
          run('INSERT OR IGNORE INTO confirmations VALUES(?,?)', p.key, user).changes,
          'Already confirmed',
        )
        const done = list('SELECT person FROM confirmations WHERE deal=?', p.key).length === 2
        if (done) run("UPDATE deals SET status='Completed' WHERE key=?", p.key)
        notify(
          other,
          p.key,
          done ? 'Trade completed. Leave a review' : user + ' confirmed handover',
        )
        return
      }
      check(d.status === 'Completed', 'Both people must confirm handover')
      check(
        Number.isInteger(p.stars) &&
          p.stars >= 1 &&
          p.stars <= 5 &&
          typeof p.comment === 'string' &&
          p.comment.length <= 500,
      )
      check(
        run(
          'INSERT OR IGNORE INTO reviews VALUES(?,?,?,?,?)',
          p.key,
          user,
          other,
          p.stars,
          p.comment.trim(),
        ).changes,
        'Already reviewed',
      )
      notify(other, p.key, user + ' left a review')
      return
    }
    if (p.action === 'list') {
      const { name, city, delivery, condition, mode, cat, img } = p
      check(
        typeof name === 'string' &&
          name.trim() &&
          name.length <= 65 &&
          typeof city === 'string' &&
          city.trim() &&
          city.length <= 40,
      )
      check(
        modes.includes(mode) &&
          ['Both', 'Pickup', 'Shipping'].includes(delivery) &&
          ['Good', 'Like new', 'Fair'].includes(condition),
      )
      const { description = '', extras = [] } = p
      check(
        typeof description === 'string' && description.length <= 1200,
        'Description is too long',
      )
      check(['Home', 'Electronics', 'Cameras', 'Sports', 'Fashion'].includes(cat))
      check(Array.isArray(extras) && extras.length <= 4, 'Choose up to five photos')
      for (const photo of [img, ...extras]) {
        check(
          typeof photo === 'string' &&
            photo.length <= 1333370 &&
            /^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+={0,2}$/.test(photo),
          'Invalid photo',
        )
        check(Buffer.from(photo.split(',')[1], 'base64').length <= 1000000, 'Photo exceeds 1 MB')
      }
      const amount = mode === modes[0] ? 0 : Number(p.price)
      if (mode !== modes[0]) price(amount)
      const result = run(
        'INSERT INTO items(owner,body) VALUES(?,?)',
        user,
        JSON.stringify({
          name,
          city,
          delivery,
          condition,
          mode,
          cat,
          img,
          wanted: preferred(mode, p.wanted),
          description: description.trim(),
          photoCount: 1 + extras.length,
          price: amount,
        }),
      )
      if (extras.length)
        run('INSERT INTO gallery VALUES(?,?)', result.lastInsertRowid, JSON.stringify(extras))
      return
    }
    if (p.action === 'offer') {
      const { id, amount, method } = p,
        kind = p.kind ?? 'swap',
        target = item(id)
      check(target.owner !== user && ['swap', 'bid', 'purchase'].includes(kind))
      check(['Pickup', 'Shipping'].includes(method))
      const supports = (x) => x.delivery === 'Both' || x.delivery === method
      check(supports(target))
      let give = null,
        payer = user
      if (kind === 'swap') {
        give = p.give
        const source = item(give)
        check(
          source.owner === user &&
            supports(source) &&
            source.mode !== modes[1] &&
            target.mode !== modes[1],
        )
        if (amount !== 0) price(amount)
        check(amount === 0 ? p.payer === 'Even swap' : ['You pay', 'You receive'].includes(p.payer))
        payer = amount === 0 ? '' : p.payer === 'You pay' ? user : target.owner
      } else {
        price(amount)
        check(
          target.mode !== modes[0] &&
            (kind === 'purchase' ? amount === target.price : amount <= target.price),
        )
      }
      const key = run(
        'INSERT INTO deals(buyer,seller,id,give,kind,amount,payer,method,author) VALUES(?,?,?,?,?,?,?,?,?)',
        user,
        target.owner,
        id,
        give,
        kind,
        amount,
        payer,
        method,
        user,
      ).lastInsertRowid
      notify(
        target.owner,
        key,
        user +
          (kind === 'purchase'
            ? ' bought your item'
            : kind === 'bid'
              ? ' suggested a price'
              : ' offered an exchange'),
      )
      if (kind === 'purchase') finish(key, id, null)
      return
    }
    const d = db.prepare('SELECT * FROM deals WHERE key=?').get(p.key)
    check(
      d && d.status === 'Pending' && p.revision === d.revision,
      'Offer changed. Review the latest terms.',
    )
    check(
      [d.seller, d.buyer].includes(user) && (d.author === user) === (p.action === 'withdraw'),
      'Wait for the other person',
    )
    const other = user === d.buyer ? d.seller : d.buyer
    const labels = {
      accept: ' accepted your offer',
      counter: ' sent a counteroffer',
      decline: ' declined your offer',
      withdraw: ' withdrew an offer',
    }
    if (Object.hasOwn(labels, p.action)) notify(other, d.key, user + labels[p.action])
    if (p.action === 'accept') return finish(d.key, d.id, d.give)
    if (p.action === 'counter') {
      price(p.amount)
      check(
        d.kind === 'swap'
          ? [d.seller, d.buyer].includes(p.payer)
          : p.payer === d.buyer && p.amount <= item(d.id).price,
      )
      return run(
        'UPDATE deals SET author=?,amount=?,payer=?,revision=revision+1 WHERE key=?',
        user,
        p.amount,
        p.payer,
        d.key,
      )
    }
    check(['decline', 'withdraw'].includes(p.action))
    run(
      'UPDATE deals SET status=? WHERE key=?',
      p.action === 'withdraw' ? 'Withdrawn' : 'Declined',
      d.key,
    )
  }
  db.exec(`CREATE TABLE IF NOT EXISTS messages(
 id INTEGER PRIMARY KEY, deal INTEGER NOT NULL REFERENCES deals(key),
 sender TEXT NOT NULL, body TEXT NOT NULL, sent INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS thread_order ON messages(deal,id)`)
  function messages(user, req, res, body) {
    const { key, after = 0, text } = JSON.parse(body)
    const deal = db.prepare('SELECT * FROM deals WHERE key=?').get(key)
    check(deal && [deal.buyer, deal.seller].includes(user), 'Trade unavailable')
    check(Number.isSafeInteger(after) && after >= 0)
    if (text !== undefined) {
      check(
        ['Pending', 'Accepted', 'Disputed', 'Cancelling'].includes(deal.status),
        'This conversation is closed',
      )
      check(
        typeof text === 'string' && text.trim() && text.length <= 500,
        'Enter 1 to 500 characters',
      )
      run(
        'INSERT INTO messages(deal,sender,body,sent) VALUES(?,?,?,?)',
        key,
        user,
        text.trim(),
        Date.now(),
      )
      notify(user === deal.buyer ? deal.seller : deal.buyer, key, user + ' sent a message')
    }
    res.setHeader('Content-Type', 'application/json')
    res.end(
      JSON.stringify({
        status: deal.status,
        rows: list(
          'SELECT * FROM messages WHERE deal=? AND id>? ORDER BY id LIMIT 100',
          key,
          after,
        ),
      }),
    )
  }
  async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store')
    try {
      if (!hosted) check(['localhost', '127.0.0.1'].includes(req.headers.host?.split(':')[0]))
      if (req.url === '/' && req.method === 'GET') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        return res.end(
          readFileSync('index.html', 'utf8').replace(
            '<!-- runtime -->',
            '<script>window.barterServer=true;</script>',
          ),
        )
      }
      if (req.method === 'GET' && /^[/]cover[/][0-9]+$/.test(req.url)) {
        if (!auth.identify(req)) {
          res.writeHead(401)
          return res.end('Sign in')
        }
        const cover = db
          .prepare("SELECT json_extract(body,'$.img') AS img FROM items WHERE id=?")
          .get(Number(req.url.slice(7)))?.img
        check(cover)
        res.setHeader('Content-Type', cover.slice(5, cover.indexOf(';')))
        res.setHeader('X-Content-Type-Options', 'nosniff')
        return res.end(Buffer.from(cover.split(',')[1], 'base64'))
      }
      if (/^[/]web[/][a-z]+[.](js|css)$/.test(req.url)) {
        const file = req.url.slice(1)
        res.setHeader(
          'Content-Type',
          file.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8',
        )
        return res.end(readFileSync(file))
      }
      if (req.url === '/demo.js') {
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
        return res.end(readFileSync('demo.js'))
      }
      if (req.method === 'GET' && /^[/]gallery[/][0-9]+$/.test(req.url)) {
        if (!auth.identify(req)) {
          res.writeHead(401)
          return res.end('Sign in')
        }
        res.setHeader('Content-Type', 'application/json')
        return res.end(
          db.prepare('SELECT extras FROM gallery WHERE item=?').get(Number(req.url.slice(9)))
            ?.extras || '[]',
        )
      }
      check(['/api', '/messages', '/account', '/alerts', '/preferences'].includes(req.url))
      const profile = auth.identify(req)
      const user = profile?.username
      if (req.method === 'POST') {
        check(req.headers['x-barter'] === '1')
        if (req.headers.origin)
          check(req.headers.origin === (hosted ? 'https://' : 'http://') + req.headers.host)
        let body = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          body += chunk
          check(body.length < (req.url === '/api' ? 6800000 : 1400000))
        }
        if (req.url === '/account') {
          const p = JSON.parse(body)
          if (['profile', 'logout'].includes(p.action))
            check(user && req.headers['x-profile'] === user, 'Account changed. Refresh the page.')
          return await auth.handle(req, res, p)
        }
        if (!user || req.headers['x-profile'] !== user) {
          res.writeHead(401)
          return res.end('Sign in again')
        }
        if (req.url === '/preferences') {
          updatePreferences(user, JSON.parse(body))
          res.setHeader('Content-Type', 'application/json')
          return res.end(JSON.stringify(preferences(user)))
        }
        if (req.url === '/alerts') return inbox(user, body, res)
        if (req.url === '/messages') return messages(user, req, res, body)
        db.exec('BEGIN IMMEDIATE')
        try {
          change(user, JSON.parse(body))
          db.exec('COMMIT')
        } catch (e) {
          db.exec('ROLLBACK')
          throw e
        }
      } else check(req.method === 'GET' && req.url === '/api')
      if (!user) {
        res.writeHead(401)
        return res.end('Sign in')
      }
      res.setHeader('Content-Type', 'application/json')
      const items = list(
        "SELECT id,owner,taken,json_remove(body,'$.img') AS body,json_type(body,'$.img') AS cover FROM items ORDER BY id DESC",
      ).map(({ id, owner, body, taken, cover }) => ({
        ...JSON.parse(body),
        id,
        owner,
        taken,
        ...(cover ? { img: (hosted ? '/api/market?route=/cover/' : '/cover/') + id } : {}),
      }))
      const hidden = list('SELECT item FROM hidden WHERE person=?', user).map((x) => x.item)
      res.end(
        JSON.stringify({
          profile,
          ...preferences(user),
          hidden,
          reports: list(
            'SELECT item,reason,status FROM reports WHERE reporter=? ORDER BY id DESC',
            user,
          ),
          items,
          mutual: reciprocal(items, user, new Set(hidden)),
          reviews: list('SELECT author,subject,stars,comment FROM reviews ORDER BY rowid DESC'),
          offers: shipping.details(
            list(
              'SELECT *, EXISTS(SELECT 1 FROM confirmations WHERE deal=deals.key AND person=?) AS confirmed, EXISTS(SELECT 1 FROM confirmations WHERE deal=deals.key) AS started, EXISTS(SELECT 1 FROM reviews WHERE deal=deals.key AND author=?) AS reviewed FROM deals WHERE buyer=? OR seller=? ORDER BY key DESC',
              user,
              user,
              user,
              user,
            ),
          ),
        }),
      )
    } catch (e) {
      res.writeHead(409)
      res.end(hosted && (e.code || e.constructor !== Error) ? 'Invalid request' : e.message)
    }
  }
  return { db, handler }
}
