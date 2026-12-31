function within(x) {
  if (city && !x.city.toLowerCase().includes(city.toLowerCase())) return false
  if (!min && !max) return true
  return (
    canBuy(x) &&
    (!min || Number(x.price) >= Number(min)) &&
    (!max || Number(x.price) <= Number(max))
  )
}
function ordered(list) {
  if (sort === 'Newest') return list
  return list.sort(
    (a, b) =>
      Number(canBuy(b)) - Number(canBuy(a)) ||
      (canBuy(a) ? (a.price - b.price) * (sort === 'Lowest price' ? 1 : -1) : 0),
  )
}
function criteria() {
  return { q: $('search').value.trim(), city, min, max, condition, delivery, intent, sort, cat }
}
function termsFor(c) {
  return [
    c.q,
    c.cat ? categories[c.cat] : '',
    c.intent,
    c.city,
    c.min ? 'From ' + money(c.min) : '',
    c.max ? 'Up to ' + money(c.max) : '',
    c.condition,
    c.delivery,
  ].filter(Boolean)
}
function loadSearch(c) {
  view = 'Explore items'
  $('search').value = c.q
  ;({ city, min, max, condition, delivery, intent, sort, cat } = c)
  modal.close()
  reset()
}
function queuePreference(payload) {
  pendingPreferences++
  preferenceQueue = preferenceQueue.then(async () => {
    try {
      const response = await marketFetch('/preferences', {
        method: 'POST',
        headers: { 'X-Barter': '1', 'X-Profile': user },
        body: JSON.stringify(payload),
      })
      if (response.status === 401) return location.reload()
      if (!response.ok) throw Error(await response.text())
      const state = await response.json()
      data.searches = state.searches
      if (payload.action === 'favorite') {
        const previous = JSON.parse(localStorage.getItem(savedKey) || '[]').filter(
          (id) => id !== payload.id,
        )
        if (previous.length) localStorage.setItem(savedKey, JSON.stringify(previous))
        else localStorage.removeItem(savedKey)
      }
      if (pendingPreferences === 1) data.saved = state.saved
      render()
      if (payload.action === 'saveSearch') $('status').textContent = 'Search saved.'
      if (payload.action === 'removeSearch' && modal.open && $('searchList')) showSearches()
    } catch (e) {
      $('status').textContent = 'Could not save changes. ' + e.message
      if (payload.action === 'favorite' && !payload.migrate && pendingPreferences === 1) {
        pendingPreferences--
        try {
          await syncDemo()
        } finally {
          pendingPreferences++
        }
        $('status').textContent = 'Favorite could not be saved. Please try again.'
      }
    } finally {
      pendingPreferences--
    }
  })
}
function saveSearch() {
  const c = criteria()
  if (shared) return queuePreference({ action: 'saveSearch', ...c })
  if (data.searches.some(({ id, ...v }) => JSON.stringify(v) === JSON.stringify(c))) {
    $('status').textContent = 'Search already saved.'
    return
  }
  data.searches.unshift({ id: Date.now(), ...c })
  if (!persist()) {
    data.searches.shift()
    return
  }
  render()
  $('status').textContent = 'Search saved.'
}
function showSearches() {
  openPanel('Saved searches', '<div id="searchList"></div>')
  const list = $('searchList')
  if (!data.searches.length) list.textContent = 'No saved searches yet.'
  for (const c of data.searches) {
    const row = document.createElement('div')
    row.className = 'searchRow'
    const go = document.createElement('button'),
      remove = document.createElement('button')
    go.textContent = [...termsFor(c), c.sort].join(' · ')
    go.onclick = () => loadSearch(c)
    remove.textContent = 'Remove'
    remove.onclick = () => {
      if (shared) return queuePreference({ action: 'removeSearch', id: c.id })
      data.searches = data.searches.filter((x) => x.id !== c.id)
      persist()
      render()
      showSearches()
    }
    row.append(go, remove)
    list.append(row)
  }
}
function discovery(offers, count) {
  const area = $('discovery')
  area.replaceChildren()
  if (offers) return
  const c = criteria()
  const n = [city, min, max, intent, condition, delivery].filter(Boolean).length
  $('filter').textContent = n ? 'Filters (' + n + ')' : 'Filters'
  area.innerHTML =
    '<small>' +
    count +
    (count === 1 ? ' item' : ' items') +
    '</small><select id="ordering" aria-label="Sort listings">' +
    options(['Newest', 'Lowest price', 'Highest price']) +
    '</select>'
  $('ordering').value = sort
  $('ordering').onchange = (e) => {
    sort = e.target.value
    reset()
    $('ordering').focus()
  }
  if (view === 'Explore items' && termsFor(c).length)
    area.insertAdjacentHTML('beforeend', '<button onclick="saveSearch()">Save search</button>')
  if (data.searches.length)
    area.insertAdjacentHTML(
      'beforeend',
      '<button onclick="showSearches()">Saved searches (' + data.searches.length + ')</button>',
    )
  if (n || cat || c.q) {
    const chips = document.createElement('div')
    chips.className = 'criteria'
    for (const k of ['city', 'min', 'max', 'intent', 'condition', 'delivery']) {
      if (!c[k]) continue
      const button = document.createElement('button')
      button.className = 'outline'
      button.textContent =
        (k === 'min' ? 'From ' + money(min) : k === 'max' ? 'Up to ' + money(max) : c[k]) + ' ×'
      button.onclick = () => {
        const original = view
        loadSearch({ ...c, [k]: '' })
        view = original
        render()
      }
      chips.append(button)
    }
    chips.insertAdjacentHTML('beforeend', '<button onclick="clearFilters()">Clear all</button>')
    area.append(chips)
  }
}
function filters() {
  openPanel(
    'Filter items',
    `<form id="filterForm">
 <label>I want to<select name="intent"><option value="">Buy or exchange</option>${options(['Buy', 'Exchange'])}</select></label>
 <label>City<input name="city" maxlength="40" placeholder="Any city" list="cities"></label>
 <datalist id="cities">${options([
   ...new Set(
     all()
       .filter((x) => !sold(x.id))
       .map((x) => escapeText(x.city)),
   ),
 ])}</datalist>
 <div class="row"><label>Min price (₹)<input name="min" type="number" min="0" max="1000000" placeholder="0"></label>
 <label>Max price (₹)<input name="max" type="number" min="0" max="1000000" placeholder="Any"></label></div>
 <small>Price limits exclude listings offered only for exchange.</small>
 <label>Condition<select name="condition"><option value="">Any condition</option>${options(['Like new', 'Good', 'Fair'])}</select></label>
 <label>Delivery<select name="delivery"><option value="">Any method</option>${options(['Shipping', 'Pickup'])}</select></label>
 <button class="primary">Apply filters</button><button type="button" onclick="modal.close();clearFilters()">Clear all</button></form>`,
  )
  const form = $('filterForm'),
    current = criteria()
  for (const k of ['city', 'min', 'max', 'intent', 'delivery', 'condition'])
    form.elements[k].value = current[k]
  form.oninput = () => form.elements.max.setCustomValidity('')
  form.onsubmit = (e) => {
    e.preventDefault()
    const c = Object.fromEntries(new FormData(form))
    if (c.min && c.max && Number(c.min) > Number(c.max)) {
      form.elements.max.setCustomValidity('Maximum must be at least the minimum.')
      return form.reportValidity()
    }
    city = c.city.trim()
    min = c.min ? String(Number(c.min)) : ''
    max = c.max ? String(Number(c.max)) : ''
    ;({ intent, condition, delivery } = c)
    modal.close()
    reset()
  }
}
