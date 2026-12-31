import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const hash = (token) => createHash('sha256').update(token).digest('hex')
const attempts = new Map()
export function accounts(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS accounts(
  username TEXT PRIMARY KEY COLLATE NOCASE, city TEXT, salt TEXT, digest BLOB);
 CREATE TABLE IF NOT EXISTS sessions(
  id TEXT PRIMARY KEY, username TEXT REFERENCES accounts(username), expires INTEGER);`)
  function identify(req) {
    const token = req.headers.cookie?.match(/(?:^|; *)barter=([a-f0-9]{64})(?:;|$)/)?.[1]
    if (!token) return
    return db
      .prepare(
        'SELECT username,city FROM sessions JOIN accounts USING(username) WHERE id=? AND expires>?',
      )
      .get(hash(token), Date.now())
  }
  async function handle(req, res, p) {
    const { action, password } = p
    const username = String(p.username ?? '').trim(),
      city = String(p.city ?? '').trim()
    const cookie = (value, age) =>
      res.setHeader(
        'Set-Cookie',
        'barter=' + value + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + age,
      )
    const revoke = () =>
      db
        .prepare('DELETE FROM sessions WHERE id=? OR expires<=?')
        .run(
          hash(req.headers.cookie?.match(/(?:^|; *)barter=([a-f0-9]{64})/)?.[1] || ''),
          Date.now(),
        )
    if (action === 'logout') {
      revoke()
      cookie('', 0)
      return res.end('{}')
    }
    if (city.length > 50) throw Error('City must be 50 characters or less')
    if (action === 'profile') {
      const me = identify(req)
      if (!me) throw Error('Sign in again')
      db.prepare('UPDATE accounts SET city=? WHERE username=?').run(city, me.username)
      return res.end('{}')
    }
    if (
      !['login', 'register'].includes(action) ||
      !/^\w{3,24}$/.test(username) ||
      typeof password !== 'string' ||
      password.length < 12 ||
      password.length > 128
    )
      throw Error('Use 3-24 letters, numbers or underscores and a password of 12-128 characters.')
    const key = username.toLowerCase()
    const recent = (attempts.get(key) || []).filter((n) => n > Date.now() - 60000)
    if (recent.length >= 6) throw Error('Try again in one minute.')
    if (attempts.size >= 5000) attempts.delete(attempts.keys().next().value)
    attempts.set(key, [...recent, Date.now()])
    let row = db.prepare('SELECT * FROM accounts WHERE username=?').get(username)
    const salt = row?.salt || randomBytes(16).toString('hex')
    const digest = await derive(password, salt, 64, { N: 32768, maxmem: 67108864 })
    if (action === 'register') {
      const result = db
        .prepare('INSERT OR IGNORE INTO accounts VALUES(?,?,?,?)')
        .run(username, city, salt, digest)
      if (!result.changes) throw Error('Username already taken')
    } else if (!row || !timingSafeEqual(row.digest, digest))
      throw Error('Incorrect username or password')
    attempts.delete(key)
    revoke()
    const token = randomBytes(32).toString('hex')
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(
      hash(token),
      row?.username || username,
      Date.now() + 86400000,
    )
    cookie(token, 86400)
    res.end('{}')
  }
  return { identify, handle }
}
