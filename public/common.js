// What the page and the notch have in common.
const $ = id => document.getElementById(id)
const el = (tag, props, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children.filter(Boolean)); return e }
const BUSY = ['think', 'read', 'write', 'run'], SHORT = { claude: 'Claude', gemini: 'Gemini', own: '' }
/** What you chose. The look and the language are kept by the server too, so that the page and the notch agree. */
const SHARED = /^(place|daily|sky|pet|wear[:@].+|language|teach)$/
const keep = {
  get(k) { if (SHARED.test(k) && data.look && k in data.look) return data.look[k]; try { return localStorage.getItem(k) } catch { return null } },
  set(k, v) { if (SHARED.test(k) && data.look && !made_up) { if ((data.look[k] ?? '') === v) return; data.look[k] = v; send('look', { key: k, value: v }).catch(() => {}) } try { localStorage.setItem(k, v) } catch {} },
}
let made_up = typeof ALONE !== 'undefined', data = { agents: [], sessions: [], teams: [] }

// ---- what we know about a session
const teamOf = s => s.team && data.teams.find(t => t.id === s.team.id)
/** In a team that is at work, also when it is another one's turn. */
const inTeam = s => ['working', 'waiting'].includes(teamOf(s)?.status)
const tool = key => data.agents.find(a => a.key === key)
const out = key => tool(key)?.spring?.find(r => r.left === 0)
const clock = time => new Date(time).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' })
const spent = ms => { const m = Math.floor(ms / 60_000); return m < 1 ? W.now : m < 60 ? m + W.min : Math.floor(m / 60) + W.hour }
const since = time => { const text = spent(Date.now() - time); return text === W.now ? text : text + W.ago }
/** In the room: everyone at work or stuck, and those who finished in the last half hour. */
const present = s => !s.home && (inTeam(s) || s.state === 'ask' || BUSY.includes(s.state) || Date.now() - s.updated < (s.state === 'limit' ? 6 * 3_600_000 : 1_800_000))
const sleeps = s => s.state === 'limit' || Boolean(out(s.agent) && s.state !== 'done')
/** 0 waits for you, 1 works, 2 does not move, 3 finished, 4 at home */
const group = s => !present(s) ? 4 : s.state === 'ask' ? 0 : sleeps(s) ? 2 : BUSY.includes(s.state) || inTeam(s) ? 1 : s.state === 'done' ? 3 : 2
/** The name you gave, or the tool and the project. Several in one project are told apart by their work. */
const twins = s => !s.team && data.sessions.some(o => o.id !== s.id && !o.name && o.agent === s.agent && o.project === s.project && present(o))
const called = s => s.name || (s.team && `${W.roles[s.team.role]}, ${SHORT[s.agent] ?? tool(s.agent)?.name}`) || (twins(s) && s.title) || `${SHORT[s.agent] ?? tool(s.agent)?.name ?? s.agent}, ${s.project}`
function speech(s, short) {
  if (sleeps(s)) { const back = out(s.agent)?.resets ?? s.resets; return back ? (short ? W.nap : W.until) + clock(back) : W.limit }
  if (s.state === 'done' && inTeam(s)) return W.waits_turn
  if (s.state === 'think' || s.state === 'done') return W[s.state]
  return s.detail ? say(s.detail) : W[s.state] ?? ''
}
/** Marks that only make sense when they are drawn. */
const plain = text => String(text ?? '').replace(/```\w*\n?/g, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+ /gm, '').replace(/`([^`\n]+)`/g, '$1').trim()

/** Agents change what they do many times a second. People would jump, so each keeps its act for a moment. */
const acts = new Map()
function calm_(s) {
  const last = acts.get(s.id), now = Date.now()
  if (last && BUSY.includes(last.state) && BUSY.includes(s.state) && now - last.at < 2500) return { ...s, state: last.state, detail: last.detail }
  if (!last || last.state !== s.state || last.detail !== s.detail) acts.set(s.id, { state: s.state, detail: s.detail, at: now })
  return s
}

// ---- the server
async function send(what, body) {
  if (made_up) return demo.send(what, body)
  const r = await fetch(`/api/${what}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), d = await r.json()
  if (!r.ok) throw new Error(d.error)
  return d
}

/** The face of an agent, as he looks in the room. */
const portraitOf = (s, size = 44) => { const c = el('canvas', { width: 44, height: 44 }); portrait(c, () => { g.setTransform(2, 0, 0, 2, 0, 0); const id = wearOf(s), w = WEARS[id]; person(11, 42, { ...face(s.agent, s.id), wear: id, ...w?.skin && { skin: w.skin } }, 'stand', 1) }); return c }

// ---- the look
const named = x => x.name[{ en: 0, uk: 1, pl: 2 }[language]] ?? x.name[0]
const today = () => { const n = new Date(); return Math.floor((n - n.getTimezoneOffset() * 60_000) / 86_400_000) }
function furnish(id) {
  const next = scene(id ?? (keep.get('daily') === 'yes' ? SCENES[today() * 7 % SCENES.length].id : keep.get('place')))
  if (next !== place && !calm && data.sessions.length) wipe = .5
  place = next; petKind = PETS[keep.get('pet')] ? keep.get('pet') : place.pet ?? 'cat'; sky = ['day', 'dusk', 'night'].includes(keep.get('sky')) ? keep.get('sky') : 'auto'
  document.documentElement.style.setProperty('--h', place.hue)
}
wearOf = s => { const own = keep.get(`wear@${s.id}`) || keep.get(`wear:${s.agent}`); return WEARS[own] ? own : place.wear ?? null }

/** What you wrote while an agent was at work: it waits here until the agent has finished. */
const later = new Map(), idle = s => !s.chat?.on && s.state !== 'ask' && !BUSY.includes(s.state)
const wait_ = (s, text) => later.set(s.id, later.has(s.id) ? `${later.get(s.id)}\n\n${text}` : text)
