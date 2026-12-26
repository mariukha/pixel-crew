// The room in the notch of a Mac. The window around it is made by src/notch.js. It never gets smaller:
// this page draws the island in it and tells in its title how much of the window is in use.
const from = new URLSearchParams(location.search), REAL = +(from.get('w') ?? 185), NW = REAL || 120, NH = +(from.get('h') ?? 32)
const island = $('island'), OPEN = [640, NH + 6 + 346.5 + 46 + 152 + 33 + 12]
const wrote = new Map() // whom you wrote to from here: their answer comes out of the notch
const begun = new Map() // what you began to write to each
let styling = false, said = null, hello = false, open_ = false, peek = null, chosen = null, was = null, failed = 0, size = [NW, NH]
document.documentElement.style.setProperty('--nh', `${NH}px`)

const face_ = s => { const c = el('canvas', { width: 40, height: 40, title: called(s) }); portrait(c, () => { g.setTransform(2.2, 0, 0, 2.2, 0, 0); const w = WEARS[wearOf(s)]; person(9, 38 - (w?.hat ? 0 : 2), { ...face(s.agent, s.id), wear: wearOf(s), ...w?.skin && { skin: w.skin } }, 'stand', 1) }); return c }
const button_ = (text, onclick) => el('button', { type: 'button', textContent: text, onclick })
// In the demo too these two go to the program itself
const order = (what, body = {}) => fetch(`/api/${what}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {})
const once = (id, state, make) => { const now = language + JSON.stringify(state); if ($(id).dataset.now !== now) { $(id).dataset.now = now; $(id).replaceChildren(...make().filter(Boolean)) } }

async function load() {
  try {
    let next
    if (!made_up) { const r = await fetch('/api/state', { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw 0; next = await r.json(); if (next.demo) made_up = true }
    if (made_up) next = demo.state()
    data = { teams: [], invites: [], ...next, sessions: next.sessions.map(calm_) }; failed = 0
  } catch { failed++; return tellWindow() }
  const l = keep.get('language'); if (WORDS[l]) language = l
  W = WORDS[language]; furnish(); show(); notice(); post()
  if (!hello) { hello = true; peek ??= { text: W.hover, end: Date.now() + 5000 }; fit() }
}
function show() {
  const here = data.sessions.filter(present).sort((a, b) => group(a) - group(b) || (a.agent === 'own') - (b.agent === 'own') || a.turn - b.turn || (a.id < b.id ? -1 : 1))
  if (!here.some(s => s.id === chosen)) chosen = null
  const s = here.find(s => s.id === chosen) ?? here[0]
  chosenId = s?.id ?? null
  arrange(here, here, new Set(data.agents.filter(a => out(a.key)).map(a => a.key)))
  for (const p of people.values()) if (p.session) { p.title = called(p.session); p.words = speech(p.session, true) }
  const asks = [...data.invites, ...here.filter(s => group(s) === 0)], works = here.filter(s => group(s) === 1), some = [...here.filter(s => group(s) === 0), ...works].slice(0, 3)
  once('left', [open_, asks.length, works.length, some.map(s => [s.id, wearOf(s)])], () => open_ ? [el('span', { textContent: [asks.length && W.n_ask + asks.length, W.n_work + works.length].filter(Boolean).join(', ') })] : some.map(face_))
  once('right', [styling, open_, asks.length, works.length], () => open_ ? [button_(W.look, () => { styling = !styling; show() }), button_(W.page_short, () => order('page', { session: chosen })), button_(W.quit, quit)]
    : [asks.length ? el('b', { className: 'ask', textContent: asks.length }) : works.length > 0 && el('b', { textContent: works.length })])
  crew(here); looks(s); one(s); fit(Math.max(some.length, asks.length ? 1 : 0))
}
/** Everyone in the room as buttons, so it is plain whom you talk to. */
function crew(here) {
  if (!open_) return
  once('crew', [chosenId, here.map(s => [s.id, called(s), group(s), wearOf(s)])], () => [...here.map(s => {
    const b = button_('', () => choose(s.id)); b.append(face_(s), el('i', { className: ['ask', 'works', '', 'done'][group(s)] }), el('span', { textContent: called(s) }))
    b.title = `${called(s)}: ${speech(s)}`; b.setAttribute('aria-pressed', s.id === chosenId); return b
  }), Object.assign(button_(`+ ${W.create}`, () => order('page', { session: 'new' })), { className: 'plus' })])
}
/** Places, costumes and pets. The page shows the same ones a moment later. */
let shelf_ = 'places'
function looks(s) {
  $('looks').hidden = !styling; island.classList.toggle('styling', styling)
  if (!styling || !open_) return
  const wear = s && (keep.get(`wear@${s.id}`) || keep.get(`wear:${s.agent}`)), pet = keep.get('pet')
  once('looks', [shelf_, place.id, s?.id, wear, pet], () => {
    const nav = el('nav', {}, ...['places', s && 'clothes', 'pets'].filter(Boolean).map(k => { const b = button_(k === 'clothes' ? `${W.costume}${called(s).slice(0, 26)}` : W[k], () => { shelf_ = k; show(); $('looks').lastChild.scrollLeft = 0 }); b.setAttribute('aria-pressed', k === shelf_); return b }), button_(W.ready, () => { styling = false; show() }))
    const was_ = $('looks').querySelector('div')?.scrollLeft ?? 0
    const card = (id, w, h, paint, on, pick) => { const c = el('canvas', { width: w, height: h }), all = { places: SCENES.find(x => x.id === id), clothes: WEARS[id], pets: PETS[id] }[shelf_], b = button_('', () => { pick(); furnish(); show() }); paint(c, id); b.append(c, named(all)); b.setAttribute('aria-pressed', on); return b }
    const row = el('div', { className: shelf_ === 'places' ? '' : 'small', onwheel: e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) row.scrollLeft += e.deltaY } }, ...shelf_ === 'places' ? SCENES.map(x => card(x.id, 272, 153, paintPlace, x === place, () => { keep.set('daily', 'no'); keep.set('place', x.id) }))
      : shelf_ === 'clothes' && s ? Object.keys(WEARS).map(id => card(id, 88, 112, (c, id) => paintWear(c, id, s.agent), (wear || place.wear || 'plain') === id, () => keep.set(`wear@${s.id}`, id)))
      : Object.keys(PETS).map(id => card(id, 88, 72, paintPet, petKind === id, () => { keep.set('pet', id); cat.glad = 1 })))
    setTimeout(() => { row.scrollLeft = was_ })
    return [nav, row]
  })
}
/** The last words of the talk with the chosen one. */
async function talk(s) {
  if (!open_ || styling) return
  const now = `${s.id}|${s.said}`
  if (said?.now !== now) {
    if (said?.id !== s.id) { said = { id: s.id }; $('talk').dataset.now = ''; $('talk').replaceChildren() }
    said.now = now
    try { const d = await send('talk', { session: s.id }); if (said.id !== s.id) return; said.all = d.talk.filter(m => m.who !== 'did').slice(-8) } catch { return }
  }
  once('talk', [s.id, said.all, later.get(s.id)], () => { setTimeout(() => { $('talk').scrollTop = 1e9 }); return said.all ? [...said.all.map(m => { const t = plain(m.text); return el('p', { className: m.who === 'user' ? 'you' : '', textContent: t.length > 1500 ? `${t.slice(0, 1500)}…` : t }) }), later.has(s.id) && el('p', { className: 'none', textContent: W.later + later.get(s.id) })] : [] })
}
function choose(id) {
  if (!id || id === chosen) return
  const text = $('write').children[0]
  begun.set(chosen ?? chosenId, text.value); chosen = id; quiet = 0; text.value = begun.get(id) ?? ''
  show(); if (!text.disabled) text.focus()
  $('crew').querySelector('[aria-pressed=true]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
}
$('crew').onwheel = e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) $('crew').scrollLeft += e.deltaY }
function one(s) {
  if (Date.now() < quiet) return line_(s)
  const door = data.invites[0], lesson = data.app && data.app.login !== null && !data.taught && keep.get('teach') !== 'no'
  const special = Boolean(door || lesson || data.app?.login === null || !s)
  island.classList.toggle('special', special)
  if (s && !special) talk(s)
  once('who', [door?.id, lesson, data.app?.login === null, s && later.get(s.id), s?.id, s && called(s), s && speech(s), s?.reply, s?.state], () => {
    if (door) return [el('div', {}, el('b', { className: 'ask', textContent: `${called(data.sessions.find(s => s.id === door.session))}${W.asks}` }), el('span', { textContent: `${tool(door.to)?.name ?? door.to}: ${door.text}` })), button_(W.let_in, () => letIn(door)), button_(W.refuse, () => { data.invites.shift(); show(); send('refuse', { invite: door.id }).catch(() => {}) })]
    if (lesson) return [el('div', {}, el('b', { textContent: W.teach_ask }), el('span', { textContent: W.teach_more })), button_(W.yes, async () => { data.taught = true; show(); await send('teach', { yes: true }).catch(() => {}) }), button_(W.no, () => { keep.set('teach', 'no'); show() })]
    if (data.app && data.app.login === null) return [el('div', {}, el('b', { textContent: W.login_ask }), el('span', { textContent: W.login_more })), ...[[W.yes, true], [W.no, false]].map(([t, yes]) => button_(t, async () => { data.app.login = yes; show(); await order('login', { yes }) }))]
    if (!s) return [el('div', {}, el('b', { textContent: W.quiet_notch }), el('span', { textContent: W.quiet_more })), button_(W.whole_page, () => order('page'))]
    const own = s.agent === 'own'
    return [el('div', {}, el('b', { className: s.state === 'ask' ? 'ask' : '', textContent: speech(s) }), el('span', { textContent: [tool(s.agent)?.name, s.project].filter(Boolean).join(', ') })), !own && button_(W.go, () => goTo(s))]
  })
  line_(s)
}
/** The line to write in. */
function line_(s) {
  const [text, go] = $('write').children, can = s && s.agent !== 'own' && tool(s.agent)?.teams && !inTeam(s)
  $('write').hidden = !s; text.disabled = go.disabled = !can; go.textContent = W.send
  text.placeholder = !s ? '' : s.agent === 'own' ? W.no_write : s.state === 'ask' ? W.ask_there : !can ? W.by_page : W.write_one + called(s)
  if (can && !idle(s)) go.textContent = W.when_free
}
async function goTo(s) {
  try { const d = await send('go', { session: s.id }); say_({ shown: W.went_there, opened: W.opened, demo: W.demo_win }[d.did] ?? W.nowin + (s.cwd || s.project)) } catch (e) { say_(W.bad + say(e.message)) }
}
/** Agents who talk on the page and teams work only while the program runs. */
function quit() {
  const busy = data.sessions.some(s => s.chat?.on) || data.teams.some(t => t.status === 'working')
  if (busy) say_(W.quit_busy, button_(W.quit, () => order('quit', { force: true })), button_(W.cancel, () => { quiet = 0; show() })); else order('quit')
}
/** Lets the called agent in with everything the caller knows. */
async function letIn(i) {
  const s = data.sessions.find(s => s.id === i.session)
  data.invites = data.invites.filter(x => x !== i); say_(W.fresh_came)
  try {
    const { text } = await send('brief', { session: i.session, job: 'go_on' })
    await send('pass', { session: i.session, to: i.to, text: `${i.text}\n\n${text.replace(/^.*\n\n/, '')}`, whole: true, here: true, invite: i.id })
  } catch (e) { say_(W.bad + say(e.message)) }
}
/** One line where the talk of the agent is, for a few seconds. */
let quiet = 0
function say_(text, ...more) { quiet = Date.now() + (more.length ? 6000 : 3500); $('who').dataset.now = ''; $('who').replaceChildren(el('div', {}, el('b', { textContent: text })), ...more); setTimeout(() => { if (Date.now() >= quiet) show() }, more.length ? 6050 : 3550) }
async function post() {
  for (const [id, text] of later) {
    const s = data.sessions.find(s => s.id === id)
    if (s && !idle(s)) continue
    later.delete(id)
    if (s) await deliver(s, text)
  }
}
/** True when the text has gone somewhere. */
async function deliver(s, text) {
  try {
    wrote.set(s.id, s.said)
    const d = await send('write', { session: s.id, text, commands: false })
    if (d.did === 'unclear') { order('page', { session: s.id }); say_(W.by_page); return false }
    if (d.did === 'shown') { await navigator.clipboard?.writeText(text).catch(() => {}); say_(W.copied) } else say_(W.sent)
    load(); return true
  } catch (e) { say_(W.bad + say(e.message)); return false }
}
$('write').onsubmit = async e => {
  e.preventDefault()
  const text = $('write').children[0], words_ = text.value.trim(), s = data.sessions.find(s => s.id === chosenId)
  if (!words_ || !s || $('write').children[1].disabled) return
  if (!idle(s)) { wait_(s, words_); peek = { text: W.later + words_, end: Date.now() + 2500 }; text.value = ''; tellWindow(); return show() }
  text.disabled = true
  if (await deliver(s, words_)) { text.value = ''; peek = { text: W.sent, end: Date.now() + 2000 } }
  show(); text.focus()
}

/** Someone began to wait for you, or finished longer work: a line comes out of the notch for a moment. */
function notice() {
  const now = new Map(data.sessions.map(s => [s.id, s]))
  if (was) for (const s of now.values()) {
    const old = was.get(s.id)
    // An answer may come between two looks, so it is known by the length of the talk, not by the change of the state
    const answer = wrote.has(s.id) && s.state === 'done' && s.said !== wrote.get(s.id) && plain(s.reply).replace(/\s+/g, ' ')
    if (answer) wrote.delete(s.id)
    if (!old || (old.state === s.state && !answer) || !present(s)) continue
    if (s.state === 'ask' || (s.state === 'done' && !s.team && (answer || Date.now() - s.turn > 20_000))) {
      peek = { text: `${called(s)}: ${answer || speech(s)}`, ask: s.state === 'ask', end: Date.now() + (s.state === 'ask' || answer ? 8000 : 4500) }; if (!open_) chosen = s.id }
  }
  for (const i of data.invites) if (!met.has(i.id)) { met.add(i.id); if (was) peek = { text: `${called(now.get(i.session))}${W.asks}`, ask: true, end: Date.now() + 8000 } }
  was = now; fit()
}
const met = new Set() // who asked at the door and was shown
let heads = 0
function fit(n = heads) {
  heads = n
  const ear = n ? 14 + n * 25 : 0, line = peek && Date.now() < peek.end && !open_
  if (peek && !line) peek = open_ ? null : Date.now() < peek.end ? peek : null
  if (line) { $('peek').textContent = peek.text; $('peek').className = peek.ask ? 'ask' : '' }
  // On a screen without a notch only a thin tab is left when there is nothing to show
  size = open_ ? styling ? [OPEN[0], OPEN[1] - 38] : OPEN : line ? [Math.max(NW + ear * 2, 400), NH + 30] : !REAL && !n ? [90, 6] : [NW + ear * 2, NH]
  island.style.width = `${size[0]}px`; island.style.height = `${size[1]}px`
  island.classList.toggle('open', open_); island.classList.toggle('peeks', Boolean(line))
  tellWindow()
}
const tellWindow = () => { document.title = JSON.stringify({ w: Math.round(size[0]), h: Math.round(size[1]), hold: document.activeElement === $('write').children[0] && $('write').children[0].value !== '', gone: failed > 5 }) }
$('write').children[0].oninput = tellWindow
/** The window says after the # of the address that the mouse is over the island. */
window.onhashchange = () => wide(location.hash === '#open')
function wide(on) { if (on === open_) return; open_ = on
  const text = $('write').children[0]
  // While it is open it stays with one agent, whatever the others do. What you began to write is kept
  if (on) chosen ??= chosenId; else { if (!text.value) chosen = null; text.blur(); styling = false }
  show(); if (on) { step(0); draw(); words(); requestAnimationFrame(frame); load() } }
document.addEventListener('keydown', e => { if (e.key === 'Escape') wide(false) })

onRoom({ pick: choose, pass() {}, carry() {}, tip() {} })
W = WORDS[language]
// While it is closed, a look every three seconds is enough
let ticks = 0
load(); setInterval(() => { if (open_ || ++ticks % 3 === 0) load(); else if (peek) fit() }, 1000)
let last = 0
// While it is closed, nothing moves, so it costs next to nothing
function frame(now) { if (!open_) return; const dt = Math.min(.1, (now - last) / 1000); if (dt >= 1 / 31) { last = now; step(dt); draw(); words() } requestAnimationFrame(frame) }
if (from.has('try')) { island.onmouseenter = () => wide(true); island.onmouseleave = () => wide(false) }
