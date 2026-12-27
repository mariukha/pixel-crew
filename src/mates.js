// What agents may ask about each other. It costs them little: a few lines about everyone, and a note of a page about one.
import { saveBrief, wholeTalk, writeBrief } from './brief.js'
import { pageKey } from './crew.js'
import { BUSY, oneLine } from './session.js'
import { READERS, Watcher } from './watch.js'

const me = () => process.env.CLAUDE_CODE_SESSION_ID || process.env.CODEX_THREAD_ID || null

/** Asks the program that runs already, which has everything at hand. Null when none does. */
async function ask(port, what, body) {
  const root = `http://localhost:${port}`, headers = { origin: root, cookie: `crew${port}=${pageKey()}`, 'content-type': 'application/json' }
  try {
    const r = await fetch(`${root}/api/${what}`, { headers, signal: AbortSignal.timeout(6000), ...body && { method: 'POST', body: JSON.stringify(body) } })
    const d = r.ok ? await r.json() : null
    return d?.demo ? null : d
  } catch { return null }
}
async function everyone(port) {
  const there = await ask(port, 'state')
  if (there) return { sessions: there.sessions, find: null }
  const w = new Watcher({ hours: 6 })
  return { sessions: w.look().sessions, find: id => w.find(id) }
}
const called = s => s.name || s.title || s.project
/** The end of an id: the beginnings of those of Codex are alike when they were made at about the same time. */
const short = id => `${id.split(':')[0]}:${id.slice(-8)}`
const within = (a, b) => { const [x, y] = [a, b].map(d => `${d ?? ''}`.replaceAll('\\', '/')); return Boolean(x && y) && (x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`)) }

export async function whoIsHere(port, cwd = process.cwd(), now = Date.now()) {
  const mine = me(), { sessions } = await everyone(port)
  const rows = sessions.filter(s => s.id !== `claude:${mine}` && s.id !== `codex:${mine}` && (BUSY.has(s.state) || s.state === 'ask' || now - s.updated < 3 * 3_600_000))
    .sort((a, b) => within(b.cwd, cwd) - within(a.cwd, cwd) || BUSY.has(b.state) - BUSY.has(a.state) || b.updated - a.updated)
  if (!rows.length) return 'Nobody else has worked in the last three hours.'
  const lines = rows.slice(0, 12).map(s => {
    const files = s.files.slice(-5).map(f => f.startsWith(`${s.cwd}/`) || f.startsWith(`${s.cwd}\\`) ? f.slice(s.cwd.length + 1) : f)
    return `- ${short(s.id)} "${oneLine(called(s).split(/ ## /)[0], 60)}" ${BUSY.has(s.state) ? 'WORKS NOW' : s.state}${within(s.cwd, cwd) ? ', in this folder' : `, in ${s.cwd || '?'}`}${files.length ? `, changed ${files.join(', ')}${s.files.length > 5 ? ` and ${s.files.length - 5} more` : ''}` : ''}`
  })
  return `${lines.join('\n')}${rows.length > 12 ? `\nand ${rows.length - 12} more` : ''}`
}

/** The note about one agent, without a task for whoever reads it. */
export async function mateText(s) {
  const from = READERS[s.agent].name, text = (await writeBrief(s, from)).replace(/^.*\n\n/, '')
  let file = null
  try { file = saveBrief(wholeTalk(s, from), 'talk', '-talk') } catch {} // a closed sandbox cannot write there
  return `${text.length > 9000 ? `${text.slice(0, 9000)}\n[cut here]\n` : text}${file ? `\nThe whole conversation is in ${file}. It is long, so search in it instead of reading all of it.\n` : ''}`
}
export async function readOther(who, port) {
  const words = String(who ?? '').trim().toLowerCase()
  if (!words) throw new Error('Say whom: pixel-crew read "name", or its id from pixel-crew crew')
  const mine = me(), { sessions, find } = await everyone(port), all = sessions.filter(s => s.agent !== 'own' && !(mine && s.id.endsWith(mine)))
  const hit = [s => [s.id, short(s.id)].some(id => id.toLowerCase() === words), s => called(s).toLowerCase() === words, s => `${called(s)} ${s.project}`.toLowerCase().includes(words), s => s.agent === words].map(f => all.filter(f)).find(l => l.length)
  if (!hit) throw new Error(`Nobody is called "${who}". See pixel-crew crew`)
  const [s] = hit // the newest
  const text = find ? await mateText(find(s.id)) : (await ask(port, 'mate', { session: s.id }))?.text
  if (!text) throw new Error('It is no longer in the logs')
  return `${hit.length > 1 ? `${hit.length} fit, this is the newest.\n\n` : ''}${text}`
}
