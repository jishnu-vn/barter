const items = [
  [
    'Studio headphones',
    'Electronics',
    'f4c766',
    '<path d="M70 151V98a60 60 0 01120 0v53" stroke="#24252a" stroke-width="15" fill="none"/><rect x="60" y="99" width="44" height="73" rx="19"/><rect x="156" y="99" width="44" height="73" rx="19"/><path stroke="#67696b" stroke-width="6" d="M88 108v54m84-54v54"/>',
  ],
  [
    '35mm film camera',
    'Cameras',
    'c5dad3',
    '<rect x="42" y="56" width="176" height="108" rx="10"/><path fill="#eeeae1" d="M42 90V60h176v30"/><rect x="58" y="48" width="24" height="10"/><circle cx="142" cy="113" r="47" stroke="#929493" stroke-width="6"/><circle cx="142" cy="113" r="28" fill="#394750"/><circle cx="132" cy="103" r="9" fill="#758e91"/><rect x="183" y="67" width="24" height="15"/>',
  ],
  [
    'Oak lounge chair',
    'Home',
    'ebdaca',
    '<path stroke="#805337" stroke-width="10" d="M76 94l-9 90m110-90 14 90M67 75h122"/><rect x="69" y="27" width="122" height="78" rx="24" fill="#b75b37"/><rect x="53" y="100" width="154" height="38" rx="16" fill="#cf7044"/>',
  ],
  [
    'City bicycle',
    'Sports',
    'cdd9ed',
    '<g fill="none" stroke="#222" stroke-width="7"><circle cx="59" cy="132" r="43"/><circle cx="201" cy="132" r="43"/><path stroke="#c84621" d="M59 132l39-60h74l-56 60H59m57 0L90 49m111 83-39-90"/><path d="M72 48h36m51-6h24"/></g>',
  ],
  [
    'Canvas daypack',
    'Fashion',
    'e2dbc1',
    '<rect x="108" y="20" width="44" height="42" rx="15" fill="none" stroke="#313e32" stroke-width="8"/><rect x="64" y="35" width="132" height="145" rx="36" fill="#465846"/><rect x="78" y="106" width="104" height="60" rx="11" fill="#64765b"/><path stroke="#233" stroke-width="4" d="M83 119h94"/><rect x="116" y="62" width="28" height="24" fill="#d19960"/>',
  ],
  [
    'Portable speaker',
    'Electronics',
    'e7c7c0',
    '<rect x="37" y="52" width="186" height="104" rx="24"/><circle cx="91" cy="104" r="39" fill="#37383b"/><circle cx="91" cy="104" r="22"/><circle cx="178" cy="104" r="26" fill="#46474c"/><circle cx="178" cy="104" r="14"/>',
  ],
  [
    'Table lamp',
    'Home',
    'c9d6ba',
    '<path stroke="#594332" stroke-width="10" d="M130 88v80"/><ellipse cx="130" cy="166" rx="49" ry="9"/><path fill="#fff4d6" d="M53 108a77 77 0 01154 0Z"/>',
  ],
  [
    'Tennis racket',
    'Sports',
    'ddd5eb',
    '<g transform="rotate(37 130 100)"><ellipse cx="130" cy="74" rx="41" ry="59" fill="#f9f5ee" stroke="#285945" stroke-width="8"/><path stroke="#222" stroke-width="13" d="M130 132v62"/></g><circle fill="#d6ed56" cx="196" cy="148" r="19"/>',
  ],
]
function svg(i) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="260" height="200" viewBox="0 0 260 200"><rect width="260" height="200" fill="#' +
    items[i][2] +
    '"/><ellipse cx="130" cy="182" rx="78" ry="6" opacity=".09"/><g fill="#242528">' +
    items[i][3] +
    '</g></svg>'
  )
}
const $ = (id) => document.getElementById(id),
  modal = $('modal'),
  content = $('content')
const escapeText = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const categories = ['All items', ...new Set(items.map((i) => i[1]))]
document.querySelector('.bar').insertAdjacentHTML('beforeend', themeSelect())
applyTheme()
const online = window.barterServer === true || location.origin === 'http://127.0.0.1:4173'
let savedKey = ''
const data = online
  ? { mine: [], offers: [], saved: [] }
  : JSON.parse(localStorage.getItem('barter-v1') || '{"saved":[],"mine":[],"offers":[]}')
const sample = items.map(([name, cat], i) => ({
  id: i,
  name,
  cat,
  city: i % 2 ? 'Chennai' : 'Trichy',
  condition: i % 2 ? 'Good' : 'Like new',
  delivery: ['Both', 'Shipping', 'Pickup'][i % 3],
  img: 'data:image/svg+xml,' + encodeURIComponent(svg(i)),
}))
const all = () => (shared ? catalog : [...data.mine, ...sample]),
  find = (id) => all().find((x) => x.id === id)
let view = 'Explore items',
  cat = 0,
  delivery = '',
  condition = '',
  swipe = false,
  historyIds = []
function persist() {
  try {
    if (shared) return true
    localStorage.setItem('barter-v1', JSON.stringify(data))
    return true
  } catch {
    alert('Storage is full. Try a smaller image.')
    return false
  }
}
function openPanel(title, html) {
  $('titleText').textContent = title
  content.innerHTML = html
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
function page(v) {
  if (v === 'Offers') activityType = 'All'
  view = v
  swipe = false
  clearFilters()
}
function home() {
  page('Explore items')
}
function clearFilters() {
  city = min = max = ''
  sort = 'Newest'
  cat = 0
  intent = delivery = condition = $('search').value = ''
  reset()
}
function reset() {
  historyIds = []
  render()
}
function toggleMode() {
  swipe = !swipe
  reset()
}
$('search').oninput = () => {
  if (['Offers', 'Dashboard'].includes(view)) view = 'Explore items'
  reset()
}
function matches() {
  let q = $('search').value.trim().toLowerCase()
  const result = all().filter(
    (x) =>
      !hiddenItems.has(x.id) &&
      within(x) &&
      !sold(x.id) &&
      (!intent || (intent === 'Buy' ? canBuy(x) : canSwap(x))) &&
      (view !== 'Saved' || data.saved.includes(x.id)) &&
      (view !== 'My items' || x.mine) &&
      (!cat || x.cat === categories[cat]) &&
      (!condition || x.condition === condition) &&
      (!delivery || x.delivery === 'Both' || x.delivery === delivery) &&
      [x.name, x.city, x.cat, x.description || ''].join(' ').toLowerCase().includes(q) &&
      !historyIds.some((h) => h.id === x.id),
  )
  return ordered(result)
}
function save(id) {
  if (shared) queuePreference({ action: 'favorite', id, on: !data.saved.includes(id) })
  data.saved = data.saved.includes(id) ? data.saved.filter((n) => n !== id) : [...data.saved, id]
  persist()
  render()
}
function card(x) {
  let liked = data.saved.includes(x.id)
  return `<article class="touch"><button class="card" onclick="detail(${x.id})"><img loading="lazy" alt="" src="${x.img}">${escapeText(x.name)}<small><b style="color:var(--accent);font-size:15px">${terms(x)}</b><br>${x.condition} · ${escapeText(x.city)}<br>${x.delivery === 'Both' ? 'Pickup or shipping' : x.delivery}</small></button><button class="heart" aria-label="Save ${escapeText(x.name)}" aria-pressed="${liked}" onclick="save(${x.id})">${liked ? '♥' : '♡'}</button></article>`
}
function render() {
  if (shared && !user) return
  if (view === 'Dashboard') return dashboard()
  let offers = view === 'Offers',
    list = matches(),
    r = $('results')
  $('heading').textContent = view === 'Offers' ? 'Activity' : view
  $('cats').innerHTML = offers
    ? ''
    : categories
        .map(
          (c, i) =>
            `<button class="${cat === i ? 'active' : ''}" onclick="cat=${i};reset()">${c}</button>`,
        )
        .join('')
  $('filter').hidden = offers
  $('mode').hidden = offers || view === 'My items'
  discovery(offers, list.length)
  $('mode').textContent = swipe ? 'Grid' : 'Swipe'
  $('status').textContent = swipe ? 'Swipe right to save or left to skip. No offer is sent.' : ''
  r.className = offers ? '' : swipe ? 'deck' : 'grid'
  if (shared && !catalog.length && !offers) {
    r.className = ''
    r.innerHTML =
      '<h2>No listings yet</h2><p>Start the marketplace with something you want to sell or exchange.</p><button class="primary" onclick="listItem()">List an item</button>'
    return
  }
  if (offers && shared) return activityPage(r)
  if (offers) {
    r.innerHTML =
      (shared ? '<div id=updates></div>' : '') +
      (shared ? '<button class="outline" onclick="syncDemo()">Refresh activity</button>' : '') +
      (data.offers.map(shared ? dealView : activity).join('') ||
        '<p>No purchases or offers yet.</p>')
    if (shared) pollAlerts(true)
    return
  }
  r.innerHTML = list.length
    ? swipe
      ? card(list[0])
      : list.map(card).join('')
    : '<div><p>' +
      (historyIds.length
        ? 'You’ve reached the end.'
        : view === 'Saved' && !data.saved.length
          ? 'Tap a heart to save an item.'
          : view === 'My items' && !data.mine.length
            ? 'List your first item to start trading.'
            : 'No matching items.') +
      '</p><button class="outline" onclick="home()">Explore all items</button></div>'
  if (swipe) {
    r.innerHTML +=
      '<div class="row"><button onclick="undo()">Undo</button>' +
      (list.length
        ? '<button class="outline" onclick="advance(false)">Skip</button><button class="primary" onclick="advance(true)">Save</button>'
        : '') +
      '</div>'
    let a = r.querySelector('article'),
      start
    if (a) {
      a.ontouchstart = (e) => (start = e.touches[0].clientX)
      a.ontouchend = (e) => {
        let d = e.changedTouches[0].clientX - start
        if (Math.abs(d) > 65) advance(d > 0)
      }
    }
  }
}
function advance(like) {
  let x = matches()[0]
  if (!x) return
  let added = like && !data.saved.includes(x.id)
  historyIds.push({ id: x.id, added })
  if (added) save(x.id)
  else render()
}
function undo() {
  let h = historyIds.pop()
  if (h?.added && data.saved.includes(h.id)) save(h.id)
  else render()
}
function options(arr) {
  return arr.map((s) => '<option>' + s + '</option>').join('')
}

const modes = ['Exchange only', 'Sell only', 'Sell or exchange']
sample.forEach((x, i) => {
  x.mode = [modes[2], modes[1], modes[0]][i % 3]
  x.price = [3200, 4500, 0, 6200, 900, 0, 1100, 1800][i]
})
const money = (n) => '₹' + Number(n).toLocaleString('en-IN')
const sold = (id) =>
  shared ? !!find(id)?.taken : data.offers.some((o) => o.id === id && o.kind === 'purchase')
const canBuy = (x) => x.mode !== modes[0] && Number(x.price) > 0
const canSwap = (x) => x.mode !== modes[1]
const terms = (x) =>
  canBuy(x) ? money(x.price) + (canSwap(x) ? ' or exchange' : ' · Buy only') : 'Exchange only'
let intent = ''

function marketFetch(path, options) {
  return fetch(window.hostedBeta ? '/api/market?route=' + encodeURIComponent(path) : path, options)
}
