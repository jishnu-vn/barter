import { DatabaseSync } from 'node:sqlite'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export function resumeIssue(db, id, note) {
  if (!Number.isSafeInteger(id) || !note?.trim() || note.length > 500)
    throw Error('Supply an issue number and a resolution of 1 to 500 characters.')
  db.exec('BEGIN IMMEDIATE')
  try {
    const issue = db
      .prepare(
        "SELECT deal,buyer,seller FROM issues JOIN deals ON deals.key=issues.deal WHERE issues.id=? AND closed IS NULL AND status='Disputed'",
      )
      .get(id)
    if (!issue) throw Error('Open issue not found')
    db.prepare('UPDATE issues SET closed=?,resolution=? WHERE id=?').run(
      Date.now(),
      note.trim(),
      id,
    )
    db.prepare("UPDATE deals SET status='Accepted' WHERE key=?").run(issue.deal)
    for (const user of [issue.buyer, issue.seller]) {
      db.prepare('INSERT INTO alerts(recipient,deal,label,created) VALUES(?,?,?,?)').run(
        user,
        issue.deal,
        'Operator resolved an issue. Handover resumed',
        Date.now(),
      )
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
export function moderate(db, action, id) {
  if (!['dismiss', 'remove'].includes(action) || !Number.isSafeInteger(id))
    throw Error('Use dismiss or remove and a report number.')
  db.exec('BEGIN IMMEDIATE')
  try {
    const row = db.prepare("SELECT item FROM reports WHERE id=? AND status='Pending'").get(id)
    if (!row) throw Error('Pending report not found')
    if (action === 'remove') {
      const result = db.prepare('UPDATE items SET taken=1 WHERE id=? AND taken=0').run(row.item)
      if (!result.changes)
        throw Error('Listing no longer active. Review the report before dismissing.')
      const deals = db
        .prepare("SELECT * FROM deals WHERE status='Pending' AND (id=? OR give=?)")
        .all(row.item, row.item)
      for (const deal of deals) {
        db.prepare("UPDATE deals SET status='Closed' WHERE key=?").run(deal.key)
        for (const name of [deal.buyer, deal.seller]) {
          db.prepare('INSERT INTO alerts(recipient,deal,label,created) VALUES(?,?,?,?)').run(
            name,
            deal.key,
            'Listing removed. Offer closed',
            Date.now(),
          )
        }
      }
      db.prepare("UPDATE reports SET status='Removed' WHERE item=? AND status='Pending'").run(
        row.item,
      )
    } else db.prepare("UPDATE reports SET status='Dismissed' WHERE id=?").run(id)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const db = new DatabaseSync(process.env.BARTER_DB || 'barter-accounts.sqlite')
  try {
    const [, , action = 'list', id] = process.argv
    if (action === 'issues') {
      console.log(
        JSON.stringify(
          db.prepare('SELECT * FROM issues WHERE closed IS NULL ORDER BY id').all(),
          null,
          2,
        ),
      )
    } else if (action === 'resume') {
      resumeIssue(db, Number(id), process.argv.slice(4).join(' '))
      console.log('Handover resumed')
    } else if (action === 'list') {
      const rows = db
        .prepare(
          "SELECT reports.*,owner,taken,json_extract(body,'$.name') AS title FROM reports JOIN items ON items.id=reports.item WHERE status='Pending' ORDER BY reports.id",
        )
        .all()
      console.log(JSON.stringify(rows, null, 2))
    } else {
      moderate(db, action, Number(id))
      console.log('Report updated')
    }
  } finally {
    db.close()
  }
}
