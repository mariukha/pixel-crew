// "May I run this?" Agents ask it in their windows. With one line in the settings of Claude Code and Codex they ask on the page too.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { home } from './crew.js'

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), 'hook.mjs')
/** Codex trusts exactly this command, so it stays the same when the program is updated or moved. */
const script = () => path.join(home(), 'hook.mjs')
const PLACES = {
  claude: () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'settings.json'),
  codex: () => path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'hooks.json'),
}
const used = () => Object.entries(PLACES).map(([agent, f]) => [agent, f()]).filter(([, f]) => fs.existsSync(path.dirname(f)))
const entry = agent => ({ hooks: [{ type: 'command', command: `node "${script().replaceAll('\\', '/')}" ${agent}`, timeout: 600, statusMessage: 'Asking on the page of Pixel Crew' }] })
const ours = x => x?.hooks?.some(h => String(h.command).includes('hook.mjs') && /pixel-crew|hook\.mjs" (claude|codex)$/.test(h.command))
function settings(file) {
  let text
  try { text = fs.readFileSync(file, 'utf8') } catch (e) { if (e.code === 'ENOENT') return {}; throw e }
  if (!text.trim()) return {}
  let data
  try { data = JSON.parse(text) } catch {}
  if (!data || typeof data !== 'object' || Array.isArray(data) || (data.hooks !== undefined && (typeof data.hooks !== 'object' || !data.hooks || Array.isArray(data.hooks)))) throw Object.assign(new Error(`I cannot read ${file}, so I have not changed it`), { code: 409 })
  return data
}
function save(file, data) {
  let real = file, mode = 0o600
  try { real = fs.realpathSync(file); mode = fs.statSync(real).mode & 0o777 } catch {}
  const next = `${real}.${process.pid}.tmp`
  fs.writeFileSync(next, `${JSON.stringify(data, null, 2)}\n`, { mode }); fs.renameSync(next, real)
}

let known = { at: 0 }
/** Do they ask on the page? True, false, or null when neither tool is here. */
export function asking() {
  if (Date.now() - known.at < 5000 && known.home === home()) return known.is
  const is = (all => all.length ? all.every(([, f]) => { try { return Boolean(settings(f).hooks?.PermissionRequest?.some(ours)) } catch { return true } }) : null)(used())
  known = { at: Date.now(), home: home(), is }
  return is
}
export function setAsking(yes) {
  const all = used().map(([agent, f]) => [agent, f, settings(f)]) // all are read first, so that a broken one stops us before anything has changed
  if (yes) { fs.mkdirSync(home(), { recursive: true, mode: 0o700 }); fs.copyFileSync(HOOK, script()) }
  for (const [agent, file, data] of all) {
    const others = (data.hooks?.PermissionRequest ?? []).filter(x => !ours(x))
    if (!yes && others.length === (data.hooks?.PermissionRequest ?? []).length) continue
    const list = yes ? [...others, entry(agent)] : others
    data.hooks = { ...data.hooks, PermissionRequest: list }
    if (!list.length) delete data.hooks.PermissionRequest
    if (!Object.keys(data.hooks).length) delete data.hooks
    save(file, data)
  }
  known.at = 0
  return all.map(([, f]) => f)
}
/** After an update the script in the folder of the user becomes the new one. */
export function refreshHook() { try { if (fs.existsSync(script())) fs.copyFileSync(HOOK, script()) } catch {} }
/** Where the script finds the page. */
export function tellPort(port) { fs.mkdirSync(home(), { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(home(), 'open.json'), JSON.stringify({ port }), { mode: 0o600 }) }

// Characters that are not seen or turn the text around could make a command look like another one
const plain = t => String(t).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
/** What the agent wants to do, in full. */
export function wish(tool, input) {
  const i = input && typeof input === 'object' ? input : {}, { description, ...rest } = i
  const text = typeof i.command === 'string' ? i.command
    : typeof i.file_path === 'string' ? [i.file_path, ...typeof i.content === 'string' ? [i.content] : [], ...(Array.isArray(i.edits) ? i.edits : typeof i.old_string === 'string' ? [i] : []).map(e => `- ${String(e.old_string).replaceAll('\n', '\n- ')}\n+ ${String(e.new_string).replaceAll('\n', '\n+ ')}`)].join('\n\n')
    : Object.keys(rest).length ? JSON.stringify(rest, null, 2) : ''
  return { tool: plain(tool ?? '').slice(0, 100), text: plain(text), why: typeof description === 'string' ? plain(description).slice(0, 500) : '' }
}

const LONGEST = 60_000
export class Asks {
  /** Claude asks here and in its window at once. Codex is silent in its window while it waits, so it waits only briefly and only when you look at the page. */
  constructor({ patience = { claude: 590_000, codex: 40_000 } } = {}) { Object.assign(this, { patience, all: new Map(), seen: 0 }) }

  /** The page says that it is in sight. */
  look() { this.seen = Date.now() }
  add({ agent, session, cwd, tool, input }) {
    const w = wish(tool, input)
    if (!Object.hasOwn(this.patience, agent) || typeof session !== 'string' || !w.text || w.text.length > LONGEST) return { answer: Promise.resolve(null), drop() {} }
    if (agent === 'codex' && Date.now() - this.seen > 4000) return { answer: Promise.resolve(null), drop() {} }
    const id = crypto.randomUUID(), at = Date.now()
    let end
    const answer = new Promise(ok => { end = ok })
    const timer = setTimeout(() => this.answer(id, null), this.patience[agent])
    const watch = agent === 'codex' && setInterval(() => { if (Date.now() - this.seen > 5000) this.answer(id, null) }, 500)
    this.all.set(id, { id, at, session: `${agent}:${session}`, cwd: typeof cwd === 'string' ? cwd : '', ...w, until: agent === 'codex' ? at + this.patience.codex : null, end: v => { clearTimeout(timer); clearInterval(watch); end(v) } })
    return { answer, drop: () => this.answer(id, null) }
  }
  answer(id, value) { const a = this.all.get(id); if (!a) return false; this.all.delete(id); a.end(value); return true }
  /** What still waits. When the log of a session goes on, it was answered in the window. */
  waiting(find = () => null) {
    for (const a of this.all.values()) { const s = find(a.session); if (s && s.updated > a.at + 1500) this.answer(a.id, null) }
    return [...this.all.values()].map(({ end, ...a }) => a)
  }
  close() { for (const id of [...this.all.keys()]) this.answer(id, null) }
}
