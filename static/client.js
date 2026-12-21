const $ = (id) => document.getElementById(id),
  tg = window.Telegram?.WebApp
tg?.ready()
tg?.expand()
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const cats = ['☕ Кафе', '🍕 Еда', '🌿 Прогулки', '🎨 Творчество', '🎬 Досуг', '✨ Другое']
$('kind').innerHTML = cats
  .map((c) => '<option value="' + c + '">' + c.slice(c.indexOf(' ') + 1) + '</option>')
  .join('')
$('category').innerHTML = '<option value="">Все места</option>' + $('kind').innerHTML
const map = L.map('map', { attributionControl: false }).setView([53.9, 27.56], 13),
  pins = L.layerGroup().addTo(map)
L.control.attribution({ prefix: false }).addTo(map)
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '© <a href="https://osm.org/copyright">OpenStreetMap</a>',
}).addTo(map)
let db = { places: [] },
  tab = 0,
  origin,
  mode = '',
  item = {},
  pos,
  shown = [],
  timer,
  skipped = new Set()
function toast(t) {
  $('toast').textContent = t
  clearTimeout(timer)
  timer = setTimeout(() => ($('toast').textContent = ''), 4000)
}
async function api(action, p = {}) {
  const r = await fetch('/' + action, {
    method: 'POST',
    headers: {
      'X-Demo': sessionStorage.getItem('profile') || 'demo',
      'Content-Type': 'application/json',
      'X-Telegram': tg?.initData || '',
    },
    body: JSON.stringify(p),
  })
  const d = await r.json()
  if (!r.ok) throw Error(d.error || 'Ошибка запроса')
  return d
}
window.onunhandledrejection = (e) => toast(e.reason.message)
const dist = (p) => (origin ? map.distance(origin, p) : 0)
const main = document.querySelector('main')
let listing = false
const paths = [
  'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
  'M12 21S2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-10 13-10 13z',
  'M8 12l3 3 6-7M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  'M3 13l4-9h10l4 9v7H3zM3 13h5l2 3h4l2-3h5',
]
function icon(path) {
  return (
    '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    path +
    '"/></svg>'
  )
}
const symbols = [
  'M3 9h14v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6zM17 10h2a3 3 0 0 1 0 6h-2M7 3v2m6-2v2',
  'M4 3v6a3 3 0 0 0 6 0V3M7 3v18m12 0V3q-5 4-5 11h5',
  'M12 22v-8M12 18l-3-3M12 15l3-3M8 18q-8-1-3-8-1-4 3-5 4-7 8 0 4 1 3 5 5 7-3 8',
  'M4 16 17 3q4-2 4 3L8 20l-6 2zM13 7l4 4M4 16l4 4',
  'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM15 5v2m0 4v2m0 4v2',
  'M12 2l2.8 7.2L22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8z',
]
const colors = ['#bd4a2d', '#ae374a', '#237353', '#7451a0', '#275c99', '#83571f']
const plus = icon('M5 12h14M12 5v14')
const arrow = icon('m9 6 6 6-6 6')
const nameOf = (p) => esc(p.category?.split(' ').slice(1).join(' ') || 'Черновик')
$('gps').innerHTML = icon('M3 10 21 3l-7 18-3-8z')
$('point').innerHTML = icon(
  'M12 22S4 14 4 9a8 8 0 0 1 16 0c0 5-8 13-8 13zM15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
)
$('pick').insertAdjacentHTML('afterbegin', $('point').innerHTML)
$('random').insertAdjacentHTML(
  'afterbegin',
  icon('M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3M14 9q2-3 4-3h3m-3-3 3 3-3 3'),
)
$('photo').onchange = () => {
  $('fileName').textContent = $('photo').files[0]?.name || 'Добавить фото'
}
function layout() {
  $('grip').hidden = tab === 3
  $('grip').setAttribute('aria-label', listing ? 'Свернуть список' : 'Развернуть список')
  main.classList.toggle('list', listing || tab === 3)
  main.classList.toggle('drafts', tab === 3)
  main.classList.toggle('picking', !!mode)
  $('switch').innerHTML = listing
    ? icon(paths[0]) + 'Карта'
    : icon('M8 5h13M8 12h13M8 19h13M3 5h.3M3 12h.3M3 19h.3') + 'Список'
  $('switch').setAttribute('aria-label', listing ? 'Показать карту' : 'Показать список')
  map.invalidateSize({ debounceMoveend: true })
}
function fit() {
  if (shown.length && tab !== 3)
    map.fitBounds(
      shown.map((p) => [p.lat, p.lng]),
      { maxZoom: 15, paddingTopLeft: [32, 150], paddingBottomRight: [65, 42], animate: false },
    )
}
$('switch').onclick = () => {
  listing = !listing
  layout()
  if (!listing) fit()
}
new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true })).observe($('map'))
function keyboard() {
  const v = window.visualViewport
  if (!v) return
  document.documentElement.style.setProperty('--keyboard', Math.max(145, v.height - 10) + 'px')
  document.documentElement.style.setProperty(
    '--offset',
    Math.max(0, innerHeight - v.height - v.offsetTop) + 'px',
  )
  if (document.activeElement?.closest('dialog'))
    document.activeElement.scrollIntoView({ block: 'nearest' })
}
window.visualViewport?.addEventListener('resize', keyboard)
keyboard()
const groups = L.layerGroup().addTo(map)
function cluster() {
  groups.clearLayers()
  const buckets = []
  for (const m of markers.values()) {
    const xy = map.project(m.getLatLng())
    const found = buckets.find((b) => b.xy.distanceTo(xy) < 48)
    if (found) found.members.push(m)
    else buckets.push({ xy, members: [m] })
  }
  for (const { members } of buckets) {
    if (members.length === 1) {
      members[0].addTo(pins)
      continue
    }
    members.forEach((m) => pins.removeLayer(m))
    const bounds = L.latLngBounds(members.map((m) => m.getLatLng()))
    L.marker(bounds.getCenter(), {
      icon: L.divIcon({ className: 'groupPin', html: String(members.length), iconSize: [46, 46] }),
    })
      .on('click', () => {
        if (mode) return
        if (map.getZoom() >= map.getMaxZoom() || bounds.getNorthEast().equals(bounds.getSouthWest())) {
          const choices = shown.filter((p) => members.includes(markers.get(p.id)))
          const d = $('detail')
          d.innerHTML = '<div class="row"><h2>В этой точке</h2><button class="close">✕</button></div>'
          d.querySelector('button').onclick = () => d.close()
          choices.forEach((p) => {
            const b = document.createElement('button')
            b.textContent = p.name
            b.className = 'choice'
            b.onclick = () => {
              d.close()
              detail(p)
            }
            d.append(b)
          })
          d.showModal()
        } else map.setView(bounds.getCenter(), Math.min(map.getZoom() + 2, map.getMaxZoom()))
      })
      .addTo(groups)
  }
}
map.on('zoomend', cluster)
const markers = new Map()
const cards = $('cards')
let scrollTimer
function focusPlace(p) {
  if (!p || p.draft || mode || !$('map').clientWidth) return
  markers.forEach((marker, id) => {
    const current = id === p.id
    marker.setZIndexOffset(current ? 1000 : 0)
    marker.getElement()?.classList.toggle('selected', current)
  })
  if (markers.has(p.id) && !pins.hasLayer(markers.get(p.id))) map.setView(p, 17, { animate: false })
  map.panTo(p, { animate: !matchMedia('(prefers-reduced-motion: reduce)').matches, duration: 0.25 })
}
cards.addEventListener('scroll', () => {
  clearTimeout(scrollTimer)
  if (cards.scrollWidth <= cards.clientWidth) return
  scrollTimer = setTimeout(() => {
    const step = cards.children[1]?.offsetLeft - cards.children[0]?.offsetLeft
    if (step > 0) focusPlace(shown[Math.round(cards.scrollLeft / step)])
  }, 100)
})
function render() {
  clearTimeout(scrollTimer)
  markers.clear()
  groups.clearLayers()
  pins.clearLayers()
  if (origin) L.circleMarker(origin, { radius: 9, fillOpacity: 1 }).addTo(pins)
  const drafts = db.places.filter((p) => p.draft).length
  const tabs = $('tabs')
  tabs.replaceChildren()
  const labels = ['Карта', 'Хотим оба', 'Были', 'Разобрать']
  labels.forEach((name, i) => {
    if (i === 2) {
      const add = document.createElement('button')
      add.className = 'create'
      add.setAttribute('aria-label', 'Добавить место')
      add.innerHTML = icon('M5 12h14M12 5v14')
      add.onclick = () => edit()
      tabs.append(add)
    }
    const b = document.createElement('button')
    b.innerHTML = icon(paths[i]) + name + (i === 3 && drafts ? '<sup>' + drafts + '</sup>' : '')
    b.className = i === tab ? 'on' : ''
    b.setAttribute('aria-pressed', String(i === tab))
    b.onclick = () => {
      tab = i
      $('category').value = $('filter').value = ''
      listing = i !== 0
      render()
      $('cards').scrollTop = 0
      if (!listing || $('map').clientWidth) fit()
    }
    tabs.append(b)
  })
  layout()
  const chips = $('chips')
  chips.replaceChildren()
  function chip(label, active, action) {
    const b = document.createElement('button')
    b.textContent = label
    b.setAttribute('aria-pressed', String(active))
    b.onclick = action
    chips.append(b)
  }
  chip(origin ? 'Сбросить точку' : 'Рядом', !!origin, () => {
    if (!origin) return $('gps').click()
    origin = null
    render()
    fit()
  })
  for (const [i, c] of cats.entries()) {
    const on = $('category').value === c
    chip(['Кафе', 'Поесть', 'Прогулки', 'Творчество', 'Досуг', 'Другое'][i], on, () => {
      $('category').value = on ? '' : c
      $('category').onchange()
    })
  }
  const names = [...new Set(db.places.map((p) => p.collection).filter(Boolean))]
  const shelf = $('shelf'),
    old = shelf.value
  $('known').replaceChildren(...names.map((n) => new Option(n, n)))
  shelf.replaceChildren(new Option('Все коллекции', ''), ...names.map((n) => new Option(n, n)))
  if (names.includes(old)) shelf.value = old
  shown = db.places.filter(
    (p) =>
      (!shelf.value || p.collection === shelf.value) &&
      (tab === 3
        ? p.draft
        : !p.draft && (tab === 2 ? p.visited : !p.visited && (tab === 0 || p.likes.length === 2))) &&
      (!$('category').value || p.category === $('category').value) &&
      [p.name, p.address, p.note].join(' ').toLowerCase().includes($('filter').value.toLowerCase()),
  )
  if (origin && tab !== 3) shown.sort((a, b) => dist(a) - dist(b))
  $('random').hidden = !shown.length || tab === 3
  $('cards').replaceChildren()
  const title =
    origin && tab !== 3 ? 'По расстоянию' : ['Наши места', 'Хотим оба', 'Уже были', 'Разобрать'][tab]
  $('count').innerHTML = title + '<span>' + shown.length + '</span>'
  $('count').parentElement.hidden = !shown.length
  if (!shown.length) {
    const filtered = shelf.value || $('category').value || $('filter').value
    const [heading, body, action] = filtered
      ? ['Ничего не нашли', 'Попробуйте другое название или категорию.', 'Сбросить поиск']
      : [
          ['Куда пойдём?', 'Сохраните первое место для вашей прогулки.', 'Добавить место'],
          [
            'Пока без совпадений',
            'Нажмите «Хочу» в карточке. Здесь появятся места, которые выбрали оба.',
            'К нашим местам',
          ],
          [
            'Здесь будут ваши прогулки',
            'После встречи нажмите «Мы были» в карточке места.',
            'К нашим местам',
          ],
          [
            'Всё разобрали',
            'Отправьте боту ссылку или адрес, чтобы сохранить их здесь.',
            'К нашим местам',
          ],
        ][tab]
    $('cards').innerHTML =
      '<div class="empty"><div><h2>' +
      heading +
      '</h2><p>' +
      body +
      '</p><button id="emptyAction">' +
      (!filtered && !tab ? plus : '') +
      action +
      '</button></div><img src="/cafe.svg" alt=""></div>'
    $('emptyAction').onclick = () => {
      if (filtered) {
        shelf.value = ''
        $('category').value = $('filter').value = ''
        render()
        fit()
      } else if (tab) $('tabs').firstChild.click()
      else edit()
    }
  }
  for (const p of shown) {
    const index = cats.indexOf(p.category),
      n = index < 0 ? 5 : index
    const symbol = icon(symbols[n]),
      tone = colors[n]
    if (!p.draft)
      markers.set(
        p.id,
        L.marker(p, {
          title: p.name,
          icon: L.divIcon({
            html: p.photo
              ? '<img class="portrait" src="' + esc(p.photo) + '" alt="">'
              : '<span style="--tone:' + tone + '">' + symbol + '</span>',
            className: 'pin',
            iconSize: [44, 44],
            iconAnchor: [22, 47],
          }),
        })
          .addTo(pins)
          .on('click', () => {
            if (!mode) detail(p)
          }),
      )
    const a = document.createElement('article')
    a.style.setProperty('--tone', tone)
    const distance = p.draft ? 0 : dist(p)
    const howFar =
      distance < 1000
        ? Math.round(distance) + ' м'
        : (distance / 1000).toFixed(1).replace('.', ',') + ' км'
    a.innerHTML =
      (p.photo
        ? '<img alt="" src="' + esc(p.photo) + '">'
        : '<span class="tile">' + symbol + '</span>') +
      '<div><small>' +
      nameOf(p) +
      (origin && !p.draft ? ' · ' + howFar + ' по прямой' : '') +
      '</small><b>' +
      esc(p.name || 'Уточнить адрес') +
      '</b><p>' +
      esc((p.address || p.note || '').slice(0, 95)) +
      '</p></div>' +
      arrow
    a.tabIndex = 0
    a.setAttribute('role', 'button')
    a.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        a.click()
      }
    }
    a.onclick = () => (p.draft ? edit(p) : detail(p))
    $('cards').append(a)
  }
  cluster()
}
async function load(first = false) {
  db = await api('list')
  $('profile').hidden = !db.demo
  $('profile').textContent =
    db.uid === 'demo' ? 'Демо · войти за второго' : 'Демо · вернуться в первый профиль'
  render()

  if (first) fit()
}
function detail(p) {
  focusPlace(p)
  const d = $('detail')
  const route =
    'https://yandex.ru/maps/?rtext=' +
    (origin ? [origin.lat, origin.lng].join(',') : '') +
    '~' +
    p.lat +
    ',' +
    p.lng +
    '&rtt='
  const liked = p.likes.includes(db.uid)
  d.innerHTML =
    '<div class="row"><small>' +
    nameOf(p) +
    ' · ' +
    (p.by === db.uid ? 'Добавлено мной' : 'Добавлено партнёром') +
    '</small><button class="close" id="close" aria-label="Закрыть">✕</button></div>' +
    (p.photo ? '<img class="cover" alt="" src="' + esc(p.photo) + '">' : '') +
    '<h2>' +
    esc(p.name) +
    '</h2><p class="address">' +
    esc(p.address) +
    (p.collection ? '<br>Коллекция · ' + esc(p.collection) : '') +
    '</p>' +
    (p.hours ? '<p>' + esc(p.hours) + '</p>' : '') +
    (p.price ? '<p>' + esc(p.price) + ' BYN на человека</p>' : '') +
    (p.plan && !p.visited ? '<p class="note">Встреча · ' + when(p.plan) + '</p>' : '') +
    (p.note ? '<p class="note">' + esc(p.note) + '</p>' : '') +
    ['menu', 'source', 'credit']
      .map((k, i) =>
        p[k]
          ? '<a target="_blank" rel="noopener noreferrer" href="' +
            esc(p[k]) +
            '">' +
            ['Меню', 'Источник', 'Автор и лицензия фото'][i] +
            ' ↗</a>'
          : '',
      )
      .join('') +
    '<div class="row tools"><button id="like" class="' +
    (liked ? 'liked' : '') +
    '" aria-pressed="' +
    liked +
    '">' +
    icon(paths[1]) +
    'Хочу</button><button id="visit">' +
    icon(paths[2]) +
    (p.visited ? 'Вернуть' : 'Мы были') +
    '</button><button id="change">' +
    icon(symbols[3]) +
    'Изменить</button></div>' +
    '<small>Маршрут в Яндекс Картах</small><div class="row"><select id="way" aria-label="Способ передвижения"><option value="pd">Пешком</option><option value="auto">На машине</option><option value="mt">Транспорт</option></select><button class="primary" id="go">Поехали ↗</button></div>'
  if (p.visited) {
    d.querySelector('.tools').insertAdjacentHTML(
      'beforebegin',
      '<button class="choice" id="memories">Воспоминания и фото ↗</button>',
    )
    $('memories').onclick = () => album(p)
    const ratings = p.ratings || {}
    const other = Object.keys(ratings).find((id) => id !== db.uid)
    d.querySelector('.tools').insertAdjacentHTML(
      'beforebegin',
      '<div id="stars"><small>Моя оценка' +
        (other ? ' · Партнёр ' + ratings[other] + '/5' : '') +
        '</small><div></div></div>',
    )
    for (let i = 1; i <= 5; i++) {
      const b = document.createElement('button')
      b.textContent = i <= ratings[db.uid] ? '★' : '☆'
      b.setAttribute('aria-label', i + ' из 5')
      b.onclick = async () => {
        await api('rate', { id: p.id, score: i })
        await load()
        detail(db.places.find((x) => x.id === p.id))
      }
      $('stars').lastChild.append(b)
    }
  }
  $('close').onclick = () => d.close()
  $('go').onclick = () => {
    const url = route + $('way').value
    tg?.initData ? tg.openLink(url) : window.open(url, '_blank', 'noopener')
  }
  $('like').onclick = async () => {
    const response = await api('like', { id: p.id })
    if (response.match) toast('Совпадение! Вы оба хотите сюда')
    d.close()
    await load()
  }
  $('visit').onclick = async () => {
    await api('save', { ...p, visited: !p.visited })
    d.close()
    await load()
  }
  $('change').onclick = () => {
    d.close()
    edit(p)
  }
  d.showModal()
}
function place(ll) {
  pos = L.latLng(ll)
  map.setView(pos, 16)
  $('coords').textContent = pos.lat.toFixed(5) + ', ' + pos.lng.toFixed(5)
}
function edit(p = {}) {
  $('formTitle').textContent = p.id ? 'Изменить место' : 'Новое место'
  $('fileName').textContent = p.photo ? 'Заменить фото' : 'Добавить фото'
  $('found').replaceChildren()
  item = { ...p }
  pos = null
  $('form').reset()
  $('results').replaceChildren()
  $('error').textContent = $('coords').textContent = ''
  $('title').value = p.name || ''
  $('kind').value = p.category || cats[0]
  for (const k of ['address', 'source', 'menu', 'note']) $(k).value = p[k] || ''
  $('remove').hidden = !p.id
  $('hours').value = p.hours || ''
  $('price').value = p.price || ''
  $('plan').value = p.plan || ''
  $('collection').value = p.collection || ''
  if (p.lat != null) place(p)
  $('edit').showModal()
  $('edit').scrollTop = 0
  if (p.draft && p.address && !pos) $('find').click()
}
$('address').oninput = () => {
  pos = null
  $('coords').textContent = ''
  $('results').replaceChildren()
}
$('find').onclick = async () => {
  const q = $('address').value || $('title').value
  if (!q) return
  $('results').textContent = 'Ищем…'
  try {
    const matches = await api('search', { q: [q, db.city].filter(Boolean).join(', ') })
    if (q !== ($('address').value || $('title').value)) return
    $('results').textContent = matches.length ? '' : 'Не нашли. Укажите точку на карте.'
    for (const m of matches) {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = m.address
      b.onclick = () => {
        place(m)
        $('address').value = m.address
        $('results').replaceChildren()
      }
      $('results').append(b)
      if (matches.length === 1) b.click()
    }
  } catch (e) {
    $('results').textContent = e.message
  }
}
$('remove').onclick = async () => {
  if (confirm('Удалить место и все воспоминания у обоих?')) {
    await api('delete', { id: item.id })
    $('edit').close()
    await load()
  }
}
async function photo(file) {
  if (!file) return item.photo || ''
  const img = await createImageBitmap(file),
    c = document.createElement('canvas'),
    s = Math.min(1, 850 / Math.max(img.width, img.height))
  c.width = img.width * s
  c.height = img.height * s
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  const data = c.toDataURL('image/jpeg', 0.72)
  if (data.length > 600000) throw Error('Выберите фото поменьше')
  return data
}
$('form').onsubmit = async (e) => {
  e.preventDefault()
  try {
    if (!pos) throw Error('Найдите адрес или укажите точку на карте')
    const name = $('title').value.trim()
    if (
      db.places.some(
        (p) =>
          !p.draft &&
          p.id !== item.id &&
          map.distance(p, pos) < 60 &&
          p.name.toLowerCase() === name.toLowerCase(),
      ) &&
      !confirm('Такое место уже есть рядом. Добавить ещё раз?')
    )
      return
    await api('save', {
      ...item,
      draft: false,
      hours: $('hours').value,
      price: $('price').value,
      plan: $('plan').value,
      collection: $('collection').value,
      name,
      lat: pos.lat,
      lng: pos.lng,
      category: $('kind').value,
      address: $('address').value,
      note: $('note').value,
      menu: $('menu').value,
      source: $('source').value,
      credit: $('photo').files.length ? '' : item.credit || '',
      photo: await photo($('photo').files[0]),
    })
    $('edit').close()
    $('shelf').value = ''
    tab = item.visited ? 2 : 0
    listing = false
    layout()
    map.setView(pos, 16)
    $('category').value = $('filter').value = ''
    await load()
  } catch (err) {
    $('error').textContent = err.message
  }
}
function select(m) {
  mode = m
  $('hint').hidden = !m
  layout()
  if (m === 'place' && pos) map.setView(pos, 16)
}
$('pick').onclick = () => {
  $('edit').close()
  select('place')
  $('map').scrollIntoView({ block: 'center' })
}
$('point').onclick = () => select('from')
$('cancel').onclick = () => {
  if (mode === 'place') $('edit').showModal()
  select('')
}
map.on('click', (e) => {
  if (mode === 'place') {
    place(e.latlng.wrap())
    select('')
    $('edit').showModal()
    return
  } else if (mode === 'from') {
    origin = e.latlng.wrap()
    listing = true
    render()
  }
  select('')
})
$('gps').onclick = () =>
  navigator.geolocation.getCurrentPosition(
    ({ coords: c }) => {
      origin = L.latLng(c.latitude, c.longitude)
      map.setView(origin, 14)
      listing = true
      render()
    },
    () => toast('Выберите точку кнопкой «Отсюда»'),
    { timeout: 10000 },
  )
$('filter').oninput = $('category').onchange = () => {
  render()
  if ($('map').clientWidth) fit()
}

$('random').onclick = () => {
  if (!shown.length || tab === 3) return toast('Выберите список с местами на карте')
  let options = shown.filter((p) => !skipped.has(p.id))
  if (!options.length) {
    skipped.clear()
    options = shown
  }
  const p = options[Math.floor(Math.random() * options.length)]
  const draw = $('draw')
  if (options.length === 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    skipped.add(p.id)
    return detail(p)
  }
  let ticks = 0
  draw.showModal()
  draw.querySelector('button').onclick = () => draw.close()
  function tick() {
    if (!draw.open) return
    draw.querySelector('h2').textContent = ticks < 9 ? options[ticks % options.length].name : p.name
    if (ticks++ < 10) return setTimeout(tick, 55 + ticks * ticks * 3)
    skipped.add(p.id)
    draw.close()
    feedback('medium')
    detail(p)
  }
  tick()
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) load()
})
load(true)

function feedback(type = 'light') {
  if (tg?.isVersionAtLeast?.('6.1')) tg.HapticFeedback?.impactOccurred(type)
}
document.addEventListener(
  'click',
  (e) => {
    if (e.target.closest('button,article,.pin'))
      feedback(e.target.closest('.create,.primary') ? 'medium' : 'light')
  },
  true,
)
const grip = $('grip')
let dragY
grip.onclick = () => $('switch').click()
grip.onpointerdown = (e) => {
  dragY = e.clientY
  grip.setPointerCapture(e.pointerId)
}
grip.onpointermove = (e) => {
  if (dragY == null) return
  const delta = e.clientY - dragY
  const offset = listing ? Math.max(0, delta) : Math.min(0, delta)
  grip.parentNode.style.translate = '0 ' + offset + 'px'
}
function stopDrag(e) {
  grip.parentNode.style.translate = ''
  if (e.type === 'pointerup' && Math.abs(e.clientY - dragY) > 24) {
    grip.onclick = null
    if (listing === e.clientY > dragY) $('switch').click()
    setTimeout(() => (grip.onclick = () => $('switch').click()), 100)
  }
  dragY = null
}
grip.onpointerup = grip.onpointercancel = stopDrag
$('more').onclick = () => $('extra').showModal()
$('profile').onclick = () => {
  sessionStorage.setItem('profile', db.uid === 'demo' ? 'second' : 'demo')
  $('extra').close()
  load()
}
$('swipe').onclick = () => {
  const queue = db.places.filter((p) => !p.visited && !p.draft && !p.likes.includes(db.uid))
  const deck = $('deck')
  $('extra').close()
  deck.showModal()
  function next() {
    const p = queue.shift()
    deck.innerHTML = '<div class="row"><h2>Выбор вдвоём</h2><button class="close">✕</button></div>'
    deck.querySelector('.close').onclick = () => deck.close()
    if (!p) {
      deck.insertAdjacentHTML(
        'beforeend',
        '<p class="note">Места закончились. Совпадения ждут в разделе «Хотим оба».</p>',
      )
      return
    }
    deck.insertAdjacentHTML(
      'beforeend',
      '<div id="slide"><img class="cover" draggable="false" alt="" src="' +
        esc(p.photo || '/cafe.svg') +
        '"><small>' +
        nameOf(p) +
        '</small><h2>' +
        esc(p.name) +
        '</h2><p>' +
        esc(p.address) +
        '</p></div><div class="row"><button id="later">Пропустить</button><button id="want" class="primary">♡ Хочу</button></div><p id="outcome" role="status"></p>',
    )
    let x,
      busy = false
    const slide = $('slide')
    slide.onpointerdown = (e) => {
      x = e.clientX
      slide.setPointerCapture(e.pointerId)
    }
    slide.onpointermove = (e) => {
      if (x != null)
        slide.style.transform =
          'translateX(' + (e.clientX - x) + 'px) rotate(' + (e.clientX - x) / 18 + 'deg)'
    }
    slide.onpointercancel = () => {
      x = null
      slide.style.transform = ''
    }
    slide.onpointerup = (e) => {
      const dx = e.clientX - x
      slide.onpointercancel()
      if (Math.abs(dx) > 55) $(dx > 0 ? 'want' : 'later').click()
    }
    $('later').onclick = () => {
      if (!busy) next()
    }
    $('want').onclick = async () => {
      if (busy) return
      busy = true
      try {
        const response = await api('like', { id: p.id, want: true })
        await load()
        if (response.match) {
          $('outcome').textContent = 'Вы оба хотите сюда!'
          $('want').textContent = 'Дальше'
          $('want').onclick = next
          feedback('medium')
        } else next()
      } catch (e) {
        busy = false
        $('outcome').textContent = e.message
      }
    }
  }
  next()
}
$('shelf').onchange = () => {
  $('extra').close()
  tab = 0
  listing = false
  render()
  fit()
}
function when(value) {
  return new Date(value).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })
}
$('calendar').onclick = () => {
  $('extra').close()
  const d = $('detail')
  d.innerHTML = '<div class="row"><h2>Планы</h2><button class="close">✕</button></div>'
  d.querySelector('button').onclick = () => d.close()
  const plans = db.places
    .filter((p) => p.plan && !p.draft && !p.visited)
    .sort((a, b) => a.plan.localeCompare(b.plan))
  if (!plans.length)
    d.insertAdjacentHTML(
      'beforeend',
      '<p class="note">Задайте дату в поле «Когда пойдём» при редактировании места.</p>',
    )
  plans.forEach((p) => {
    const b = document.createElement('button')
    b.className = 'choice'
    b.textContent = when(p.plan) + ' · ' + p.name
    b.onclick = () => {
      d.close()
      detail(p)
    }
    d.append(b)
  })
  d.showModal()
}
async function album(p) {
  const d = $('album')
  $('memory').reset()
  $('albumError').textContent = ''
  const now = new Date()
  $('day').value = new Date(+now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  $('entries').replaceChildren()
  d.showModal()
  $('memory').onsubmit = async (e) => {
    e.preventDefault()
    try {
      const file = $('snapshot').files[0]
      await api('memory', {
        id: p.id,
        date: $('day').value,
        note: $('story').value,
        photo: file ? await photo(file) : '',
      })
      await album(p)
    } catch (error) {
      $('albumError').textContent = error.message
    }
  }
  const entries = await api('memories', { id: p.id })
  for (const entry of entries.sort((a, b) => b.date.localeCompare(a.date))) {
    const section = document.createElement('section')
    section.innerHTML =
      '<hr><small>' +
      esc(entry.date) +
      ' · ' +
      (entry.by === db.uid ? 'Я' : 'Партнёр') +
      '</small><p>' +
      esc(entry.note) +
      '</p>' +
      (entry.photo ? '<img class="cover" alt="" src="' + esc(entry.photo) + '">' : '')
    if (entry.by === db.uid) {
      const del = document.createElement('button')
      del.textContent = 'Удалить запись'
      del.onclick = async () => {
        if (confirm('Удалить запись?')) {
          await api('forget', { id: entry.id })
          section.remove()
        }
      }
      section.append(del)
    }
    $('entries').append(section)
  }
}
$('source').onchange = async () => {
  const link = $('source').value
  if (!link || !link.includes('yandex.')) return
  const point = await api('yandex', { link })
  if ($('source').value !== link || point.lat == null) return
  place(point)
  if (!$('title').value) $('title').value = point.name
  $('error').textContent = 'Координаты из ссылки. Проверьте точку перед сохранением.'
}
$('linkFile').onchange = async () => {
  const file = $('linkFile').files[0]
  if (!file) return
  if (file.size > 5000000) {
    $('batchStatus').textContent = 'Выберите файл меньше 5 МБ'
    return
  }
  $('links').value = (
    (await file.text()).replaceAll('\\/', '/').match(/https:\/\/[^\s"<>']+/g) || []
  ).join('\n')
}
$('import').onclick = async () => {
  try {
    const result = await api('import', { text: $('links').value })
    $('extra').close()
    $('shelf').value = ''
    $('tabs').lastChild.click()
    await load()
    toast('Добавлено: ' + result.saved + ' · уже было: ' + result.skipped)
  } catch (e) {
    $('batchStatus').textContent = e.message
  }
}
$('lookup').onclick = async () => {
  const name = $('title').value.trim(),
    target = item
  if (!name) return ($('found').textContent = 'Сначала введите название')
  $('found').textContent = 'Ищем…'
  try {
    const info = await api('discover', { name })
    if (target !== item || name !== $('title').value.trim()) return
    $('found').textContent = ''
    if (info.photo) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'choice'
      b.innerHTML = '<img class="tile" alt="" src="' + esc(info.photo) + '">Использовать фото'
      b.onclick = () => {
        item.photo = info.photo
        item.credit = info.credit
        $('photo').value = ''
        $('fileName').textContent = 'Фото выбрано'
        b.remove()
      }
      $('found').append(b)
    }
    for (const suggestion of info.suggestions || []) {
      const link = document.createElement('a')
      link.href = suggestion.url
      link.target = '_blank'
      link.rel = 'noopener'
      link.textContent = suggestion.label + ' ↗'
      $('found').append(link)
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'choice'
      b.textContent =
        'Подставить: ' +
        [suggestion.hours, suggestion.price && suggestion.price + ' BYN', suggestion.menu && 'меню']
          .filter(Boolean)
          .join(' · ')
      b.onclick = () => {
        for (const key of ['price', 'hours', 'menu']) if (suggestion[key]) $(key).value = suggestion[key]
        b.remove()
      }
      $('found').append(b)
    }
    if (info.warning) $('found').append(info.warning)
    if (!$('found').childNodes.length) $('found').textContent = 'Совпадений нет. Заполните вручную.'
  } catch (err) {
    $('found').textContent = err.message
  }
}
$('suggest').onclick = () => {
  $('extra').close()
  $('advice').showModal()
}
$('ask').onclick = async () => {
  const out = $('answers')
  out.textContent = 'Выбираем…'
  $('ask').disabled = true
  try {
    const result = await api('recommend', { query: $('query').value, budget: $('budget').value })
    out.textContent = result.picks.length
      ? result.ai
        ? 'DeepSeek'
        : 'Локальная подборка'
      : 'Подходящих мест нет. Попробуйте снять ограничение бюджета.'
    for (const p of result.picks) {
      const b = document.createElement('button')
      b.className = 'choice'
      b.textContent = p.name + (p.cost == null ? '' : ' · ' + p.cost / 100 + ' BYN') + ' — ' + p.reason
      b.onclick = () => {
        $('advice').close()
        detail(db.places.find((x) => x.id === p.id))
      }
      out.append(b)
    }
  } catch (e) {
    out.textContent = e.message
  } finally {
    $('ask').disabled = false
  }
}
let variant = 0
$('route').onclick = async () => {
  const [hour, min] = $('start').value.split(':').map(Number)
  const time = (t) => [Math.floor(t / 60) % 24, t % 60].map((n) => String(n).padStart(2, '0')).join(':')
  const out = $('answers')
  if (!Number.isFinite(min)) return (out.textContent = 'Укажите время начала')
  const data = await api('itinerary', {
    budget: $('budget').value,
    start: hour * 60 + min,
    duration: Math.round(60 * Number($('duration').value)),
    origin,
    variant: variant++,
  })
  if (!data.stops) return (out.textContent = 'Нет подходящих остановок. Увеличьте время или бюджет.')
  out.innerHTML =
    data.stops
      .map(
        (s) =>
          '<p class="note">' +
          (s.walk ? 'Пешком около ' + s.walk + ' мин<br>' : '') +
          time(s.at) +
          ' · ' +
          esc(s.name) +
          ' (' +
          s.stay +
          ' мин)</p>',
      )
      .join('') +
    '<p>До ' +
    time(data.end) +
    ' · ' +
    (data.unknown ? 'Не все цены известны' : data.cost / 100 + ' BYN на двоих') +
    '</p><small>Переходы оценены по расстоянию. Проверьте часы работы и путь в Картах.</small>'
  const b = document.createElement('button')
  b.className = 'choice'
  b.textContent = 'Маршрут в Яндекс Картах ↗'
  const points = data.stops.map((s) => s.lat + ',' + s.lng)
  if (origin) points.unshift(origin.lat + ',' + origin.lng)
  else if (points.length === 1) points.unshift('')
  const url = 'https://yandex.ru/maps/?rtt=pd&rtext=' + points.join('~')
  b.onclick = () => (tg?.initData ? tg.openLink(url) : window.open(url, '_blank', 'noopener'))
  out.append(b)
  $('route').textContent = 'Другой вариант'
}
$('scan').onclick = async () => {
  const file = $('clip').files[0],
    status = $('scanStatus')
  if (!file || file.size > 20000000) return (status.textContent = 'Выберите файл до 20 МБ')
  status.textContent = 'Читаем файл… Результат появится в «Разобрать».'
  $('scan').disabled = true
  try {
    const r = await fetch(file.type.startsWith('video/') ? '/video' : '/screenshot', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Telegram': tg?.initData || '',
        'X-Demo': sessionStorage.getItem('profile') || 'demo',
      },
      body: file,
    })
    const result = await r.json()
    if (!r.ok) throw Error(result.error || 'Ошибка распознавания')
    $('clip').value = ''
    status.textContent = 'Готово. Проверьте черновик.'
    await load()
    if ($('extra').open) {
      $('extra').close()
      const saved = db.places.find((p) => p.id === result.id)
      if (saved) edit(saved)
    }
  } catch (err) {
    status.textContent = err.message
  } finally {
    $('scan').disabled = false
  }
}
