// Antigravity CLI (agy): ~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { answer, ask, begin, describe, oneLine, set, touch } from '../session.js'
import { list } from '../files.js'

export const name = 'Antigravity'
export const command = 'agy'
const home = () => process.env.ANTIGRAVITY_HOME || path.join(os.homedir(), '.gemini', 'antigravity-cli')
export const installed = () => fs.existsSync(home())
export const resume = id => `agy --conversation ${id}`

export function files(since) {
  const found = list(path.join(home(), 'brain'), 4, f => /[\\/]logs[\\/]transcript\.jsonl$/.test(f), since)
  if (!found.length) return []
  const folders = new Map()
  try {
    for (const line of fs.readFileSync(path.join(home(), 'history.jsonl'), 'utf8').split('\n')) {
      try { const d = JSON.parse(line); if (d.workspace) folders.set(d.conversationId, d.workspace) } catch {}
    }
  } catch {}
  return found.map(f => {
    const id = path.relative(path.join(home(), 'brain'), f.file).split(path.sep)[0]
    return { ...f, id, cwd: folders.get(id) }
  })
}

// Arguments arrive with their quotes still on.
const plain = args => Object.fromEntries(Object.entries(args ?? {}).map(([k, v]) => [k, typeof v === 'string' ? v.replace(/^"([\s\S]*)"$/, '$1') : v]))

export function apply(s, d) {
  touch(s, d.created_at ?? d.timestamp)
  const text = typeof d.content === 'string' ? d.content : ''
  if (d.type === 'USER_INPUT') ask(s, text.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/)?.[1] ?? text)
  else if (d.type === 'SYSTEM_MESSAGE') { if (d.step_index === 0) s.hidden = true }
  else if (d.type === 'PLANNER_RESPONSE') {
    s.pending.clear()
    if (d.status === 'ERROR') return /quota|limit/i.test(text) ? set(s, 'limit', 'Out of limit') : set(s, 'error', oneLine(text) || 'It reported an error')
    answer(s, text)
    const calls = d.tool_calls ?? []
    calls.forEach((c, i) => begin(s, `${d.step_index}:${i}`, describe(c.name, plain(c.args))))
    if (!calls.length) set(s, text.trim() ? 'done' : 'think')
  } else if (s.pending.size) { s.pending.clear(); set(s, 'think') }
}

/** agy tells its limits only when asked, so ask rarely. */
export function spring(done) {
  execFile('agy', ['usage'], { timeout: 60_000 }, (error, out) => done(error ? null : parseUsage(out)))
}

export function parseUsage(out) {
  return [['5 hours', 'Five Hour'], ['week', 'Weekly']].flatMap(([label, words]) => {
    const m = out.match(new RegExp(`Gemini Models\\s+${words} Limit Remaining\\s+(\\d+)%\\s*(\\S*)`))
    return m ? [{ label, left: +m[1], resets: Date.parse(m[2]) || null }] : []
  })
}
