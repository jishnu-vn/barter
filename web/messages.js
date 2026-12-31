function chat(key) {
  const deal = data.offers.find((x) => x.key === key)
  const other = deal.buyer === user ? deal.seller : deal.buyer
  openPanel(
    'Messages with ' + other,
    `
  <strong>${escapeText(find(deal.id).name)}</strong>
  <small id="threadState"></small>
  <div id="thread" role="log" aria-label="Trade conversation"></div>
  <small id="notice" role="status"></small>
  <form id="compose" class="row">
   <input aria-label="Message" placeholder="Write a message" required maxlength="500" autocomplete="off">
   <button class="primary">Send</button>
  </form>`,
  )
  const log = $('thread'),
    form = $('compose'),
    input = form.querySelector('input')
  const notice = $('notice'),
    state = $('threadState')
  let after = 0,
    busy = false
  async function refresh(text) {
    if (busy || !log.isConnected || !modal.open) return
    busy = true
    if (text) input.readOnly = true
    try {
      const response = await marketFetch('/messages', {
        method: 'POST',
        headers: { 'X-Barter': '1', 'X-Profile': user },
        body: JSON.stringify({ key, after, text }),
      })
      if (response.status === 401) return location.reload()
      if (!response.ok) throw Error(await response.text())
      const { rows, status } = await response.json()
      if (!log.isConnected) return
      const follow = text || log.scrollHeight - log.clientHeight - log.scrollTop < 50
      for (const row of rows) {
        const bubble = document.createElement('div'),
          stamp = document.createElement('small')
        if (row.sender === user) bubble.className = 'outgoing'
        bubble.textContent = row.body
        stamp.textContent =
          row.sender +
          ' · ' +
          new Date(row.sent).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })
        bubble.append(stamp)
        log.append(bubble)
        after = row.id
      }
      if (follow) log.scrollTop = log.scrollHeight
      if (text) {
        input.value = ''
        input.focus()
      }
      form.hidden = !['Pending', 'Accepted', 'Disputed', 'Cancelling'].includes(status)
      form.style.display = form.hidden ? 'none' : 'flex'
      state.textContent = deal.method + ' · ' + status
      notice.textContent = form.hidden
        ? 'This conversation is closed.'
        : after
          ? ''
          : 'No messages yet. Ask about the item or handover.'
    } catch (error) {
      notice.textContent = text
        ? 'Send unconfirmed. Check the chat before retrying.'
        : 'Connection lost. Retrying…'
    } finally {
      busy = false
      input.readOnly = false
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    const text = input.value.trim()
    if (!text) return
    if (busy) {
      notice.textContent = 'Updating messages. Try sending again shortly.'
      return
    }
    refresh(text)
  }
  const timer = setInterval(() => {
    if (!modal.open || !log.isConnected) clearInterval(timer)
    else if (!document.hidden) refresh()
  }, window.hostedBeta ? 8000 : 2500)
  refresh()
  input.focus()
}
function accountScreen(action = 'login') {
  const register = action === 'register',
    editing = action === 'profile'
  const panel = editing ? content : $('results')
  if (editing) openPanel('Your profile', '')
  else {
    document.querySelector('header').hidden = true
    document.querySelector('.toolbar').style.display = 'none'
    panel.className = ''
  }
  panel.innerHTML = `<form id="accountForm" style="max-width:390px;margin:${editing ? '0' : '10vh auto'}">
 ${editing ? '<h3>@' + user + '</h3>' : '<h1 style="color:var(--accent)">barter</h1><h2 style="margin-top:24px">' + (register ? 'Create your account' : 'Sign in') + '</h2><label>Username<input name="username" autocomplete="username" required pattern="[a-zA-Z0-9_]{3,24}" title="3 to 24 letters, numbers or underscores"></label><label>Password<input type="password" required name="password" minlength="12" maxlength="128" autocomplete="' + (register ? 'new-password' : 'current-password') + '"></label>'}
 ${register ? '<small>Use 3–24 letters, numbers or underscores for your username and at least 12 characters for your password.</small>' : ''}
 ${editing || register ? '<label>City (optional)<input name="city" maxlength="50" autocomplete="address-level2"></label>' : ''}
 <p role="alert" id="accountError"></p>
 <button class="primary">${editing ? 'Save profile' : register ? 'Create account' : 'Sign in'}</button>
 <button type="button" id="alternate">${editing ? 'Sign out' : register ? 'Back to sign in' : 'Create account'}</button></form>`
  const form = $('accountForm')
  if (!editing) {
    if (window.hostedBeta) {
      form.insertAdjacentHTML('afterbegin', '<small>Shared beta &middot; <a style="color:var(--accent)" href="/">Try the demo without signing in</a></small>')
      form.querySelector('h2').insertAdjacentHTML('afterend', '<p>Use a unique password and test details. Listings are shared with other members. Avoid personal information. Payments are simulated.</p>')
    }
    form.insertAdjacentHTML('beforeend', themeSelect())
    applyTheme()
  }
  if (editing) {
    form.elements.city.value = profileCity
    form.insertAdjacentHTML('afterbegin', reputation(user, true))
  }
  $('alternate').onclick = () =>
    editing ? submit('logout') : accountScreen(register ? 'login' : 'register')
  form.onsubmit = (e) => {
    e.preventDefault()
    submit(action)
  }
  async function submit(action) {
    const buttons = form.querySelectorAll('button')
    buttons.forEach((b) => (b.disabled = true))
    try {
      const res = await marketFetch('/account', {
        method: 'POST',
        headers: { 'X-Barter': '1', 'X-Profile': user },
        body: JSON.stringify({ action, ...Object.fromEntries(new FormData(form)) }),
      })
      if (!res.ok) throw Error(await res.text())
      location.reload()
    } catch (e) {
      $('accountError').textContent = e.message
      buttons.forEach((b) => (b.disabled = false))
    }
  }
}

let alertTicket = 0,
  latestAlert = 0
async function pollAlerts(force = false, through, read) {
  if (!user || (document.hidden && !through)) return
  const ticket = ++alertTicket
  try {
    const res = await marketFetch('/alerts', {
      method: 'POST',
      headers: { 'X-Barter': '1', 'X-Profile': user },
      body: JSON.stringify({ through, read }),
    })
    if (res.status === 401) return location.reload()
    if (!res.ok) throw Error()
    const { count, rows } = await res.json()
    if (ticket !== alertTicket) return
    $('unread').textContent = count ? String(Math.min(99, count)) + (count > 99 ? '+' : '') : ''
    const top = rows[0]?.id || 0
    const changed = top !== latestAlert
    latestAlert = top
    const panel = $('updates')
    if (!panel || (!changed && !force)) return
    panel.replaceChildren()
    if (!count) return
    const heading = document.createElement('strong')
    heading.textContent = count === 1 ? '1 new update' : count + ' new updates'
    panel.append(heading)
    for (const row of rows) {
      const button = document.createElement('button')
      const deal = data.offers.find((o) => o.key === row.deal)
      button.textContent = row.label
      const info = document.createElement('small')
      info.textContent =
        (deal ? find(deal.id)?.name + ' · ' : '') + new Date(row.created).toLocaleString()
      button.append(info)
      button.onclick = async () => {
        activityType = 'All'
        await syncDemo()
        const target = $('deal-' + row.deal)
        if (!target) return
        target.focus()
        pollAlerts(true, undefined, row.id)
        if (row.label.endsWith('sent a message')) chat(row.deal)
      }
      const line = document.createElement('div'),
        dismiss = document.createElement('button')
      line.className = 'noticeRow'
      dismiss.textContent = 'Mark read'
      dismiss.onclick = () => pollAlerts(true, undefined, row.id)
      line.append(button, dismiss)
      panel.append(line)
    }
    const clear = document.createElement('button')
    clear.className = 'outline'
    clear.textContent = 'Mark all as read'
    clear.onclick = () => pollAlerts(true, top)
    panel.append(clear)
    if (changed && !force && !modal.open) syncDemo()
  } catch {
    if ($('updates')) $('updates').textContent = 'Updates unavailable. Refresh activity to retry.'
  }
}
