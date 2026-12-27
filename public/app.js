let shown = {}, teamId = null, chatId = null, talk = null, turns = new Map(), before = null
let picked = null, homes = false, search = '', renaming = null, ring = keep.get('ring') === 'yes', quietly

let turn = 0
async function load() {
  const mine = ++turn
  let next = data
  try {
    if (!made_up) { const r = await fetch(document.hidden ? '/api/state' : '/api/state?seen', { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw 0; const d = await r.json(); if (d.demo) made_up = true; else next = d }
    if (made_up) next = demo.state()
  } catch { if (mine === turn) empty(W.lost); return }
  if (mine !== turn) return // a newer answer is on its way
  data = { teams: [], invites: [], ...next, sessions: next.sessions.map(calm_) }
  follow(); show(); post()
  // The notch has asked for someone, and this tab was open already
  if (wanted_ === undefined) wanted_ = data.wanted?.at ?? 0
  else if (data.wanted && data.wanted.at > wanted_) { wanted_ = data.wanted.at; visit(data.wanted.session) }
}
let wanted_
const visit = id => { if (id === 'new') create(); else { if ($('box').open) close(); openChat(id) } }
let dressed = null
/** The look may have been changed in the notch, or in another window. */
function follow() {
  const now = JSON.stringify(data.look ?? null), first = dressed === null
  if (now === dressed) return
  // What was chosen in this browser before the server kept it, and its language, so that the notch speaks the same one
  if (data.look && first && !made_up) for (const k of ['place', 'daily', 'sky', 'pet', 'language']) { let v = null; try { v = localStorage.getItem(k) } catch {} if (k === 'language') v ||= language; if (v && !(k in data.look)) keep.set(k, v) }
  dressed = JSON.stringify(data.look ?? null); furnish()
  const l = keep.get('language'); if (WORDS[l] && l !== language) { language = l; speak() }
  // It was changed somewhere else while the choice is open here
  if (!first && $('box').open && $('box').classList.contains('look')) { const top = $('box').querySelector('.shelf')?.scrollTop ?? 0; look(tab_); $('box').querySelector('.shelf').scrollTop = top }
}
function show() {
  const order = [...data.sessions].sort((a, b) => group(a) - group(b) || (group(a) === 1 ? a.turn - b.turn : b.updated - a.updated) || (a.id < b.id ? -1 : 1)), here = order.filter(present)
  empty(!data.agents.length ? W.nobody : here.length ? '' : W.quiet)
  // Without a choice of yours: whoever waits for you, otherwise the one shown before
  if (picked && !data.sessions.some(s => s.id === picked)) picked = null
  chosenId = picked ?? (order[0]?.state === 'ask' || !order.some(s => s.id === chosenId && present(s)) ? order[0]?.id ?? null : chosenId)
  arrange(here, order, new Set(data.agents.filter(a => out(a.key)).map(a => a.key)))
  for (const p of people.values()) if (p.session) { p.title = called(p.session); p.words = speech(p.session, true) }
  hand(); header(); dock(here); list(order); chat(); call()
}
function empty(text) { let e = $('empty'); if (!text) return e?.remove(); if (!e) stage.append(e = el('p', { id: 'empty' })); e.textContent = text }
function toast(text, undo) {
  $('toast').replaceChildren(text, ...undo ? [el('button', { type: 'button', className: 'link', textContent: W.undo, onclick: () => { toast(''); undo() } })] : [])
  clearTimeout(quietly); quietly = setTimeout(() => $('toast').replaceChildren(), undo ? 9000 : 5000)
}
/** Does something with the server and then shows the room as it is now. */
async function act(work) { try { await work() } catch (e) { toast(W.bad + say(e.message)) } load() }

/** Rebuilds a part of the page only when it says something new, and keeps the focus and the place. */
function renew(id, state, make) {
  const now = language + JSON.stringify(state)
  if (shown[id] === now) return
  const same = shown[id]?.split('|')[0] === now.split('|')[0], box = $(id), key = box.contains(document.activeElement) ? document.activeElement.dataset.key : null, top = box.scrollTop
  shown[id] = now
  box.replaceChildren(...make().filter(Boolean)); if (same || id === 'list') box.scrollTop = top
  if (key) [...box.querySelectorAll('[data-key]')].find(e => e.dataset.key === key)?.focus({ preventScroll: true })
}
const button = (key, cls, text, onclick) => { const b = el('button', { type: 'button', className: cls, textContent: text, onclick }); b.dataset.key = key; return b }

const withIcon = (b, name, text) => { if (b.dataset.said === language + text) return b; b.dataset.said = language + text; b.replaceChildren(icon(name), el('span', { textContent: text })); b.ariaLabel = text; return b }

// ---- the top line
function header() {
  withIcon($('new'), 'plus', W.create); withIcon($('newteam'), 'team', W.team); $('newteam').hidden = !data.agents.some(a => a.teams); $('new').hidden = !data.agents.some(a => a.starts)
  $('demo').hidden = !made_up; $('demo').textContent = W.demo
  withIcon($('look'), 'look', W.look).title = W.look; withIcon($('bell'), 'bell', W.bell).title = W.bell_tip; withIcon($('help'), 'help', W.help).title = W.help; $('bell').setAttribute('aria-pressed', ring)
  const rows = data.agents.filter(a => a.spring?.length).map(a => [a.name, a.spring.map(r => [r.label, r.left, r.resets])])
  // Each tool has a limit for some hours and one for the week. Both are shown, because either can stop you
  renew('limits', rows, () => rows.map(([name, all]) => el('div', {}, el('b', { textContent: name.replace(/ CLI$/, '') }), ...all.map(([label, left, resets]) => {
    const i = el('i', { ariaHidden: true }, ...Array.from({ length: 10 }, (_, n) => el('u', { className: n < Math.ceil(left / 10) ? 'on' : '' }))); i.style.setProperty('--k', left <= 15 ? 'var(--red)' : left <= 40 ? 'var(--gold)' : 'var(--green)')
    const span = /^(\d+) hours?$/.exec(label)?.[1]
    return el('span', { title: `${left}%${W.least}${resets ? `, ${W.renews}${clockDay(resets)}` : ''}` }, el('em', { textContent: span ? span + W.hours : label === 'week' ? W.week : W.limit_ }), i, left === 0 && resets ? W.out + clock(resets) : `${left}%`)
  }))))
}
const clockDay = t => t - Date.now() < 20 * 3_600_000 ? clock(t) : new Date(t).toLocaleDateString(language, { weekday: 'short', day: 'numeric', month: 'short' })

/** Everyone in the room under it, so the one you need is a click away. */
function dock(here) {
  const all = here.slice(0, MOST)
  renew('dock', [chatId, teamId, all.map(s => [s.id, called(s), speech(s), group(s), wearOf(s)])], () => all.map(s => {
    const b = button(`dock:${s.id}`, ['ask', 'works', '', 'done'][group(s)] ?? '', '', () => openChat(s.id)); b.append(portraitOf(s), el('b', { textContent: called(s) }), el('span', { textContent: speech(s, true) }))
    b.title = `${called(s)}: ${speech(s)}`; b.setAttribute('aria-pressed', s.id === chatId || Boolean(teamId && s.team?.id === teamId)); return b
  }))
}

// ---- the list
function list(order) {
  $('find').hidden = order.length < 9 && !search; $('find').placeholder = W.find; $('find').ariaLabel = W.find
  const found = order.filter(s => !search || [called(s), s.title, s.project, tool(s.agent)?.name].join(' ').toLowerCase().includes(search))
  const crews = data.teams.filter(t => !search || t.task.toLowerCase().includes(search)).map(t => [t.id, t.task.replace(/\s+/g, ' ').slice(0, 120), standing(t), t.status === 'waiting' ? ' ask' : '', t.cwd.split(/[\\/]/).pop()])
  // Asked once each, one after another
  const once_ = made_up || !order.length ? null : data.app?.login === null ? 'login' : !data.taught && keep.get('teach') !== 'no' ? 'teach' : data.asking === false && keep.get('answers') !== 'no' ? 'answers' : null
  const door = data.invites.map(i => [i.id, called(data.sessions.find(s => s.id === i.session)) + W.asks, `${tool(i.to)?.name ?? i.to}: ${i.text.slice(0, 90)}`])
  const rows = found.map(s => [s.id, group(s), called(s), group(s) >= 3 ? called(s) === s.title ? s.project : s.title : speech(s), group(s) >= 3 ? since(s.updated) : spent(Date.now() - s.turn), s.agent, s.state, wearOf(s)])
  const over = order.filter(present).length - MOST
  renew('list', [once_, door, crews, rows, chosenId, homes, over, search], () => {
    const parts = [0, 1, 2, 3, 4].flatMap(g => {
      const mine = rows.filter(r => r[1] === g), open = g < 4 || homes || search
      if (!mine.length) return []
      const more = g === 3 && mine.length > 1 ? button('all-home', 'link', W.all_home, () => home(mine.map(r => r[0]))) : g === 4 && !search ? button('homes', 'link', homes ? W.hide : W.show, () => { homes = !homes; show() }) : null
      return [el('div', {}, el('h2', {}, `${W.groups[g] ?? W.at_home} (${mine.length})`, more), ...open ? mine.map(([id, , name, text, time, agent]) => {
        const dot = portraitOf(data.sessions.find(s => s.id === id)); dot.title = tool(agent)?.name ?? ''
        const b = button(id, `row${g ? '' : ' ask'}`, '', () => openChat(id)); b.append(dot, el('b', { textContent: name }), el('em', { textContent: time }), el('span', { textContent: text }))
        b.setAttribute('aria-pressed', id === chosenId)
        return b
      }) : [])]
    })
    if (crews.length) parts.unshift(el('div', {}, el('h2', { textContent: `${W.teams} (${crews.length})` }), ...crews.map(([id, name, text, ask, where]) => {
      const dot = icon('team')
      const b = button(`team:${id}`, `row${ask}`, '', () => openTeam(id)); b.append(dot, el('b', { textContent: name }), el('em', { textContent: where }), el('span', { textContent: text }))
      return b
    })))
    if (once_) parts.unshift(el('div', { className: 'once' }, el('b', { textContent: W[`${once_}_ask`] }), el('p', { textContent: W[`${once_}_more`] }), el('div', { className: 'acts' }, ...[[W.yes, true], [W.no, false]].map(([t, yes]) => button(`once:${yes}`, yes ? 'btn small' : 'btn soft small', t, () => act(async () => {
      if (once_ === 'login') await send('login', { yes }); else if (!yes) keep.set(once_, 'no'); else if (once_ === 'teach') { await send('teach', { yes }); toast(W.taught) } else { await send('asking', { yes }); toast(W.answers_on) }
    }))))))
    if (door.length) parts.unshift(el('div', {}, el('h2', { textContent: `${W.invites} (${door.length})` }), ...door.map(([id, name, text]) => {
      const b = button(`door:${id}`, 'row ask', '', () => letIn(id)); b.append(icon('home'), el('b', { textContent: name }), el('em', {}), el('span', { textContent: text }))
      return b
    })))
    if (search && !rows.length && !crews.length) parts.push(el('p', { className: 'none', textContent: W.nothing }))
    if (over > 0) parts.push(el('p', { className: 'none', textContent: over + W.more }))
    return parts
  })
}

// ---- teams
const VERDICT = /^[\s*_#>`-]*VERDICT[\s*_`]*:[\s*_`]*(OK|FIX)\b.*$/gim
function standing(t) {
  const who = r => `${W.roles[r]}: ${tool(t.roles[r].agent)?.name ?? t.roles[r].agent}`
  if (t.status === 'working') return who(t.next)
  return { waiting: W.team_wait + t.reason, agreed: t.roles.checker ? W.agreed : W.did, rounds: W.rounds_out, stopped: t.reason === 'closed' ? W.team_closed : W.team_stopped, error: W.team_error + say(t.reason ?? '') }[t.status]
}
const memberOf = (t, role) => { const r = t.roles[role]; return r?.session ? `${r.agent}:${r.session}` : null }
/** When one has finished, he carries his sheet to the next one. */
function hand() {
  for (const t of data.teams) {
    const n = t.talk.length, last = t.talk.at(-1), from = last && people.get(memberOf(t, last.who))
    if (turns.has(t.id) && n > turns.get(t.id) && from && t.next !== last.who && t.status === 'working' && !calm) { const to = memberOf(t, t.next); if (people.has(to) && to !== memberOf(t, last.who)) from.errand = to }
    turns.set(t.id, n)
  }
}
function openTeam(id) { teamId = id; chatId = null; show(); $('talk').scrollTop = 1e9 }
/** Everything about one agent: its talk on the right, and a line to write to it. */
function openChat(id) {
  const s = data.sessions.find(s => s.id === id)
  if (!s) return
  picked = id
  if (teamOf(s)) { openTeam(s.team.id); $('to').value = s.team.role; return }
  teamId = null
  if (chatId !== id) { chatId = id; talk = null; $('write').children[0].value = notes_.get(id) ?? '' }
  show(); $('write').children[0].focus({ preventScroll: true })
}
const notes_ = new Map() // what you began to write to each
let reading = false
async function readTalk(s) {
  const now = `${s.id}|${s.said}`
  if (reading || talk?.now === now) return
  reading = true
  try { const d = await send('talk', { session: s.id }); if (chatId === s.id) { const first = !talk, box = $('talk'), low = first || box.scrollHeight - box.scrollTop - box.clientHeight < 60; talk = { ...d, now }; privateChat(s); if (low) box.scrollTop = 1e9 } } catch {}
  reading = false
}
/** What you wrote while it was at work goes out when it has finished. */
function post() {
  for (const [id, text] of later) {
    const s = data.sessions.find(s => s.id === id)
    if (s && !idle(s)) continue
    later.delete(id)
    const back = () => { notes_.set(id, text); if (chatId === id && !$('write').children[0].value) $('write').children[0].value = text; toast(W.later_gone) }
    if (s) writeTo(s, text).then(ok => ok || back()); else back()
  }
}
const backTo = does => { const b = button('back', 'tool', '', does); b.append(icon('back')); b.title = b.ariaLabel = W.all; return b }
/** Who may take the work over. */
function passMenu(s, starts) {
  const d = el('details', { className: 'menu' }), top = el('summary', { className: 'btn soft small' }, icon('pass'), el('span', { textContent: W.pass_short }))
  const line = (picture, name, note, does) => el('button', { type: 'button', onclick: () => { d.open = false; does() } }, picture, name, note && el('small', { textContent: note }))
  d.append(top, el('div', { className: 'card' }, el('p', { textContent: s.state === 'done' ? W.give_done : sleeps(s) ? W.give_limit : W.give }),
    ...starts.map(a => { const none = out(a.key), left = least(a); return line(portraitOf({ agent: a.key, id: a.key }), a.name, none ? none.resets ? W.out + clock(none.resets) : '0%' : left !== null && `${left}%`, () => pass(s.id, a.key)) }),
    data.agents.some(a => a.teams) && line(icon('team'), W.team_of, null, () => newTeam(s.id))))
  return d
}
document.addEventListener('click', e => { for (const m of document.querySelectorAll('.menu[open]')) if (!m.contains(e.target)) m.open = false })

/** The few marks that agents use most: code, bold, lists and headings. */
function rich(text) {
  const inline = t => t.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).filter(Boolean).map(x => x.length > 2 && x[0] === '`' ? el('code', { textContent: x.slice(1, -1) }) : x.startsWith('**') && x.length > 4 ? el('b', { textContent: x.slice(2, -2) }) : x)
  return text.split(/(```[^\n]*\n[\s\S]*?(?:```|$))/).filter(x => x.trim()).flatMap(part => part.startsWith('```') ? [el('pre', { textContent: part.replace(/^```[^\n]*\n/, '').replace(/\n?```$/, '') })] : part.trim().split(/\n{2,}/).flatMap(block => {
    const out_ = []
    for (const l of block.split('\n')) {
      const item = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(l), head = /^#{1,6}\s+(.*)$/.exec(l), last = out_.at(-1)
      if (item) { if (last?.tagName !== 'UL') out_.push(el('ul', {})); out_.at(-1).append(el('li', {}, ...inline(item[1]))) }
      else if (head) out_.push(el('h4', {}, ...inline(head[1])))
      else if (last?.tagName === 'P') last.append('\n', ...inline(l)); else out_.push(Object.assign(el('p', {}, ...inline(l)), { style: 'white-space:pre-wrap' }))
    }
    return out_
  }))
}
/** One message. A long one shows its beginning, and the rest when you want it. */
function bubble(cls, text, most) {
  const long = text.length > most, box = el('div', { className: 'in' }, ...rich(text)), e = el('div', { className: `word ${cls}${long ? ' long' : ''}` }, box)
  if (long) { const m = el('button', { type: 'button', className: 'more_', textContent: W.whole_text, onclick: () => { m.textContent = e.classList.toggle('long') ? W.whole_text : W.less_text } }); e.append(m) }
  return e
}
function privateChat(s) {
  const g = group(s), free = idle(s), own = s.agent === 'own' || !tool(s.agent)?.teams, asker = s.from && data.sessions.find(o => o.id === s.from && o.agent !== 'own')
  if (!(renaming === s.id && $('chathead').querySelector('input'))) renew('chathead', [s.id, '|', renaming, called(s), speech(s), s.chat, few(s.agent), s.used >> 10, s.model, s.cwd, s.helpers, wearOf(s), g], () => [
    backTo(() => { chatId = null; show() }),
    portraitOf(s),
    el('h2', {}, renaming === s.id ? nameField(s) : Object.assign(button('name', '', called(s), () => { renaming = s.id; show(); $('chathead').querySelector('input')?.select() }), { title: W.rename })),
    el('p', { className: `now ${['ask', '', '', 'done'][g] ?? ''}`, textContent: speech(s) + (s.helpers > 0 ? `. ${W.helpers}${s.helpers}` : '') }),
    el('p', { title: s.cwd, textContent: [tool(s.agent)?.name, s.model, s.cwd ? s.cwd.split(/[\\/]/).pop() : s.project, s.used > 500 && Math.max(1, Math.round(s.used / 1000)) + W.tokens].filter(Boolean).join(', ') }),
    few(s.agent) && el('p', { className: 'bad', textContent: few(s.agent) }), s.chat?.error && el('p', { className: 'bad', textContent: W.bad + say(s.chat.error) }), s.chat?.note && el('p', { className: 'bad', textContent: say(s.chat.note) }),
    s.chat?.on && el('div', { className: 'acts' }, button('hush', 'btn soft small', W.stop, () => act(() => send('hush', { session: s.id })))),
  ])
  $('chathead').className = ''
  const starts = data.agents.filter(a => a.starts), still = s.state !== 'ask' && !BUSY.includes(s.state)
  renew('chatacts', [s.id, '|', g, own, still, s.files.length, starts.map(a => [a.key, out(a.key)?.resets])], () => [
    !own && Object.assign(withIcon(button('go', 'btn soft small', '', () => go(s)), 'window', W.win), { title: W.go }),
    !own && starts.length > 0 && passMenu(s, starts),
    s.files.length > 0 && !own && Object.assign(withIcon(button('diff', 'btn soft small', '', () => changes(s)), 'diff', `${W.diff_short} ${s.files.length}`), { title: s.files.join('\n') }),
    g !== 4 && still && !inTeam(s) && Object.assign(withIcon(button('home', 'btn soft small', '', () => home([s.id])), 'home', W.leave_short), { title: W.leave }),
  ])
  renew('talk', [s.id, '|', talk?.now, talk?.talk.length, language], () => {
    if (!talk) return []
    const parts = talk.cut ? [el('p', { className: 'none', textContent: W.beginning })] : []
    let did = []
    const flush = () => { if (did.length) { const d = el('details', {}, el('summary', {}, icon('did'), W.actions + did.length), ...did.map(t => el('div', { textContent: t }))); parts.push(d); did = [] } }
    for (const m of talk.talk) {
      if (m.who === 'did') { did.push(say(m.text)); continue }
      flush()
      const you = m.who === 'user'
      parts.push(bubble(you ? 'you' : '', m.text.trim(), you ? 420 : 2400))
    }
    flush()
    return parts
  })
  renew('foot', [s.id, '|', own, free, s.state, s.context > 80_000, asker?.id, s.reply.length, later.get(s.id), Boolean(wishOf(s))], () => [
    later.has(s.id) && `${W.later}${later.get(s.id).slice(0, 120)} `, later.has(s.id) && button('unsend', 'link', W.later_no, () => { notes_.set(s.id, later.get(s.id)); if (!$('write').children[0].value) $('write').children[0].value = later.get(s.id); later.delete(s.id); show() }),
    own ? W.no_write : later.has(s.id) ? null : s.chat?.on || BUSY.includes(s.state) ? W.its_busy : s.state === 'ask' ? wishOf(s) ? null : W.ask_there : s.context > 80_000 ? `${W.long} ` : null,
    !own && free && s.context > 80_000 && button('fresh', 'link', W.fresh_one, () => pass(s.id, s.agent)),
    !own && free && asker && s.reply && button('answer', 'btn soft small', W.answer_to + called(asker), () => writeTo(asker, `${W.answer_from}\n\n${s.reply}`)),
  ])
  okCard(s)
  $('write').hidden = own; $('may').hidden = own || s.agent === 'codex'
  const [text, go] = $('write').children
  withIcon(go, 'send', free || s.state === 'ask' ? W.send : W.when_free); go.disabled = s.state === 'ask'; text.placeholder = text.ariaLabel = W.write_one + called(s)
  $('may').lastChild.textContent = W.may_short; $('may').title = W.may; $('may').firstChild.checked = keep.get(`may:${s.id}`) === 'yes'
}
const wishOf = s => (data.asks ?? []).find(a => a.session === s.id)
/** What an agent wants to do, and your answer. A new wish may come right under the pointer, so its buttons wake up a moment later. */
function okCard(s) {
  const a = wishOf(s), many = (data.asks ?? []).filter(x => x.session === s?.id).length
  $('ok').hidden = !a
  renew('ok', [a?.id, many], () => {
    if (!a) return []
    const reply = (key, name, cls, text, answer) => { const b = withIcon(button(`${key}:${a.id}`, cls, '', () => { for (const x of all) x.disabled = true; act(() => send('answer', { id: a.id, answer })) }), name, text); b.disabled = true; setTimeout(() => { b.disabled = false }, 600); return b }
    const all = [reply('allow', 'did', 'btn small', W.allow, 'allow'), reply('deny', 'close', 'btn soft small', W.deny, 'deny')], there = button(`there:${a.id}`, 'link', W.in_window, () => act(async () => { await send('answer', { id: a.id }); if (!made_up) await go(s) }))
    return [el('b', { textContent: `${W.may_i}${a.tool === 'Bash' ? '' : ` (${a.tool})`}${many > 1 ? `, +${many - 1}` : ''}` }), a.why && el('p', { textContent: a.why }), el('pre', { textContent: a.text, tabIndex: 0 }), a.cwd && el('p', { className: 'where', textContent: a.cwd }), el('div', { className: 'acts' }, ...all, there), a.until && el('p', { textContent: W.codex_waits })]
  })
}
async function writeTo(s, text, force) {
  const d = await send('write', { session: s.id, text, force, commands: keep.get(`may:${s.id}`) === 'yes' }).catch(e => { toast(W.bad + say(e.message)); return {} })
  if (d.did === 'unclear') return confirm(W.unclear) ? writeTo(s, text, true) : false
  if (d.did === 'shown') { await navigator.clipboard?.writeText(text).catch(() => {}); toast(W.copied) }
  load()
  return Boolean(d.did)
}

function chat() {
  const t = data.teams.find(t => t.id === teamId), s = !t && data.sessions.find(s => s.id === chatId)
  if (!t) teamId = null
  if (!s) chatId = null
  $('chat').hidden = !t && !s; $('list').hidden = Boolean(t || s); if (t || s) $('find').hidden = true
  if (s) { $('to').hidden = true; privateChat(s); readTalk(s); return }
  $('ok').hidden = true; shown.ok = null
  if (!t) return
  $('write').hidden = false; $('may').hidden = true; $('foot').replaceChildren(); shown.foot = null; $('write').children[1].disabled = false
  const works = t.status === 'working', order = team => act(() => send(team, { id: t.id }))
  renew('chathead', [t.id, '|', standing(t), Object.values(t.roles).map(r => r.agent), t.status, data.agents.length], () => [
    backTo(() => { teamId = null; show() }),
    el('h2', { textContent: t.task, title: t.task }),
    el('p', { textContent: Object.entries(t.roles).map(([r, x]) => x.self ? `${W.roles[r]} ${W.itself}` : `${W.roles[r]} ${tool(x.agent)?.name ?? x.agent}${x.model || x.effort ? ` (${[x.model && (tool(x.agent)?.models?.find(m => m.id === x.model)?.name ?? x.model), x.effort && W.efforts[x.effort]].filter(Boolean).join(', ')})` : ''}`).join(', ') }),
    el('p', { className: `now${['waiting', 'rounds', 'error'].includes(t.status) ? ' ask' : ''}`, textContent: standing(t) }),
    el('div', { className: 'acts' }, works && button('stop', 'btn soft small', W.stop, () => order('teamstop')),
      ['stopped', 'error', 'rounds'].includes(t.status) && button('on', 'btn small', W.go_on, () => order('teamgo')),
      !works && button('remove', 'link', W.remove, () => { if (confirm(W.sure)) { teamId = null; order('teamremove') } })),
    t.status === 'error' && el('p', { textContent: W.instead }),
    t.status === 'error' && el('div', { className: 'acts' }, ...data.agents.filter(a => a.teams && a.key !== t.roles[t.next].agent).map(a => button(`swap-${a.key}`, 'btn soft small', a.name, () => act(() => send('teamgo', { id: t.id, swap: { role: t.next, agent: a.key } }))))),
  ])
  $('chathead').className = 'crew'; $('chatacts').replaceChildren(); shown.chatacts = null
  const box = $('talk'), low = box.scrollHeight - box.scrollTop - box.clientHeight < 40
  renew('talk', [t.id, '|', t.talk.length, works && t.next], () => [...t.talk.map(m => {
    const you = m.who === 'you', word = [...m.text.matchAll(VERDICT)].at(-1)?.[1].toUpperCase(), e = el('div', { className: `word${you ? ' you' : ''}` }, el('b', {}, you ? W.you + (m.to ? W.only_for + (tool(t.roles[m.to]?.agent)?.name ?? '') : '') : W.roles[m.who], el('small', { textContent: ` ${you ? '' : `${tool(m.agent)?.name ?? m.agent}, `}${clock(m.at)}` })), bubble('', m.text.replace(VERDICT, '').trim(), 2400).firstChild,
      m.who === 'checker' && word && el('b', { textContent: W.verdicts[word] }),
      m.files?.length > 0 && el('small', { className: 'end', title: m.files.join('\n'), textContent: `${W.changed}${m.files.slice(0, 6).join(', ')}${m.files.length > 6 ? ` +${m.files.length - 6}` : ''}` }))
    if (!you) e.style.setProperty('--who', kind(m.agent).shirt)
    return e
  }), works && el('p', { className: 'none', textContent: `${tool(t.roles[t.next].agent)?.name}${W.turn_now}…` })])
  if (low) box.scrollTop = 1e9
  const to = $('to'), who = `${language}${t.id}${Object.values(t.roles).map(r => r.agent)}`
  if (to.dataset.for !== who) { to.dataset.for = who; to.replaceChildren(option('', W.to_all), ...Object.entries(t.roles).map(([r, x]) => option(r, `${W.roles[r]}: ${tool(x.agent)?.name ?? x.agent}`))); to.ariaLabel = W.to_all }
  to.hidden = Object.keys(t.roles).length < 2 || Boolean(t.roles.checker?.self && !t.roles.planner); to.title = W.private_note
  const [text, go] = $('write').children
  text.placeholder = text.ariaLabel = W.write_team; withIcon(go, 'send', W.send)
}
$('write').onsubmit = e => {
  e.preventDefault()
  const text = $('write').children[0], words = text.value.trim(), t = data.teams.find(t => t.id === teamId), s = data.sessions.find(s => s.id === chatId)
  if (!words || $('write').children[1].disabled) return
  if (s) {
    const to = callIn(words)
    if (to && tool(to)?.starts) { text.value = ''; notes_.delete(s.id); return pass(s.id, to, null, true) }
    text.value = ''; notes_.delete(s.id)
    if (!idle(s)) { wait_(s, words); show(); return }
    $('write').children[1].disabled = true
    writeTo(s, words).then(ok => { if (!ok && chatId === s.id && !text.value) text.value = words })
    return
  }
  if (!t) return
  text.value = ''
  act(async () => { try { await send('teamgo', { id: t.id, text: words, to: $('to').hidden ? null : $('to').value || null }) } catch (e) { text.value = words; throw e } if (t.status === 'working') toast(W.queued) })
}
$('write').children[0].oninput = e => { if (chatId) notes_.set(chatId, e.target.value) }
$('may').firstChild.onchange = e => { if (chatId) keep.set(`may:${chatId}`, e.target.checked ? 'yes' : 'no') }
$('write').children[0].onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); e.target.blur() } if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('write').requestSubmit() } }
function newTeam(from) {
  const can = data.agents.filter(a => a.teams), able = [...can].sort((a, b) => Boolean(out(a.key)) - Boolean(out(b.key)))
  if (!can.length) return
  const s = from && data.sessions.find(s => s.id === from), saved = JSON.parse(keep.get('roles') ?? 'null') ?? {}, ok = k => can.some(a => a.key === k) && k
  const start = { planner: ok(saved.planner) || '', builder: ok(saved.builder) || able[0].key, checker: saved.builder && !saved.checker ? '' : saved.checker === 'self' ? 'self' : ok(saved.checker) || (able[1] ?? able[0]).key }
  let mine = false
  const note = el('p', { className: 'small', textContent: W.guessed, hidden: true })
  const pickers = ['planner', 'builder', 'checker'].map(r => {
    const e = el('select', { ariaLabel: W.roles[r] }, r !== 'builder' && el('option', { value: '', textContent: W.nobody_role }), r === 'checker' && el('option', { value: 'self', textContent: W.itself }), ...can.map(a => el('option', { value: a.key, textContent: a.name + (out(a.key) ? `, ${out(a.key).resets ? W.out + clock(out(a.key).resets) : '0%'}` : '') })))
    e.value = start[r]
    const how = howField(start[r], saved.how?.[r] ?? howOf(start[r]))
    e.onchange = () => { mine = true; note.hidden = true; how.set(e.value); eyes() }
    return [r, e, how]
  })
  const same = el('p', { className: 'small' }), eyes = () => { const b = pickers[1][1].value, c = pickers[2][1].value; same.textContent = c === 'self' ? W.self_note : c && c === b ? W.same_note : ''; same.hidden = !same.textContent }
  // "Claude, write it, and Gemini, check it" fills the lists, until you touch them yourself
  const names = can.flatMap(a => (a.models ?? []).flatMap(m => (m.name.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(w => !/gemini|claude|flash|preview|high|medium|code|auto/.test(w)).map(w => [a.key, `\\b${w}`])))
  const read = value => {
    if (mine) return
    const roles = rolesIn(value, names), some = Object.entries(roles).filter(([, a]) => can.some(c => c.key === a))
    note.hidden = !some.length
    if (some.length) for (const [r, e, how] of pickers) { const a = some.find(x => x[0] === r)?.[1]; if (a) { e.value = a; how.set(a) } else if (r === 'planner') { e.value = ''; how.set('') } }
    eyes()
  }
  const text = el('textarea', { className: 'short', required: true, value: s ? '' : draft.team ?? '', placeholder: W.example, oninput: () => { if (!s) draft.team = text.value; read(text.value) } }), may = el('input', { type: 'checkbox', checked: keep.get('may') === 'yes' })
  const thrift = el('input', { type: 'checkbox', checked: keep.get('thrift') !== 'no' }), warn = el('p', { className: 'bad', hidden: true }), check = () => { const o = data.sessions.find(o => o.cwd === place.value() && (BUSY.includes(o.state) || o.state === 'ask')); warn.hidden = !o; if (o) warn.textContent = W.same_folder + called(o) }
  let roles_
  const place = folderField(s?.cwd, check)
  check()
  dialog(s ? `${W.team_of}: ${called(s)}` : W.team, form(async () => {
    const roles = Object.fromEntries(pickers.filter(p => p[1].value).map(([r, e, how]) => [r, e.value === 'self' ? { agent: pickers[1][1].value, self: true } : { agent: e.value, ...how.value() }]))
    const d = await send('team', { task: text.value, cwd: place.value(), roles, commands: may.checked, thrift: thrift.checked, session: s?.id })
    keep.set('thrift', thrift.checked ? 'yes' : 'no'); chatId = null
    keep.set('roles', JSON.stringify({ ...Object.fromEntries(Object.entries(roles).map(([r, x]) => [r, x.self ? 'self' : x.agent])), how: roles })); keep.set('may', may.checked ? 'yes' : 'no'); draft.team = ''; teamId = d.id
    return { said: W.team_started }
  }, W.start, field(W.team_task, text), ...place.parts, warn, roles_ = el('div', { className: 'roles' }, el('span', { className: 'how_' }), el('span', { className: 'how_' }), el('small', { className: 'how_', textContent: W.model }), el('small', { className: 'how_', textContent: W.thinking }), ...pickers.flatMap(([r, e, how]) => [el('b', { textContent: W.roles[r] }), e, how.model, how.effort])), same, note,
    el('label', { className: 'check' }, thrift, W.thrift), el('p', { className: 'small', textContent: W.thrift_note }), el('label', { className: 'check' }, may, W.may), el('p', { className: 'small', textContent: W.may_note }), el('p', { className: 'small', textContent: W.team_note })))
  for (const [, , how] of pickers) { how.model.classList.add('how_'); how.effort.classList.add('how_') }
  const models = el('button', { type: 'button', className: 'link', textContent: W.pick_models, onclick: () => { roles_.classList.add('all'); models.remove() } }); models.style.margin = '-4px 0 14px'
  same.after(models); eyes()
  text.focus()
}

function pick(id) { picked = id; if (renaming !== id) renaming = null; show() }
const home = ids => act(async () => {
  await send('home', { sessions: ids })
  if (ids.includes(picked)) picked = null
  toast(W.went, () => act(() => send('home', { sessions: ids, back: true })))
})

// ---- one agent
function nameField(s) {
  const input = el('input', { value: s.name ?? '', maxLength: 40, placeholder: called({ ...s, name: null }), ariaLabel: W.called })
  let over = false
  const end = save => { if (over) return; over = true; renaming = null; if (save && input.value.trim() !== (s.name ?? '')) act(() => send('name', { session: s.id, name: input.value })); else show() }
  input.onkeydown = e => { if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false) }
  input.onblur = () => end(true)
  return input
}
const go = s => act(async () => {
  const d = await send('go', { session: s.id })
  if (d.did === 'copy') showCommand(d.command)
  else toast({ shown: W.went_there, opened: W.opened, demo: W.demo_win }[d.did] ?? W.nowin + (s.cwd || s.project))
})

// ---- windows
const option = (value, textContent) => el('option', { value, textContent })
/** Two lists: the model and how much it should think. They depend on the tool. */
function howField(agent, saved = {}) {
  const model = el('select', { ariaLabel: W.model }), effort = el('select', { ariaLabel: W.thinking })
  let key = agent
  const levels = (chosen = effort.value) => {
    const all = tool(key)?.models.find(m => m.id === model.value)?.efforts ?? tool(key)?.efforts ?? []
    effort.replaceChildren(option('', W.usual), ...all.map(e => option(e, W.efforts[e] ?? e))); effort.value = all.includes(chosen) ? chosen : ''; effort.disabled = !all.length
  }
  const fill = (m = '', e = '') => {
    const known = tool(key)?.models ?? []
    model.replaceChildren(option('', W.usual), ...known.map(x => option(x.id, x.name)), ...m && !known.some(x => x.id === m) ? [option(m, m)] : [], option('?', W.other))
    model.value = m; model.disabled = !key; levels(e)
  }
  let last = ''
  model.onchange = () => {
    if (model.value === '?') { const own = prompt(W.other_ask, '')?.trim(); if (own) { model.lastChild.before(option(own, own)); model.value = own } else model.value = last }
    last = model.value; levels()
  }
  fill(saved.model ?? '', saved.effort ?? ''); last = model.value
  return { model, effort, set(k) { if (k !== key) { key = k; const s = JSON.parse(keep.get(`how:${k}`) ?? '{}'); fill(s.model, s.effort); last = model.value } }, value: () => ({ model: model.value || null, effort: effort.value || null }) }
}
const howOf = agent => JSON.parse(keep.get(`how:${agent}`) ?? '{}')
const keepHow = (agent, how) => keep.set(`how:${agent}`, JSON.stringify(how))
const howParts = h => el('div', { className: 'how' }, el('small', { textContent: W.model }), el('small', { textContent: W.thinking }), h.model, h.effort)
function dialog(title, ...parts) {
  const box = $('box')
  if (box.open) box.close()
  box.className = ''
  const x = el('button', { type: 'button', className: 'tool', ariaLabel: W.close, title: W.close, onclick: close }, icon('close'))
  box.replaceChildren(el('div', { className: 'top' }, el('h2', { id: 'title', textContent: title }), x), ...parts.filter(Boolean)); box.showModal()
}
const close = () => $('box').close()
const field = (label, input) => el('label', {}, label, input)
function showCommand(command) {
  navigator.clipboard?.writeText(command).catch(() => {})
  dialog(W.paste, el('code', { className: 'line', textContent: command }), el('button', { className: 'btn', textContent: W.close, onclick: close }))
}
/** A form that stays open and says what is wrong when the server refuses. */
function form(work, label, ...parts) {
  const bad = el('p', { className: 'bad', hidden: true }), go = el('button', { className: 'btn', textContent: label, title: W.key })
  const f = el('form', { onsubmit: async e => {
    e.preventDefault()
    if (go.disabled) return
    go.disabled = true; bad.hidden = true
    try { const d = await work(); close(); d.said ? toast(d.said === true ? W.fresh_came : d.said) : d.opened ? toast(W.started) : showCommand(d.command); load() } catch (e) { bad.textContent = W.bad + say(e.message); bad.hidden = false }
    go.disabled = false
  }, onkeydown: e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) f.requestSubmit() } }, ...parts.filter(Boolean), bad, go, el('button', { type: 'button', className: 'link', textContent: W.cancel, onclick: close }))
  return Object.assign(f, { go, bad })
}
const choices = (name, options, value, change) => el('div', { className: 'kinds' }, ...options.map(([v, label, small]) => el('label', {}, el('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => change(v) }), name === 'tool' && portraitOf({ agent: v, id: v }), label, small && el('small', { textContent: ` ${small}` }))))
/** What most people leave as it is. */
const fold = (label, open, ...parts) => el('details', { className: 'fold', open }, el('summary', { textContent: label }), ...parts.filter(Boolean))
const kinds = (value, change) => choices('tool', data.agents.filter(a => a.starts).map(a => [a.key, a.name, out(a.key) && (out(a.key).resets ? W.out + clock(out(a.key).resets) : '0%')]), value, change)

/** A folder: the known ones are one click away. */
function folderField(first, change = () => {}) {
  const folders = [...new Set([first, ...[...data.sessions].sort((a, b) => b.updated - a.updated).map(s => s.agent !== 'own' && s.cwd)].filter(Boolean))].slice(0, 6)
  const cwd = el('input', { type: 'text', value: folders[0] ?? '~/', spellcheck: false, required: true, oninput: () => mark() })
  const chips = folders.map(f => el('button', { type: 'button', title: f, textContent: f.split(/[\\/]/).filter(Boolean).pop() ?? f, onclick: () => { cwd.value = f; mark() } }))
  const mark = () => { chips.forEach((c, i) => c.setAttribute('aria-pressed', cwd.value === folders[i])); change() }
  chips.forEach((c, i) => c.setAttribute('aria-pressed', !i))
  const pick_ = el('button', { type: 'button', className: 'btn soft choose', onclick: async () => {
    pick_.disabled = true
    try { const d = await send('folder', { from: cwd.value, words: W.choose_words }); if (d.path) { cwd.value = d.path; mark() } } catch (e) { toast(W.bad + say(e.message)) }
    pick_.disabled = false
  } })
  pick_.append(icon('folder'), W.choose)
  return { value: () => cwd.value, parts: [field(W.folder, el('span', { className: 'pathline' }, cwd, !made_up && pick_)), chips.length > 1 && el('div', { className: 'folders' }, ...chips)] }
}
/** Where the new agent lives: on the page, or in a terminal of its own. */
function placeField() {
  let here = keep.get('here') !== 'no'
  const may = el('input', { type: 'checkbox', checked: keep.get('mayhere') === 'yes' }), more = el('div', { hidden: !here }, el('p', { className: 'small', textContent: W.here_note }), el('label', { className: 'check' }, may, W.may))
  return { parts: [choices('place', [['yes', W.here], ['no', W.there]], here ? 'yes' : 'no', v => { here = v === 'yes'; more.hidden = !here }), more], value: () => ({ here, commands: may.checked }), keep() { keep.set('here', here ? 'yes' : 'no'); keep.set('mayhere', may.checked ? 'yes' : 'no') } }
}
const few = agent => { const n = least(tool(agent) ?? {}); return n !== null && n > 0 && n <= 15 ? `${W.few_left}${n}%.` : '' }
const least = a => a.spring?.length ? Math.min(...a.spring.map(r => r.left)) : null
const draft = { text: '', name: '' } // what you began to write is kept when the window closes
function create() {
  const starts = data.agents.filter(a => a.starts), s = data.sessions.find(s => s.id === chosenId)
  if (!starts.length) return
  let agent = (starts.find(a => a.key === keep.get('tool') && !out(a.key)) ?? starts.find(a => !out(a.key)) ?? starts[0]).key
  const where = placeField(), place = folderField(picked && s?.cwd), how = howField(agent, howOf(agent))
  const text = el('textarea', { className: 'short', value: draft.text, required: true, oninput: () => { draft.text = text.value } }), name = el('input', { type: 'text', maxLength: 40, value: draft.name, oninput: () => { draft.name = name.value } })
  dialog(W.create, form(async () => {
    const d = await send('start', { agent, cwd: place.value(), text: text.value, name: name.value, ...how.value(), ...where.value() })
    where.keep(); keep.set('tool', agent); keepHow(agent, how.value()); draft.text = draft.name = ''
    return d
  }, W.start, field(W.task, text), kinds(agent, v => { agent = v; how.set(v) }), ...place.parts, fold(W.options, false, howParts(how), field(W.called, name), ...where.parts)))
  text.focus()
}
/** The note is written from the log. You may change it before the next agent gets it. */
function letIn(id) {
  const i = data.invites.find(i => i.id === id)
  if (i) pass(i.session, i.to, i)
}
function pass(id, to, invite, all) {
  const s = data.sessions.find(s => s.id === id)
  if (!s || s.agent === 'own' || !tool(to)?.starts) return
  const text = el('textarea', { spellcheck: false, required: true, ariaLabel: W.title[0] + called(s) }), name = el('input', { type: 'text', maxLength: 40 }), warn = el('p', { className: 'bad', textContent: called(s) + W.busy })
  const where = placeField(), how = howField(to, howOf(to)), whole = el('input', { type: 'checkbox', checked: true })
  let job = s.state === 'done' && !invite && !all && to !== s.agent ? 'review' : 'go_on' // finished work is usually checked, unfinished is continued
  const fill = async () => {
    const want = job
    f.go.disabled = true; warn.hidden = job === 'review' || !(BUSY.includes(s.state) || s.state === 'ask') || sleeps(s)
    try { const d = await send('brief', { session: id, job }); if (want === job) { text.value = invite ? `${invite.text}\n\n${d.text.replace(/^.*\n\n/, '')}` : d.text; f.go.disabled = false } } catch (e) { f.bad.textContent = W.bad + say(e.message); f.bad.hidden = false }
  }
  const f = form(() => send('pass', { session: id, to, text: text.value, name: name.value, whole: whole.checked, invite: invite?.id, ...how.value(), ...where.value() }).then(d => { where.keep(); return d }), invite ? W.let_in : W.pass,
    !invite && choices('job', [['go_on', W.on], ['review', W.check]], job, v => { job = v; fill() }), warn, text,
    el('p', { textContent: tool(to).name + W.note + (out(to) ? ` ${W.sleeps}` : few(to) && ` ${few(to)}`) }), el('label', { className: 'check' }, whole, W.whole), fold(W.options, false, howParts(how), field(W.called, name), ...where.parts), invite && el('p', {}, el('button', { type: 'button', className: 'link', textContent: W.refuse, onclick: () => { close(); act(() => send('refuse', { invite: invite.id })) } })))
  dialog(W.title[0] + called(s) + W.title[1] + W.fresh + tool(to).name, f)
  fill()
}
/** What it changed in the files, line by line. */
async function changes(s) {
  let d
  try { d = await send('changes', { session: s.id }) } catch (e) { return toast(W.bad + say(e.message)) }
  const kind_ = l => /^(diff --git|\+\+\+|---|index |new file|deleted file|old mode|new mode)/.test(l) ? null : l[0] === '+' ? 'plus' : l[0] === '-' ? 'minus' : l.startsWith('@@') ? 'at' : ''
  const lines = (d.files ?? []).flatMap(f => [el('div', { className: 'file', textContent: f.name }), ...f.text.split('\n').slice(0, 1500).map(l => [l, kind_(l)]).filter(x => x[1] !== null).map(([l, c]) => el('div', { className: c, textContent: l }))])
  dialog(`${W.diff}: ${called(s)}`, lines.length ? el('div', { className: 'diff', tabIndex: 0 }, ...lines) : el('p', { textContent: d.files ? W.diff_none : W.diff_no }), lines.length > 0 && el('p', { className: 'small', textContent: W.diff_note }), el('button', { className: 'btn', textContent: W.close, onclick: close }))
  $('box').classList.add('wide')
}

// ---- the look: a place, costumes and a pet
let tab_ = 'places'
function look(tab = 'places') {
  tab_ = tab
  const s = data.sessions.find(s => s.id === chosenId), rest = data.agents.filter(a => data.sessions.some(x => x.agent === a.key))
  const picture = (w, h, paint, x, on, choose) => { const c = el('canvas', { width: w, height: h }), b = el('button', { type: 'button', onclick: () => { choose(); dressed = JSON.stringify(data.look ?? null); show(); mark(b) } }, c, named(x)); paint(c); b.setAttribute('aria-pressed', on); return b }
  const plain_ = (text, on, choose) => { const b = el('button', { type: 'button', className: 'any', textContent: text, onclick: () => { choose(); dressed = JSON.stringify(data.look ?? null); show(); mark(b) } }); b.setAttribute('aria-pressed', on); return b }
  const mark = b => { for (const o of b.parentNode.children) o.setAttribute('aria-pressed', o === b) }
  const whom = el('select', { ariaLabel: W.for_whom }, option('*', W.everyone), ...rest.map(a => option(a.key, W.all_of + a.name)), s && option('@', called(s)))
  const wearing = () => whom.value === '@' ? keep.get(`wear@${s.id}`) || '' : (whom.value === '*' ? rest.map(a => keep.get(`wear:${a.key}`) || '') : [keep.get(`wear:${whom.value}`) || '']).reduce((a, b) => a === b ? a : null)
  const dress = w => {
    if (whom.value === '@') return keep.set(`wear@${s.id}`, w)
    for (const a of rest) if (whom.value === '*' || whom.value === a.key) keep.set(`wear:${a.key}`, w)
    for (const x of data.sessions) if (whom.value === '*' || whom.value === x.agent) keep.set(`wear@${x.id}`, '')
  }
  const shelves = {
    places: () => {
      const daily = el('input', { type: 'checkbox', checked: keep.get('daily') === 'yes', onchange: () => { keep.set('daily', daily.checked ? 'yes' : 'no'); furnish(); show(); look('places') } })
      return [el('div', { className: 'shelf places' }, ...SCENES.map(x => picture(240, 135, c => paintPlace(c, x.id), x, x === place, () => { keep.set('daily', 'no'); daily.checked = false; keep.set('place', x.id); furnish() }))),
        choices('sky', Object.entries(W.skies), sky, v => { keep.set('sky', v); furnish() }), el('label', { className: 'check' }, daily, W.daily)]
    },
    clothes: () => {
      const box = el('div', { className: 'shelf small_' }), fill = () => box.replaceChildren(plain_(W.as_place, wearing() === '', () => dress('')), plain_(W.surprise, false, () => { const all = Object.keys(WEARS).slice(1); data.sessions.forEach(x => { if (whom.value === '*' || whom.value === x.agent || (whom.value === '@' && x.id === s.id)) keep.set(`wear@${x.id}`, all[Math.random() * all.length | 0]) }) }),
        ...Object.keys(WEARS).map(id => picture(88, 112, c => paintWear(c, id, whom.value === '@' ? s.agent : whom.value === '*' ? 'claude' : whom.value), WEARS[id], wearing() === id, () => dress(id))))
      whom.onchange = fill; fill()
      return [field(W.for_whom, whom), box]
    },
    pets: () => [el('div', { className: 'shelf small_' }, plain_(W.as_place, !PETS[keep.get('pet')], () => { keep.set('pet', ''); furnish() }), ...Object.keys(PETS).map(id => picture(88, 72, c => paintPet(c, id), PETS[id], keep.get('pet') === id, () => { keep.set('pet', id); furnish(); cat.glad = 1 })))],
  }
  dialog(W.look, el('div', { className: 'tabs', role: 'tablist' }, ...['places', 'clothes', 'pets'].map(k => { const b = el('button', { type: 'button', role: 'tab', textContent: W[k], onclick: () => look(k) }); b.setAttribute('aria-selected', k === tab); return b })), ...shelves[tab](), el('div', {}, el('button', { type: 'button', className: 'btn', textContent: W.ready, onclick: close })))
  $('box').classList.add('look')
  $('box').querySelector('[aria-selected=true]').focus()
}
function help() {
  const [first, signs, drag, keys] = W.guide, table = rows => el('dl', {}, ...rows.flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })]))
  dialog('Pixel Crew', el('p', { textContent: first }), table(signs), el('p', { textContent: drag }), table(keys), !made_up && el('p', { className: 'small' }, `${W.teach_note} `, el('button', { type: 'button', className: 'link', textContent: data.taught ? W.teach_off : W.teach, onclick: () => { close(); const yes = !data.taught; act(async () => { await send('teach', { yes }); if (yes) toast(W.taught) }) } })), typeof data.asking === 'boolean' && !made_up && el('p', { className: 'small' }, `${W.answers_note} `, el('button', { type: 'button', className: 'link', textContent: data.asking ? W.answers_off : W.answers_do, onclick: () => { close(); const yes = !data.asking; act(async () => { await send('asking', { yes }); toast(yes ? W.answers_on : W.answers_gone) }) } })), data.app && el('p', { className: 'small' }, `${W.login} `, el('button', { type: 'button', className: 'link', textContent: data.app.login ? W.login_off : W.login_on, onclick: () => { close(); const yes = !data.app.login; act(async () => { await send('login', { yes }); toast(yes ? W.login_yes : W.login_no) }) } })), el('button', { className: 'btn', textContent: W.ok, onclick: close }))
  keep.set('met', 'yes')
}

// ---- calling you
function call() {
  const now = new Map(data.sessions.map(s => [s.id, s])), asking = [...now.values()].filter(s => s.state === 'ask' && present(s))
  document.title = asking.length ? `(${asking.length}) Pixel Crew` : 'Pixel Crew'
  badge(asking.length > 0)
  if (ring && before) for (const s of now.values()) {
    const old = before.get(s.id)
    if (!old || old.state === s.state) continue
    if (s.state === 'ask') tell(s, W.waits, speech(s), true)
    else if (s.state === 'done' && !s.team && Date.now() - s.turn > 60_000) tell(s, W.finished, plain(s.reply).slice(0, 140), false)
  }
  if (ring && before) for (const t of data.teams) if (states.get(t.id) === 'working' && ['agreed', 'rounds', 'error'].includes(t.status)) tell({ id: t.id, name: t.task.slice(0, 60), team: true }, ': ' + standing(t), t.talk.at(-1)?.text.slice(0, 140) ?? '', t.status !== 'agreed')
  states = new Map(data.teams.map(t => [t.id, t.status]))
  before = now
}
let states = new Map()
function tell(s, what, body, loud) {
  ding(loud)
  if (!('Notification' in window) || Notification.permission !== 'granted' || document.hasFocus()) return
  const n = new Notification(called(s) + what, { body, tag: s.id })
  n.onclick = () => { window.focus(); s.team === true ? openTeam(s.id) : openChat(s.id); n.close() }
}
let sound
function ding(loud) {
  sound ??= new AudioContext()
  sound.resume().catch(() => {})
  for (const [f, wait] of loud ? [[1320, 0], [1760, .12]] : [[990, 0]]) {
    const o = sound.createOscillator(), v = sound.createGain(), at = sound.currentTime + wait
    o.frequency.value = f; v.gain.setValueAtTime(loud ? .12 : .06, at); v.gain.exponentialRampToValueAtTime(.001, at + .9)
    o.connect(v).connect(sound.destination); o.start(at); o.stop(at + 1)
  }
}
let iconNow = null
function badge(red) {
  if (iconNow === red) return
  iconNow = red
  const c = el('canvas', { width: 16, height: 16 }), x = c.getContext('2d'), dot = (a, b, w, h, k) => { x.fillStyle = k; x.fillRect(a, b, w, h) }
  dot(3, 2, 10, 3, '#6a4bb0'); dot(2, 5, 13, 1, '#8f6fd6'); dot(3, 6, 10, 6, '#d99e72'); dot(5, 8, 2, 2, '#241c26'); dot(9, 8, 2, 2, '#241c26'); dot(2, 12, 12, 4, '#6a4bb0')
  if (red) dot(9, 0, 7, 7, '#ff3b2a')
  document.querySelector('link[rel=icon]').href = c.toDataURL()
}

// ---- mouse, keys, language
$('new').onclick = create
$('newteam').onclick = () => newTeam()
$('look').onclick = () => look()
$('help').onclick = help
$('bell').onclick = () => {
  ring = !ring; keep.set('ring', ring ? 'yes' : 'no')
  if (ring) { ding(true); if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission() }
  header()
}
$('find').oninput = () => { search = $('find').value.trim().toLowerCase(); show() }
$('find').onkeydown = e => { if (e.key === 'Escape') { search = $('find').value = ''; $('find').blur(); show() } if (e.key === 'ArrowDown') { e.preventDefault(); $('list').querySelector('.row')?.focus() } }
$('box').onclick = e => { const r = $('box').getBoundingClientRect(); if (e.target === $('box') && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) close() }
document.addEventListener('keydown', e => {
  if ($('box').open || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA/.test(e.target.tagName)) return
  if (e.code === 'KeyT' && !$('newteam').hidden) { e.preventDefault(); newTeam() }
  else if (e.code === 'KeyV') { e.preventDefault(); look() }
  else if (e.code === 'KeyN') { e.preventDefault(); create() }
  else if (e.key === '/' || e.code === 'Slash') { e.preventDefault(); teamId = chatId = null; show(); $('find').hidden = false; $('find').focus() }
  else if (e.key === 'Escape') { if (teamId || chatId) teamId = chatId = null; else picked = null; show() }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const rows = [...$('list').querySelectorAll('.row')], i = rows.findIndex(r => r.dataset.key === chosenId), next = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]
    if (next) { e.preventDefault(); next.focus(); pick(next.dataset.key) }
  }
})
function speak() {
  W = WORDS[language]
  document.documentElement.lang = language
  canvas.setAttribute('aria-label', W.scene)
  $('languages').replaceChildren(...[['en', 'EN', 'English'], ['uk', 'UA', 'Українська'], ['pl', 'PL', 'Polski']].map(([code, short, name]) => el('option', { value: code, textContent: short, title: name }))); $('languages').value = language
  $('languages').ariaLabel = 'Language'
  $('languages').onchange = e => { language = e.target.value; keep.set('language', language); speak(); show() }
}
function hint(text, e) {
  const box = $('tip')
  box.hidden = !text
  if (!text) return
  const r = stage.getBoundingClientRect()
  box.textContent = text; box.style.top = `${e.clientY - r.top}px`
  const half = box.offsetWidth / 2; box.style.left = `${Math.min(r.width - half - 4, Math.max(half + 4, e.clientX - r.left))}px`
}
onRoom({ pick: id => id ? openChat(id) : pick(null), pass, carry: (to, e) => hint(to && W.drop + tool(to)?.name, e), tip: (note, e) => hint(note && (called(note) === note.title ? note.title : `${called(note)}: ${note.title}`), e) })
furnish()
speak()
load().then(() => {
  step(0); draw(); words()
  if (location.hash === '#still') return // for pictures
  if (!keep.get('met')) help()
  const wanted = decodeURIComponent(location.hash.slice(1)) // the notch opens the page at one agent
  if (wanted) { history.replaceState(null, '', location.pathname); visit(wanted) }
  setInterval(load, 1000); setInterval(() => { if (keep.get('daily') === 'yes') furnish() }, 60_000)
  let last = 0
  const frame = now => { const dt = Math.min(.1, (now - last) / 1000); if (dt >= 1 / 31) { last = now; step(dt); draw(); words() } requestAnimationFrame(frame) }
  requestAnimationFrame(frame)
})
