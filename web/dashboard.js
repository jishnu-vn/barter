function rememberItem(id) {
  const x = find(id)
  if (!x || x.mine || x.taken || hiddenItems.has(id)) return
  recent = [id, ...recent.filter((n) => n !== id)].slice(0, 12)
  localStorage.setItem('recent-' + user, JSON.stringify(recent))
}
function clearRecent() {
  recent = []
  localStorage.removeItem('recent-' + user)
  render()
}
function listingActions(x) {
  const report = reports.find((v) => v.item === x.id)
  const actions = document.createElement('div')
  actions.id = 'contextActions'
  actions.innerHTML =
    '<button id="hideItem">Hide listing</button>' +
    (report
      ? '<small>Reported · ' + escapeText(report.status) + '</small>'
      : '<button id="reportItem">Report listing</button>')
  content.append(actions)
  $('hideItem').onclick = () => syncDemo({ action: 'hide', id: x.id })
  if (!report)
    $('reportItem').onclick = () => {
      openPanel(
        'Report listing',
        `<form id="reportForm">
   <strong>${escapeText(x.name)}</strong>
   <p>This saves a report for the local operator and hides the listing from your feed. No external service is contacted.</p>
   <label>Reason<select required name="reason"><option value="">Choose a reason</option>${options(['Misleading listing', 'Spam', 'Prohibited item', 'Suspected scam', 'Other'])}</select></label>
   <label>Details (optional)<textarea name="details" maxlength="500" rows="4" placeholder="Describe the issue without sharing private details"></textarea></label>
   <button class="primary">Report and hide</button><button type="button" onclick="detail(${x.id})">Cancel</button>
  </form>`,
      )
      $('reportForm').onsubmit = (e) => {
        e.preventDefault()
        syncDemo({ action: 'report', id: x.id, ...Object.fromEntries(new FormData(e.target)) })
      }
    }
}
function task(o) {
  if (o.status === 'Cancelling' && o.cancellations?.at(-1)?.requestedBy !== user)
    return 'Review cancellation'
  if (o.status === 'Disputed') return 'Review issue'
  if (o.status === 'Accepted' && o.method === 'Shipping') return shipmentTask(o)
  if (o.status === 'Pending' && o.author !== user) return 'Respond to offer'
  if (o.status === 'Accepted' && !o.confirmed) return 'Confirm handover'
  if (o.status === 'Completed' && !o.reviewed) return 'Leave a review'
  return ''
}
function openTrade(key) {
  activityType = 'All'
  page('Offers')
  $('deal-' + key)?.focus()
}
function activityPage(r) {
  const groups = {
    All: () => true,
    'Your turn': task,
    Pending: (o) => o.status === 'Pending',
    'In progress': (o) => o.status === 'Accepted',
    Cancelling: (o) => o.status === 'Cancelling',
    Disputed: (o) => o.status === 'Disputed',
    Completed: (o) => o.status === 'Completed',
    Closed: (o) => ['Closed', 'Declined', 'Withdrawn', 'Cancelled'].includes(o.status),
  }
  const rows = data.offers.filter(groups[activityType])
  r.innerHTML =
    '<div id="updates"></div><div class="activityTools"><select aria-label="Filter activity" id="activityType">' +
    options(Object.keys(groups)) +
    '</select><button class="outline" onclick="syncDemo()">Refresh activity</button></div>' +
    (rows.map(dealView).join('') || '<p>No trades in this view.</p>')
  $('activityType').value = activityType
  $('activityType').onchange = (e) => {
    activityType = e.target.value
    render()
    $('activityType').focus()
  }
  pollAlerts(true)
}
function suggestions() {
  const interests = new Set(
    data.saved
      .map(find)
      .filter((x) => x && !x.mine && !hiddenItems.has(x.id))
      .map((x) => x.cat),
  )
  const viewed = new Set(
    recent
      .map(find)
      .filter((x) => x && !hiddenItems.has(x.id))
      .map((x) => x.cat),
  )
  return catalog
    .filter(
      (x) =>
        !x.taken &&
        !x.mine &&
        !hiddenItems.has(x.id) &&
        !data.saved.includes(x.id) &&
        !recent.includes(x.id),
    )
    .map((x) => {
      const local = profileCity && x.city.trim().toLowerCase() === profileCity.trim().toLowerCase()
      const reason = interests.has(x.cat)
        ? 'Similar to saved items'
        : viewed.has(x.cat)
          ? 'Based on recent views'
          : local
            ? 'In your city'
            : 'Recently listed'
      return {
        x,
        reason,
        score: (interests.has(x.cat) ? 4 : 0) + (viewed.has(x.cat) ? 2 : 0) + (local ? 3 : 0),
      }
    })
    .sort((a, b) => b.score - a.score || b.x.id - a.x.id)
    .slice(0, 4)
}
function dashboard() {
  $('heading').textContent = 'My dashboard'
  $('filter').hidden = $('mode').hidden = true
  $('cats').replaceChildren()
  $('discovery').replaceChildren()
  $('status').textContent = ''
  const r = $('results')
  r.className = ''
  const tasks = data.offers.filter(task)
  const active = data.offers.filter((o) => o.status === 'Accepted')
  const done = data.offers.filter((o) => o.status === 'Completed')
  const hidden = catalog.filter((x) => hiddenItems.has(x.id) && !x.taken)
  const viewed = recent.map(find).filter((x) => x && !x.taken && !hiddenItems.has(x.id))
  const picks = suggestions()
  const summary = (number, label, target) =>
    `<button onclick="dashboardLink('${target}')"><strong>${number}</strong>${label}</button>`
  r.innerHTML = `
  <div class="dashboardHead"><div><b>@${escapeText(user)}</b>${profileCity ? ' · ' + escapeText(profileCity) : ''}${reputation(user, false)}</div>
  <button class="outline" onclick="accountScreen('profile')">Profile &amp; sign out</button></div>
  <div class="dashStats">
  ${summary(data.mine.length, 'Active listings', 'My items')}
  ${summary(tasks.length, 'Your turn', 'Your turn')}
  ${summary(active.length, 'In progress', 'In progress')}
  ${summary(done.length, 'Completed', 'Completed')}
  </div>
  <div class="sectionHead"><h2>Your next steps</h2><button onclick="dashboardLink('All')">All activity</button></div>
  ${
    tasks
      .slice(0, 5)
      .map(
        (o) =>
          `<button class="taskRow" onclick="openTrade(${o.key})"><span>${escapeText(find(o.id).name)}<small>With @${escapeText(o.buyer === user ? o.seller : o.buyer)}</small></span><span>${task(o)} →</span></button>`,
      )
      .join('') || '<p>You’re caught up. New offers and handovers will appear here.</p>'
  }
  ${matchSection()}
  ${picks.length ? '<div class="sectionHead"><h2>Suggested for you</h2><button onclick="home()">Explore all</button></div><div class="grid">' + picks.map(({ x, reason }) => '<div>' + card(x) + '<small>' + reason + '</small></div>').join('') + '</div>' : ''}
  ${viewed.length ? '<div class="sectionHead"><h2>Recently viewed</h2><button onclick="clearRecent()">Clear history</button></div><div class="grid">' + viewed.slice(0, 4).map(card).join('') + '</div>' : ''}
  <div class="sectionHead"><h2>Manage your feed</h2><button onclick="showSearches()">Saved searches (${data.searches.length})</button></div>
  <details><summary>Hidden listings (${hidden.length})</summary>${hidden.map((x) => `<button class="taskRow" onclick="syncDemo({action:'restore',id:${x.id}})"><span>${escapeText(x.name)}</span><span>Restore</span></button>`).join('') || '<p>No hidden listings.</p>'}</details>
  <details><summary>My reports (${reports.length})</summary>${reports.map((v) => '<p>' + escapeText(find(v.item)?.name || 'Listing') + ' · ' + escapeText(v.reason) + ' · ' + escapeText(v.status) + '</p>').join('') || '<p>No reports submitted.</p>'}</details>`
}
function dashboardLink(target) {
  activityType = target === 'My items' ? 'All' : target
  if (target === 'My items') page(target)
  else {
    view = 'Offers'
    swipe = false
    clearFilters()
  }
}
