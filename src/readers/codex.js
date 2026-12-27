// Codex: ~/.codex/sessions/<year>/<month>/<day>/rollout-*.jsonl
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { answer, ask, begin, changed, describe, finish, oneLine, set, touch } from '../session.js'
import { list } from '../files.js'

export const name = 'Codex'
export const command = 'codex'
const root = () => path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions')
export const installed = () => fs.existsSync(root())
export const files = since => list(root(), 4, f => f.endsWith('.jsonl'), since).map(f => ({ ...f, id: path.basename(f.file, '.jsonl').slice(-36) }))
export const resume = id => `codex resume ${id}`

const json = text => { try { return JSON.parse(text) } catch { return {} } }

export function apply(s, d) {
  const p = d.payload
  if (!p) return
  touch(s, d.timestamp)
  if (d.type === 'session_meta') {
    s.cwd ||= p.cwd ?? ''
    s.hidden = Boolean(p.source?.subagent)
    s.parent = p.source?.subagent?.thread_spawn?.parent_thread_id ?? null
  } else if (d.type === 'turn_context') { s.cwd ||= p.cwd ?? ''; if (p.model) s.model = [p.model, p.effort].filter(Boolean).join(', ') }
  else if (d.type === 'event_msg') event(s, p)
  else if (d.type === 'response_item') item(s, p)
}

function event(s, p) {
  switch (p.type) {
    case 'user_message': return ask(s, p.message)
    case 'agent_message': return answer(s, p.message)
    case 'task_started': case 'turn_started': return set(s, 'think')
    case 'task_complete': case 'turn_complete':
      s.pending.clear()
      answer(s, p.last_agent_message)
      if (s.state !== 'limit' && s.state !== 'error') set(s, 'done')
      return
    case 'turn_aborted': s.pending.clear(); return set(s, 'stopped', 'You interrupted it')
    case 'error':
      if (/usage_limit/.test(JSON.stringify(p.codex_error_info ?? '')) || /usage limit/i.test(p.message ?? '')) {
        s.resets = s.spring?.find(l => l.left === 0)?.resets ?? null
        return set(s, 'limit', 'Out of limit')
      }
      return set(s, 'error', oneLine(p.message) || 'Codex reported an error')
    case 'token_count': {
      const all = p.info?.total_token_usage, last = p.info?.last_token_usage
      if (all) s.used = Math.max(0, (all.input_tokens ?? 0) - (all.cached_input_tokens ?? 0)) + (all.output_tokens ?? 0)
      if (last) s.context = last.input_tokens ?? 0
      const limits = p.rate_limits
      if (!limits || (limits.limit_id && limits.limit_id !== 'codex')) return
      s.spring = [limits.primary, limits.secondary].filter(Boolean).map(l => ({
        label: span(l.window_minutes), left: Math.max(0, Math.round(100 - (l.used_percent ?? 0))), resets: l.resets_at ? l.resets_at * 1000 : null,
      }))
      s.springAt = s.updated
    }
  }
}

const span = min => !min ? 'limit' : min >= 1440 ? min === 10080 ? 'week' : `${Math.round(min / 1440)} days` : `${Math.round(min / 60)} hours`

function item(s, p) {
  if (p.type === 'message' && p.role === 'user') {
    // A picture is wrapped in marks of its own and may come before the words
    const parts = (p.content ?? []).map(c => c.text ?? ''), picture = /^\s*(<\/?image\b[^>]*>\s*$|Codex could not read the local image at )/, words = parts.filter(t => !picture.test(t)).join('\n').trim()
    const text = words || (parts.some(t => picture.test(t)) ? 'A picture' : '')
    if (text && !/^(<|# AGENTS\.md)/.test(text) && s.prompts.at(-1) !== text) ask(s, text)
  } else if (p.type === 'message' && p.role === 'assistant') {
    answer(s, (p.content ?? []).map(c => c.text ?? '').join('\n'))
  } else if (p.type === 'function_call') {
    const args = json(p.arguments)
    begin(s, p.call_id, { ...describe(p.name, args), escalated: args.sandbox_permissions === 'require_escalated' || args.with_escalated_permissions === true })
  } else if (p.type === 'custom_tool_call') {
    const touched = [...String(p.input ?? '').matchAll(/^\*\*\* (?:Update|Add) File: (.+)$/gm)].map(m => m[1].trim())
    touched.forEach(f => changed(s, f))
    begin(s, p.call_id, describe(p.name, { path: touched.at(-1) }))
  } else if (p.type === 'local_shell_call') begin(s, p.call_id, describe('shell', { command: p.action?.command }))
  else if (/_output$/.test(p.type ?? '')) {
    const output = typeof p.output === 'string' ? p.output : JSON.stringify(p.output ?? '')
    const code = output.match(/(?:exited with code|exit_code\\?"?:) ?(\d+)/)
    finish(s, p.call_id, !code || code[1] === '0')
  }
}
