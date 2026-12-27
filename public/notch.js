// The room in the notch of a Mac, only to look at: talking to agents is done on the page. The window around it is made by
// src/notch.js. It never gets smaller: this page draws the island in it and tells in its title how much of it is in use.
const from = new URLSearchParams(location.search), REAL = +(from.get('w') ?? 185), NW = REAL || 120, NH = +(from.get('h') ?? 32)
const island = $('island'), OPEN = [640, NH + 6 + 346.5 + 12]
const met = new Set() // who asked at the door and was shown
let hello = false, open_ = false, peek = null, chosen = null, was = null, failed = 0, heads = 0, size = [NW, NH]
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
  W = WORDS[language]; furnish(); show(); notice()
  if (!hello) { hello = true; peek ??= { text: W.hover, end: Date.now() + 5000 }; fit() }
}
function show() {
  const here = data.sessions.filter(present).sort((a, b) => group(a) - group(b) || a.turn - b.turn || (a.id < b.id ? -1 : 1))
  if (!here.some(s => s.id === chosen)) chosen = null
  chosenId = chosen
  arrange(here, here, new Set(data.agents.filter(a => out(a.key)).map(a => a.key)))
  for (const p of people.values()) if (p.session) { p.title = called(p.session); p.words = speech(p.session, true) }
  const asks = here.filter(s => group(s) === 0), works = here.filter(s => group(s) === 1), some = [...asks, ...works].slice(0, 3), waits = asks.length + data.invites.length
  once('left', [open_, waits, works.length, some.map(s => [s.id, wearOf(s)])], () => open_ ? [el('span', { textContent: [waits && W.n_ask + waits, works.length && W.n_work + works.length].filter(Boolean).join(', ') || W.quiet_notch })] : some.map(face_))
  once('right', [open_, waits, works.length, chosen], () => open_ ? [button_(W.whole_page, () => order('page', { session: chosen })), button_(W.quit, quit)]
    : [waits ? el('b', { className: 'ask', textContent: waits }) : works.length > 0 && el('b', { textContent: works.length })])
  heads = Math.max(some.length, waits ? 1 : 0); fit()
}
/** Agents who talk on the page and teams work only while the program runs, so then it takes a second click. */
let sure = 0
function quit() {
  const busy = data.sessions.some(s => s.chat?.on) || data.teams.some(t => t.status === 'working')
  if (!busy || Date.now() < sure) return order('quit', { force: true })
  sure = Date.now() + 5000; $('left').dataset.now = ''; $('left').replaceChildren(el('span', { className: 'ask', textContent: W.quit_busy }))
}

/** Someone began to wait for you, or finished longer work: a line comes out of the notch for a moment. */
function notice() {
  const now = new Map(data.sessions.map(s => [s.id, s]))
  if (was) for (const s of now.values()) {
    const old = was.get(s.id)
    if (!old || old.state === s.state || !present(s)) continue
    if (s.state === 'ask' || (s.state === 'done' && !s.team && Date.now() - s.turn > 20_000)) peek = { text: `${called(s)}: ${speech(s)}`, ask: s.state === 'ask', end: Date.now() + (s.state === 'ask' ? 8000 : 4500) }
  }
  for (const i of data.invites) if (!met.has(i.id)) { met.add(i.id); if (was) peek = { text: `${called(now.get(i.session))}${W.asks}`, ask: true, end: Date.now() + 8000 } }
  was = now; fit()
}
function fit() {
  if (peek && (open_ || Date.now() >= peek.end)) peek = null
  const ear = heads ? 14 + heads * 25 : 0
  if (peek) { $('peek').textContent = peek.text; $('peek').className = peek.ask ? 'ask' : '' }
  // On a screen without a notch only a thin tab is left when there is nothing to show
  size = open_ ? OPEN : peek ? [Math.max(NW + ear * 2, 400), NH + 30] : !REAL && !heads ? [90, 6] : [NW + ear * 2, NH]
  island.style.width = `${size[0]}px`; island.style.height = `${size[1]}px`
  island.classList.toggle('open', open_); island.classList.toggle('peeks', Boolean(peek))
  tellWindow()
}
const tellWindow = () => { document.title = JSON.stringify({ w: Math.round(size[0]), h: Math.round(size[1]), gone: failed > 5 }) }
/** The window says after the # of the address that the mouse is over the island. */
window.onhashchange = () => wide(location.hash === '#open')
function wide(on) {
  if (on === open_) return
  open_ = on; if (!on) chosen = null
  show(); if (on) { step(0); draw(); words(); requestAnimationFrame(frame); load() }
}

// A click on someone shows what he does, and the page then opens at him
onRoom({ pick: id => { chosen = id; show() }, pass() {}, carry() {}, tip() {} })
W = WORDS[language]
// While it is closed, a look every three seconds is enough
let ticks = 0
load(); setInterval(() => { if (open_ || ++ticks % 3 === 0) load(); else if (peek) fit() }, 1000)
let last = 0
// While it is closed, nothing moves, so it costs next to nothing
function frame(now) { if (!open_) return; const dt = Math.min(.1, (now - last) / 1000); if (dt >= 1 / 31) { last = now; step(dt); draw(); words() } requestAnimationFrame(frame) }
if (from.has('try')) { island.onmouseenter = () => wide(true); island.onmouseleave = () => wide(false) }
