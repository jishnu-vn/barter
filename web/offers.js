function detail(id) {
  if (shared) rememberItem(id)
  const x = find(id)
  if (sold(id)) return openPanel('Unavailable', 'This item has sold.')
  let actions = ''
  if (canBuy(x))
    actions +=
      '<button class="primary" onclick="checkout(' +
      id +
      ',false)">Buy now · ' +
      money(x.price) +
      '</button>'
  if (canSwap(x))
    actions +=
      '<button class="' +
      (canBuy(x) ? 'outline' : 'primary') +
      '" onclick="offer(' +
      id +
      ')">Make an exchange offer</button>'
  if (canBuy(x)) actions += '<button onclick="checkout(' + id + ',true)">Suggest a price</button>'
  showListing(x, actions)
}
function checkout(id, bid) {
  const x = find(id)
  if (x.mine || !canBuy(x) || sold(id)) return
  openPanel(
    bid ? 'Suggest a price' : 'Review purchase',
    '<form id="checkout"><h3>' +
      escapeText(x.name) +
      '</h3><p>Asking price · ' +
      money(x.price) +
      '</p>' +
      (bid
        ? '<label>Your offer (₹)<input required type="number" min="1" max="' +
          x.price +
          '" id="bid"></label>'
        : '') +
      '<label>Handover<select id="method">' +
      options(methods(x)) +
      '</select></label>' +
      '<p>' +
      (bid
        ? 'This saves a price proposal. The item stays available.'
        : 'You pay ' +
          money(x.price) +
          '. Confirming removes this item from your demo marketplace.') +
      ' Demo only. No money moves.</p>' +
      '<button class="primary">' +
      (bid ? 'Save price offer' : 'Confirm demo purchase') +
      '</button></form><button onclick="detail(' +
      id +
      ')">Back to item</button>',
  )
  $('checkout').onsubmit = (e) => {
    e.preventDefault()
    if (sold(id)) return detail(id)
    record({
      id,
      kind: bid ? 'bid' : 'purchase',
      amount: bid ? +$('bid').value : +x.price,
      method: $('method').value,
    })
  }
}
function record(o) {
  if (shared) return syncDemo({ ...o, action: 'offer' })
  data.offers.unshift(o)
  if (!persist()) {
    data.offers.shift()
    return
  }
  modal.close()
  page('Offers')
}
function activity(o) {
  const label =
    o.kind === 'purchase'
      ? 'Purchased'
      : sold(o.id)
        ? 'Closed · Item sold'
        : o.kind === 'bid'
          ? 'Price offered'
          : 'Exchange offered'
  return (
    '<h3>' +
    escapeText(find(o.id).name) +
    '</h3><strong>' +
    label +
    '</strong>' +
    (o.kind ? '<p>' + money(o.amount) + ' · ' + o.method + '</p>' : summary(o)) +
    '<small>Local demo</small><hr>'
  )
}
function listItem(back = null) {
  openPanel(
    'List an item',
    `<form id="listing"><label>Item name<input name="name" required maxlength="65" pattern=".*\\S.*"></label><label>City<input name="city" required maxlength="40" pattern=".*\\S.*"></label><label>Category<select name="cat">${options(categories.slice(1))}</select></label><label>Condition<select name="condition">${options(['Good', 'Like new', 'Fair'])}</select></label><label>Delivery<select name="delivery">${options(['Both', 'Pickup', 'Shipping'])}</select></label><label>Listing type<select name="mode" id="typeChoice">${options(back === null ? modes : [modes[0], modes[2]])}</select></label>${shared ? preferredField() : ''}<label id="priceLabel" hidden>Asking price (₹)<input name="price" id="price" type="number" min="1" max="1000000" required disabled></label><label>Description<textarea name="description" rows="4" maxlength="1200" placeholder="Mention age, defects and included accessories"></textarea></label><label>Photos (1–5, up to 1 MB each${window.hostedBeta ? ', 2 MB total' : ''})<input multiple type="file" accept="image/jpeg,image/png,image/webp" required id="photo"></label><small>First photo is the cover. Select a thumbnail to change it.</small><div class="thumbs" id="previews"></div><p role="alert" id="photoError"></p><button class="primary">Save listing</button></form>`,
  )
  if (shared) $('listing').elements.city.value = profileCity
  $('typeChoice').onchange = () => {
    if (shared) {
      $('wanted').disabled = $('wantedLabel').hidden = $('typeChoice').value === 'Sell only'
    }
    $('priceLabel').hidden = $('price').disabled = $('typeChoice').value === modes[0]
  }
  setupPhotos(back)
}
function methods(x) {
  return x.delivery === 'Both' ? ['Shipping', 'Pickup'] : [x.delivery]
}
function offer(id, prev) {
  let target = find(id)
  if (!canSwap(target) || target.mine || sold(id)) return
  let choices = data.mine.filter(
    (x) => canSwap(x) && methods(x).some((m) => methods(target).includes(m)),
  )
  openPanel(
    'Offer for ' + target.name,
    (choices.length
      ? `<form id="proposal"><label>You give<select id="give">${choices.map((x) => '<option value="' + x.id + '">' + escapeText(x.name) + '</option>').join('')}</select></label><label>Handover<select id="handover"></select></label><label>Cash adjustment<select id="payer">${options(['Even swap', 'You pay', 'You receive'])}</select></label><label id="cash" hidden>Amount in rupees<input id="amount" type="number" min="1" max="1000000" required disabled></label><button class="primary">Review offer</button></form>`
      : '<p>List an item with a matching delivery option to make an offer.</p>') +
      `<button onclick="listItem(${id})">+ List another item</button>`,
  )
  if (!choices.length) return
  $('give').onchange = () => {
    $('handover').innerHTML = options(
      methods(find(+$('give').value)).filter((m) => methods(target).includes(m)),
    )
  }
  $('payer').onchange = () => {
    $('cash').hidden = $('amount').disabled = $('payer').selectedIndex === 0
  }
  if (prev) $('give').value = prev.give
  $('give').onchange()
  if (prev) {
    $('handover').value = prev.method
    $('payer').value = prev.payer
    $('payer').onchange()
    $('amount').value = prev.amount || ''
  }
  $('proposal').onsubmit = (e) => {
    e.preventDefault()
    let o = {
      id,
      give: +$('give').value,
      method: $('handover').value,
      payer: $('payer').value,
      amount: $('amount').disabled ? 0 : +$('amount').value,
    }
    openPanel(
      'Review offer',
      summary(o) +
        '<p>Demo only. No money moves.</p><button class="primary" id="confirm">Submit demo offer</button><button id="edit">Edit terms</button>',
    )
    $('edit').onclick = () => offer(id, o)
    $('confirm').onclick = () => record(o)
  }
}
function summary(o) {
  return (
    '<p>You give <b>' +
    escapeText(find(o.give).name) +
    '</b><br>You receive <b>' +
    escapeText(find(o.id).name) +
    '</b><br>' +
    (o.amount ? o.payer + ' ₹' + o.amount.toLocaleString('en-IN') : 'No cash involved') +
    ' · ' +
    o.method +
    '</p>'
  )
}
function dealView(o) {
  const other = o.buyer === user ? o.seller : o.buyer
  const pending = o.status === 'Pending'
  const action = (name, label) =>
    `<button class="outline" onclick="respond(${o.key},${o.revision},'${name}')">${label}</button>`
  const controls =
    o.author === user
      ? action('withdraw', 'Withdraw')
      : action('accept', 'Accept') + action('counter', 'Counter') + action('decline', 'Decline')
  const give = o.kind === 'swap' ? escapeText(find(o.give).name) : ''
  const title = escapeText(find(o.id).name)
  const description =
    o.kind === 'swap'
      ? 'You give ' +
        (o.buyer === user ? give : title) +
        ' for ' +
        (o.buyer === user ? title : give)
      : title
  const cash = o.amount
    ? (o.payer === user ? 'You pay ' : 'You receive ') + money(o.amount)
    : 'Even swap'
  return (
    '<section tabindex="-1" id="deal-' +
    o.key +
    '"><h3>' +
    description +
    '</h3><p>' +
    cash +
    ' · ' +
    o.method +
    ' · ' +
    other +
    '</p><p><b>' +
    (pending ? (o.author === user ? 'Waiting for ' + other : 'Your turn') : o.status) +
    '</b> · Version ' +
    o.revision +
    '</p>' +
    timeline(o) +
    (pending ? controls : tradeControls(o)) +
    (o.status === 'Accepted'
      ? '<button class="outline" onclick="pauseTrade(' + o.key + ')">Report issue</button>'
      : '') +
    '<button class="outline" onclick="chat(' +
    o.key +
    ')">Messages</button>' +
    '<hr></section>'
  )
}
function respond(key, revision, action) {
  const o = data.offers.find((x) => x.key === key)
  if (!o || o.revision !== revision) return
  const payload = { action, key, revision }
  if (action === 'counter') {
    openPanel(
      'Counteroffer',
      '<form id="counter"><label>Who pays<select id="who">' +
        options(o.kind === 'swap' ? [user, o.author] : [o.buyer]) +
        '</select></label><label>New amount in rupees<input type="number" id="newAmount" required min="1" max="' +
        (o.kind === 'swap' ? 1000000 : find(o.id).price) +
        '"></label><button class="primary">Send counteroffer</button></form>',
    )
    $('who').value = o.payer || user
    $('counter').onsubmit = (e) => {
      e.preventDefault()
      syncDemo({ ...payload, payer: $('who').value, amount: +$('newAmount').value })
    }
  } else if (
    action !== 'accept' ||
    confirm('Accept these terms and remove the item(s) from the demo marketplace?')
  )
    syncDemo(payload)
}
