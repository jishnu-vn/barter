function thumbnails(container, photos, select) {
  container.replaceChildren()
  photos.forEach((url, index) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.setAttribute('aria-label', 'Photo ' + (index + 1))
    button.setAttribute('aria-pressed', String(index === 0))
    const image = new Image()
    image.src = url
    image.alt = ''
    button.append(image)
    button.onclick = () => {
      for (const b of container.children) b.setAttribute('aria-pressed', String(b === button))
      select(index)
    }
    container.append(button)
  })
}

function setupPhotos(back) {
  const form = $('listing'),
    picker = $('photo'),
    submit = form.querySelector('.primary')
  let photos = [],
    cover = 0,
    revision = 0
  picker.onchange = async () => {
    const current = ++revision,
      files = Array.from(picker.files)
    photos = []
    cover = 0
    $('previews').replaceChildren()
    submit.disabled = true
    $('photoError').textContent = ''
    try {
      if (!files.length || files.length > 5) throw Error('Choose one to five photos.')
      if (window.hostedBeta && files.reduce((sum, f) => sum + f.size, 0) > 2000000)
        throw Error('Choose up to 2 MB of photos in total for the shared beta.')
      const images = await Promise.all(
        files.map(async (file) => {
          if (file.size > 1000000 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
            throw Error('Use JPG, PNG or WebP files up to 1 MB each.')
          const url = await new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(reader.result)
            reader.onerror = () => reject(Error('Could not read photo.'))
            reader.readAsDataURL(file)
          })
          const img = new Image()
          img.src = url
          await img.decode()
          return url
        }),
      )
      if (current !== revision || !form.isConnected) return
      photos = images
      thumbnails($('previews'), photos, (i) => (cover = i))
      submit.disabled = false
    } catch (e) {
      if (current === revision && form.isConnected) $('photoError').textContent = e.message
    }
  }
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (!photos.length || submit.disabled) return
    const obj = {
      ...Object.fromEntries(new FormData(form)),
      img: photos[cover],
      extras: photos.filter((_, i) => i !== cover),
    }
    if (shared) {
      submit.disabled = true
      try {
        await syncDemo({ ...obj, action: 'list' }, back)
      } finally {
        submit.disabled = false
      }
      return
    }
    data.mine.unshift({ ...obj, id: Date.now(), mine: true })
    if (!persist()) {
      data.mine.shift()
      return
    }
    if (back !== null) offer(back)
    else {
      modal.close()
      page('My items')
    }
  }
}

function sellerItems(x) {
  return all().filter(
    (item) => item.owner === x.owner && !hiddenItems.has(item.id) && !sold(item.id),
  )
}
function sellerPage(x) {
  const listings = sellerItems(x)
  openPanel(
    '@' + x.owner,
    reputation(x.owner, true) +
      '<p>' +
      listings.length +
      ' active listing' +
      (listings.length === 1 ? '' : 's') +
      '</p><div class="sellerGrid">' +
      listings.map(card).join('') +
      '</div>',
  )
  content.querySelectorAll('.heart').forEach((button, i) => {
    button.onclick = () => {
      save(listings[i].id)
      sellerPage(x)
    }
  })
}
async function showListing(x, actions) {
  const handover = x.delivery === 'Both' ? 'Pickup or shipping' : x.delivery
  openPanel(
    x.name,
    `
  <img class="heroPhoto" id="mainPhoto" alt="">
  <div class="thumbs" id="photos"></div>
  <strong style="font-size:21px;color:var(--accent)">${terms(x)}</strong>
  <p>${escapeText(x.cat)} · ${escapeText(x.condition)} · ${escapeText(x.city)}<br>${handover}</p>
  ${x.wanted ? '<small>Interested in ' + escapeText(x.wanted) + ' · Other offers welcome</small>' : ''}
  <p class="description">${escapeText(x.description || '')}</p>
  ${x.owner ? '<button class="seller" id="seller">' + reputation(x.owner, false) + 'View @' + escapeText(x.owner) + '’s listings →</button>' : ''}
  <div class="dealActions">${x.mine ? (shared ? ownerButtons(x.id) : 'Your listing') : actions}</div>`,
  )
  const img = $('mainPhoto'),
    strip = $('photos')
  if (shared && !x.mine) listingActions(x)
  img.src = x.img
  img.alt = x.name
  if (x.owner) $('seller').onclick = () => sellerPage(x)
  if (!(x.photoCount > 1 || x.extras?.length)) return
  strip.textContent = 'Loading photos…'
  try {
    let extras = x.extras
    if (shared) {
      const res = await marketFetch('/gallery/' + x.id)
      if (!res.ok) throw Error()
      extras = await res.json()
    }
    if (!strip.isConnected) return
    const photos = [x.img, ...extras]
    thumbnails(strip, photos, (i) => {
      img.src = photos[i]
      img.alt = x.name + ' ' + (i + 1) + ' of ' + photos.length
    })
  } catch {
    strip.textContent = 'Additional photos unavailable. Reopen to retry.'
  }
}

function ownerButtons(id) {
  return (
    '<button class="primary" onclick="editListing(' +
    id +
    ')">Edit listing</button><button class="outline" onclick="unlist(' +
    id +
    ')">Withdraw listing</button>'
  )
}
function unlist(id) {
  if (
    confirm(
      'Withdraw this listing and close all pending offers involving it? This cannot be undone.',
    )
  )
    syncDemo({ action: 'unlist', id })
}
function editListing(id) {
  const x = find(id)
  openPanel(
    'Edit listing',
    `<form id="editListing">
 <label>Item name<input name="name" maxlength="65" required></label>
 ${canBuy(x) ? '<label>Price in rupees<input type="number" name="price" min="1" max="1000000" required></label>' : ''}
 ${canSwap(x) ? preferredField() : ''}<label>Description<textarea name="description" rows="5" maxlength="1200"></textarea></label>
 <p>Saving changes closes pending offers for this item. People can send new offers after the update.</p>
 <button class="primary">Save changes</button><button type="button" onclick="detail(${id})">Cancel</button></form>`,
  )
  const form = $('editListing'),
    fields = form.elements
  if (fields.wanted) fields.wanted.value = x.wanted || ''
  fields.name.value = x.name
  fields.description.value = x.description || ''
  if (fields.price) fields.price.value = x.price
  form.onsubmit = (e) => {
    e.preventDefault()
    const name = fields.name.value.trim(),
      description = fields.description.value.trim(),
      price = Number(fields.price?.value || 0)
    if (!name) return
    const wanted = fields.wanted?.value || ''
    if (
      wanted === (x.wanted || '') &&
      name === x.name &&
      description === (x.description || '') &&
      price === Number(x.price || 0)
    )
      return detail(id)
    syncDemo({ action: 'edit', id, name, description, price, wanted })
  }
}

function preferredField() {
  return (
    '<label id="wantedLabel">Preferred exchange category<select id="wanted" name="wanted"><option value="">Open to anything</option>' +
    options(categories.slice(1)) +
    '</select><small>Helps find mutual matches. Other offers are still welcome.</small></label>'
  )
}
function matchSection() {
  if (!mutual.length) return ''
  const rows = mutual.map(({ id, give, method }) => {
    const x = find(id),
      mine = find(give)
    return `<button class="taskRow" onclick="reviewMatch(${id},${give},'${method}')">
   <span>${escapeText(mine.name)} for ${escapeText(x.name)}<small>@${escapeText(x.owner)} wants ${escapeText(x.wanted)} · You want ${escapeText(mine.wanted)}</small></span>
   <span>${method} · Review →</span></button>`
  })
  return '<div class="sectionHead"><h2>Mutual matches</h2></div>' + rows.join('')
}
function reviewMatch(id, give, method) {
  offer(id, { give, method, payer: 'Even swap', amount: 0 })
}
