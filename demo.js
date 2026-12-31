let mutual = []
let hiddenItems = new Set(),
  reports = [],
  activityType = 'All',
  recent = []
let reviews = []
let city = '',
  min = '',
  max = '',
  sort = 'Newest',
  pendingPreferences = 0,
  preferenceQueue = Promise.resolve()
data.searches ??= []
const shared = online
let user = '',
  profileCity = '',
  catalog = []
let seq = 0
async function syncDemo(payload, back = null) {
  const ticket = ++seq
  try {
    const response = await marketFetch('/api', {
      method: payload ? 'POST' : 'GET',
      headers: { 'X-Barter': '1', 'X-Profile': user },
      body: payload ? JSON.stringify(payload) : undefined,
    })
    if (ticket !== seq) return
    if (response.status === 401) {
      if (user) return location.reload()
      return accountScreen()
    }
    if (!response.ok) {
      alert(await response.text())
      modal.close()
      if (payload) return syncDemo()
      return
    }
    const state = await response.json()
    if (ticket !== seq) return
    if (user && user !== state.profile.username) return location.reload()
    user = state.profile.username
    profileCity = state.profile.city
    hiddenItems = new Set(state.hidden || [])
    reports = state.reports || []
    mutual = state.mutual || []
    recent = JSON.parse(localStorage.getItem('recent-' + user) || '[]')
    savedKey = 'account-saved-' + user
    if (!pendingPreferences) {
      data.saved = state.saved || []
      data.searches = state.searches || []
      const old = JSON.parse(localStorage.getItem(savedKey) || '[]')
      if (old.length) {
        const missing = old.filter(
          (id) => !data.saved.includes(id) && state.items.some((x) => x.id === id && !x.taken),
        )
        if (!missing.length) localStorage.removeItem(savedKey)
        else
          for (const id of missing)
            queuePreference({ action: 'favorite', id, on: true, migrate: true })
      }
    }
    $('profile').textContent = '@' + user
    document.querySelector('header').hidden = false
    document.querySelector('.toolbar').style.display = ''
    catalog = state.items.map((x) => ({ ...sample[x.id], ...x, mine: x.owner === user }))
    data.mine = catalog.filter((x) => x.mine && !x.taken)
    reviews = state.reviews || []
    data.offers = state.offers
    if (view !== 'Offers') pollAlerts()
    if (!catalog.length && view === 'Explore items')
      $('status').textContent = 'List the first item in this marketplace.'
    if (payload) {
      modal.close()
      if (['hide', 'restore', 'report'].includes(payload.action)) {
        render()
        $('status').textContent =
          payload.action === 'report'
            ? 'Report saved for local review. Listing hidden.'
            : payload.action === 'hide'
              ? 'Listing hidden. Restore it from your dashboard.'
              : 'Listing restored.'
      } else if (back !== null) {
        render()
        offer(back)
      } else page(['list', 'edit', 'unlist'].includes(payload.action) ? 'My items' : 'Offers')
     } else render()
  } catch (e) {
    $('status').textContent = 'Server unavailable. Refresh to retry.'
  }
}
if (shared) {
  document.querySelector('footer').textContent =
    window.hostedBeta ? 'Shared beta. Use test data only. Payments are simulated.' : 'Local accounts on this computer. Payments are simulated.'
  document.querySelector('header').hidden = true
  document.querySelector('.toolbar').style.display = 'none'
  document
    .querySelector('.logo')
    .insertAdjacentHTML('afterend', '<button id="profile" onclick="accountScreen()"></button>')
  $('profile').title = 'My dashboard'
  $('profile').onclick = () => {
    page('Dashboard')
    syncDemo()
  }
  window.addEventListener('focus', () => {
    if (user && !modal.open) syncDemo()
  })
  syncDemo()
} else {
  const bar=document.createElement('aside')
  bar.id='previewBar'
  bar.innerHTML='<span><b>Interactive demo</b> · Changes stay in this browser.</span><button id="trySwap">Try a swap</button><button id="resetDemo">Reset demo</button><a href="https://github.com/jishnu-vn/barter" target="_blank" rel="noopener">Source code ↗</a>'
  if (window.barterBetaAvailable) bar.insertAdjacentHTML('beforeend', '<a href="/live.html">Shared beta &rarr;</a>')
  document.querySelector('main').prepend(bar)
  $('trySwap').onclick=()=>{
    const x=sample.find(item=>canSwap(item)&&!sold(item.id))
    if(!x)return openPanel('All sample items sold','Reset the demo to try another swap.')
    if(!data.mine.some(item=>item.id===99)){
      data.mine.push({...sample[6],mine:true,id:99,name:'My reading lamp',mode:'Exchange only',price:0,delivery:'Both'})
      if(!persist()){data.mine.pop();return}
    }
    offer(x.id,{give:99,payer:'You pay',amount:500,method:methods(x)[0]})
  }
  $('resetDemo').onclick=()=>{
    if(confirm('Remove your demo listings, offers, saved items and searches from this browser?')){
      localStorage.removeItem('barter-v1')
      location.reload()
    }
  }
  render()
}
if (shared) setInterval(() => pollAlerts(), window.hostedBeta ? 30000 : 5000)
