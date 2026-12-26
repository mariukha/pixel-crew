// Gemini CLI: ~/.gemini/tmp/<project>/chats/session-*.jsonl, or one .json file in older versions
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { answer, ask, begin, describe, finish, oneLine, set, touch } from '../session.js'
import { list } from '../files.js'

export const name = 'Gemini CLI'
export const command = 'gemini'
const home = () => path.join(process.env.GEMINI_CLI_HOME || os.homedir(), '.gemini')
const root = () => path.join(home(), 'tmp')
export const installed = () => fs.existsSync(root())
export const resume = id => `gemini --resume ${id}`

export function files(since) {
  const found = list(root(), 3, f => /[\\/]chats[\\/]session-[^\\/]*\.jsonl?$/.test(f), since)
  if (!found.length) return []
  const folders = projects()
  return found.map(f => {
    const slug = path.basename(path.dirname(path.dirname(f.file)))
    return { ...f, id: path.basename(f.file).replace(/\.jsonl?$/, ''), cwd: folders.get(slug), whole: f.file.endsWith('.json') }
  })
}

function projects() {
  const map = new Map()
  try {
    for (const [dir, slug] of Object.entries(JSON.parse(fs.readFileSync(path.join(home(), 'projects.json'), 'utf8')).projects ?? {})) {
      map.set(slug, dir)
      map.set(crypto.createHash('sha256').update(dir).digest('hex'), dir)
    }
  } catch {}
  return map
}

const textOf = c => c == null ? '' : typeof c === 'string' ? c : Array.isArray(c) ? c.map(textOf).join('') : c.text ?? ''

export function apply(s, d) {
  const meta = d.$set ?? (d.sessionId && !d.type ? d : null)
  if (meta) {
    if (meta.sessionId) s.id = meta.sessionId
    if (meta.kind === 'subagent') s.hidden = true
    if (meta.directories?.[0]) s.cwd ||= meta.directories[0]
    if (meta.summary) s.title = oneLine(meta.summary)
    for (const m of meta.messages ?? []) apply(s, m)
    return
  }
  if (!d.type) return
  touch(s, d.timestamp)
  const text = textOf(d.displayContent ?? d.content).trim()
  // A message is written again in full each time one of its tools moves on.
  if (d.type === 'user') { if (text && !/^(\/|<session_context>)/.test(text) && s.lastUser !== d.id) { s.lastUser = d.id; ask(s, text) } }
  else if (d.type === 'gemini') {
    if (d.model) s.model = d.model
    if (d.tokens) {
      const t = d.tokens, own = Math.max(0, (t.input ?? 0) - (t.cached ?? 0)) + (t.output ?? 0) + (t.thoughts ?? 0)
      s.used += own - (s.lastUse?.id === d.id ? s.lastUse.own : 0); s.lastUse = { id: d.id, own }; s.context = t.input ?? 0
    }
    answer(s, text)
    const calls = d.toolCalls ?? []
    for (const c of calls) {
      const key = c.id ?? `${d.id}:${c.name}`
      const over = ['success', 'error', 'cancelled'].includes(c.status)
      s.seen ??= new Set()
      if (!s.seen.has(key)) { s.seen.add(key); begin(s, key, describe(c.name, c.args)) }
      if (over) finish(s, key, c.status === 'success')
      else if (c.status === 'awaiting_approval') set(s, 'ask', `Wants your OK: ${describe(c.name, c.args).detail}`)
    }
    if (!calls.length) set(s, text ? 'done' : 'think')
  } else if (d.type === 'error') {
    if (/quota|limit/i.test(text)) set(s, 'limit', 'Out of limit')
    else set(s, 'error', oneLine(text) || 'Gemini reported an error')
  }
}
