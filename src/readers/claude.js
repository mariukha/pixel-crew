// Claude Code: ~/.claude/projects/<folder>/<session>.jsonl
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { answer, ask, begin, describe, finish, oneLine, set, touch } from '../session.js'
import { list } from '../files.js'

export const name = 'Claude Code'
export const command = 'claude'
const root = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects')
export const installed = () => fs.existsSync(root())
export const files = since => list(root(), 2, f => f.endsWith('.jsonl'), since).map(f => ({ ...f, id: path.basename(f.file, '.jsonl') }))

/** Helpers write to <session>/subagents/. A fresh file is a helper at work. */
export function helpers(now) {
  const count = new Map()
  for (const f of list(root(), 4, f => /[\\/]subagents[\\/][^\\/]+\.jsonl$/.test(f), now - 40_000)) {
    const id = path.basename(path.dirname(path.dirname(f.file)))
    count.set(id, (count.get(id) ?? 0) + 1)
  }
  return count
}
export const resume = id => `claude --resume ${id}`

const textOf = content => typeof content === 'string' ? content : (content ?? []).filter(c => c.type === 'text').map(c => c.text).join('\n')

export function apply(s, d) {
  if (d.isSidechain) return
  if (d.type === 'custom-title') { s.title = oneLine(d.customTitle); s.named = true; return }
  if (d.type === 'ai-title') { if (!s.named) s.title = oneLine(d.aiTitle); return }
  if (d.cwd && !s.cwd) s.cwd = d.cwd
  if (d.type === 'user' || d.type === 'assistant' || d.type === 'system') touch(s, d.timestamp)

  if (d.type === 'user') {
    const results = Array.isArray(d.message?.content) ? d.message.content.filter(c => c.type === 'tool_result') : []
    for (const r of results) finish(s, r.tool_use_id, !r.is_error)
    if (results.length || d.isMeta || d.isCompactSummary) return
    const text = textOf(d.message?.content).trim()
    if (text.startsWith('[Request interrupted')) { s.pending.clear(); return set(s, 'stopped', 'You interrupted it') }
    if (/^<(command-|local-command|bash-|task-notification)|^Caveat:/.test(text)) return
    ask(s, text)
  } else if (d.type === 'assistant') {
    if (d.message?.model && d.message.model !== '<synthetic>') s.model = d.message.model
    const u = d.message?.usage
    if (u && !d.isApiErrorMessage) {
      // One answer is written in several lines, each with the same count
      const own = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.output_tokens ?? 0)
      s.used += own - (s.lastUse?.id === d.message.id ? s.lastUse.own : 0); s.lastUse = { id: d.message.id, own }
      s.context = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)
    }
    const text = textOf(d.message?.content).trim()
    if (d.message?.model === '<synthetic>' && text === 'No response requested.') return
    if (d.isApiErrorMessage) {
      if (d.error === 'rate_limit' || /limit reached|hit your .*limit/i.test(text)) {
        s.resets = resetTime(text, s.updated)
        return set(s, 'limit', 'Out of limit')
      }
      return set(s, 'error', oneLine(text) || 'The API returned an error')
    }
    answer(s, text)
    for (const c of d.message?.content ?? []) if (c.type === 'tool_use') begin(s, c.id, describe(c.name, c.input))
    if (!s.pending.size) set(s, d.message?.stop_reason === 'end_turn' && text ? 'done' : 'think')
  } else if (d.type === 'system' && d.subtype === 'turn_duration' && !s.pending.size) set(s, 'done')
}

/** "resets 3pm" or "resets 11:30am" becomes a time after the message was written. */
export function resetTime(text, from) {
  const epoch = text.match(/\|(\d{10})\b/)
  if (epoch) return epoch[1] * 1000
  const m = text.match(/resets?(?: at)? (\d{1,2})(?::(\d\d))? ?(am|pm)/i)
  if (!m) return null
  const at = new Date(from)
  at.setHours(m[1] % 12 + (m[3].toLowerCase() === 'pm' ? 12 : 0), +(m[2] ?? 0), 0, 0)
  if (at <= from) at.setDate(at.getDate() + 1)
  return +at
}
