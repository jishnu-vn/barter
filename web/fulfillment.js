function tradeControls(o) {
  if (o.status === 'Cancelling') {
    const req = o.cancellations.at(-1)
    const btn = (label, decision) =>
      `<button class="outline" onclick="cancelAnswer(${o.key},${req.id},'${decision}')">${label}</button>`
    return (
      '<p>Handover paused. Both people must agree to cancel.</p>' +
      (req.requestedBy === user
        ? btn('Withdraw request', 'withdraw')
        : btn('Agree to cancel', 'approve') + btn('Keep trade', 'decline'))
    )
  }
  if (o.status === 'Accepted' && o.method === 'Shipping') return ''
  if (o.status === 'Accepted') {
    if (o.confirmed) return '<small>Waiting for the other person to confirm handover</small>'
    return '<button class="primary" onclick="confirmTrade(' + o.key + ')">Confirm handover</button>'
  }
  if (o.status !== 'Completed') return ''
  return o.reviewed
    ? '<small>Review submitted</small>'
    : '<button class="primary" onclick="rateTrade(' + o.key + ')">Leave a review</button>'
}
function confirmTrade(key) {
  if (
    confirm('Have you completed your part of the handover? Only confirm after the actual exchange.')
  )
    syncDemo({ action: 'confirm', key })
}
function rateTrade(key) {
  const deal = data.offers.find((x) => x.key === key)
  openPanel(
    'Review @' + (deal.buyer === user ? deal.seller : deal.buyer),
    `
 <form id="rating"><label>Rating<select required name="stars"><option value="">Choose a rating</option>
 ${[5, 4, 3, 2, 1].map((n) => '<option value="' + n + '">' + n + ' out of 5</option>').join('')}</select></label>
 <label>Public review (optional)<textarea maxlength="500" name="comment" rows="4" placeholder="How did the handover go?"></textarea></label>
 <small>Your username and rating will be visible to other members. Leave out contact details.</small>
 <button class="primary">Publish review</button></form>`,
  )
  $('rating').onsubmit = (e) => {
    e.preventDefault()
    const f = e.target.elements
    syncDemo({ action: 'review', key, stars: Number(f.stars.value), comment: f.comment.value })
  }
}
function reputation(owner, full) {
  const entries = reviews.filter((r) => r.subject === owner)
  if (!entries.length) return '<small>No reviews yet</small>'
  const avg = entries.reduce((n, r) => n + r.stars, 0) / entries.length
  const score =
    '<strong>' +
    avg.toFixed(1) +
    ' / 5</strong> across ' +
    entries.length +
    ' review' +
    (entries.length === 1 ? '' : 's')
  if (!full) return '<small>' + score + '</small>'
  return (
    '<details><summary style="cursor:pointer;padding:12px 0">' +
    score +
    '</summary>' +
    entries
      .map(
        (r) =>
          '<p><b>@' +
          escapeText(r.author) +
          ' · ' +
          r.stars +
          '/5</b><br>' +
          escapeText(r.comment) +
          '</p>',
      )
      .join('') +
    '</details>'
  )
}
function shipmentTask(o) {
  const parcels = o.parcels || []
  if (parcels.some((p) => p.recipient === user && !p.received)) return 'Check delivery'
  if ((o.seller === user || o.kind === 'swap') && !parcels.some((p) => p.sender === user))
    return 'Record shipment'
  return ''
}
function timeline(o) {
  const history = o.revisions || []
  const issues = o.issues || []
  const parcels = o.parcels || []
  let html = ''
  if (o.status === 'Accepted' && !o.started && !parcels.length)
    html += '<button onclick="cancelRequest(' + o.key + ')">Request cancellation</button>'
  if (history.length > 1) {
    html +=
      '<details class="termsHistory"><summary>Offer history (' +
      history.length +
      ')</summary>' +
      history
        .map(
          (h) =>
            '<p>Version ' +
            h.revision +
            ' · @' +
            escapeText(h.author) +
            ' · ' +
            (h.amount ? escapeText(h.payer) + ' pays ' + money(h.amount) : 'Even swap') +
            '</p>',
        )
        .join('') +
      '</details>'
  }
  if (o.method === 'Shipping' && ['Accepted', 'Completed', 'Disputed'].includes(o.status)) {
    html += '<div class="parcels">'
    const senders = o.kind === 'swap' ? [o.seller, o.buyer] : [o.seller]
    for (const sender of senders) {
      const parcel = parcels.find((p) => p.sender === sender)
      const mine = sender === user
      const x = find(sender === o.seller ? o.id : o.give)
      html += '<div><b>' + (mine ? 'Sending' : 'Receiving') + ' · ' + escapeText(x.name) + '</b>'
      if (parcel) {
        html +=
          '<p>' +
          escapeText(parcel.carrier) +
          ' · ' +
          escapeText(parcel.tracking) +
          '</p><small>Dispatched ' +
          new Date(parcel.shipped).toLocaleString() +
          '</small>'
        if (parcel.received)
          html += '<small>Received ' + new Date(parcel.received).toLocaleString() + '</small>'
        else if (!mine && o.status === 'Accepted')
          html +=
            '<button class="primary" onclick="receiveParcel(' +
            o.key +
            ')">Confirm receipt</button>'
        else html += '<small>Awaiting receipt</small>'
      } else if (o.status === 'Completed') html += '<small>Completed before parcel tracking</small>'
      else if (mine && o.status === 'Accepted')
        html +=
          '<button class="primary" onclick="shipParcel(' + o.key + ')">Record shipment</button>'
      else html += '<small>Awaiting dispatch</small>'
      html += '</div>'
    }
    html += '</div>'
  }
  for (const issue of issues) {
    if (issue.closed) {
      html +=
        '<details class="termsHistory"><summary>Resolved · ' +
        escapeText(issue.reason) +
        '</summary><p>' +
        escapeText(issue.resolution) +
        '</p></details>'
    } else {
      html +=
        '<div class="paused"><b>Handover paused · ' +
        escapeText(issue.reason) +
        '</b><p>@' +
        escapeText(issue.openedBy) +
        ' · ' +
        escapeText(issue.details) +
        '</p><small>Use Messages to agree on a solution. Dispatch and confirmation are paused.</small>'
      if (issue.openedBy === user)
        html +=
          '<button class="outline" onclick="resumeTrade(' +
          o.key +
          ',' +
          issue.id +
          ')">Resolve and resume</button>'
      html += '</div>'
    }
  }
  return html
}
function shipParcel(key) {
  openPanel(
    'Record shipment',
    `<form id="shipForm">
 <p>Enter the details from your shipping receipt. The other person will see these details. Barter does not book or verify shipments.</p>
 <label>Carrier<input name="carrier" required maxlength="60" placeholder="Courier name"></label>
 <label>Tracking reference<input name="tracking" required minlength="3" maxlength="60" pattern="[A-Za-z0-9\\-]{3,60}" placeholder="Letters, numbers or hyphens"></label>
 <label class="tick"><input type="checkbox" required> I have handed the parcel to the carrier.</label>
 <button class="primary">Share tracking details</button></form>`,
  )
  $('shipForm').onsubmit = (e) => {
    e.preventDefault()
    const f = e.target.elements
    syncDemo({
      action: 'dispatch',
      key,
      carrier: f.carrier.value.trim(),
      tracking: f.tracking.value.trim(),
    })
  }
}
function receiveParcel(key) {
  if (
    confirm(
      'Have you received and inspected the item? If something is wrong, report an issue instead.',
    )
  )
    syncDemo({ action: 'receive', key })
}
function pauseTrade(key) {
  openPanel(
    'Report a trade issue',
    `<form id="issueForm">
 <p>This pauses the handover for both people. Messages remain available. Reporting does not initiate a refund.</p>
 <label>What happened?<select name="reason" required><option value="">Choose an issue</option>${options(['Parcel missing', 'Damaged item', 'Item differs from listing', 'Missed pickup', 'Other'])}</select></label>
 <label>Details shared with the other person and local operator<textarea name="details" required maxlength="500" rows="4" placeholder="Describe the problem without contact or payment details"></textarea></label>
 <button class="primary">Pause trade and report</button></form>`,
  )
  $('issueForm').onsubmit = (e) => {
    e.preventDefault()
    syncDemo({ action: 'dispute', key, ...Object.fromEntries(new FormData(e.target)) })
  }
}
function resumeTrade(key, issue) {
  if (confirm('Has the issue been resolved? Both people will be able to continue the handover.'))
    syncDemo({ action: 'resolve', key, issue })
}

function cancelRequest(key) {
  if (
    confirm(
      'Pause handover and ask the other person to cancel? Both listings stay reserved until they agree.',
    )
  )
    syncDemo({ action: 'cancelRequest', key })
}
function cancelAnswer(key, request, decision) {
  if (
    decision !== 'approve' ||
    confirm('Cancel this trade and make the listing or listings available again?')
  )
    syncDemo({ action: 'cancelAnswer', key, request, decision })
}
