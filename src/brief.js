import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { home } from './crew.js'
import { flags } from './models.js'
import { settle } from './session.js'

const run = promisify(execFile)

const SECRETS = [
  /\b(sk|pk|rk)[-_][A-Za-z0-9_-]{16,}/g, /\bgh[pousr]_[A-Za-z0-9]{20,}/g, /\bgithub_pat_\w{20,}/g, /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[\w-]{30,}/g, /\bxox[abprs]-[\w-]{10,}/g, /\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /(\w+:\/\/[^\s:/@]+:)[^\s@/]{3,}(?=@)/g, /(\bBearer\s+)[\w.~+/=-]{16,}/gi,
  /((?:password|passwd|secret|token|api_?key)["']?\s*[=:]\s*["']?)[^\s"']{6,}/gi,
]
export const hideSecrets = text => SECRETS.reduce((t, r) => t.replace(r, (m, keep) => (/[=:]|bearer/i.test(String(keep)) ? keep : '') + '[hidden]'), text)

const cut = (text, max) => text.length > max ? text.slice(0, max).trimEnd() + '\n[cut here]' : text
const quote = text => text.split('\n').map(l => `> ${l}`).join('\n')

async function git(cwd, ...args) {
  if (!cwd || !fs.existsSync(cwd)) return ''
  try { return (await run('git', ['-c', 'core.fsmonitor=false', '--no-optional-locks', ...args], { cwd, timeout: 8000, maxBuffer: 1 << 20 })).stdout.trimEnd() } catch { return '' }
}

const JOBS = {
  go_on: 'Pick this work up where it stopped and finish it.',
  review: 'Review this work. Do not change any files. Look for bugs, missed cases and claims that are not true, and list what you find, worst first.',
}

/** The note one agent leaves for the next. Nothing in it is guessed: it is all from the log and from git. */
export async function writeBrief(s, from, job = 'go_on') {
  const now = settle(s)
  const [branch, status, stat] = await Promise.all([git(s.cwd, 'branch', '--show-current'), git(s.cwd, 'status', '--short'), git(s.cwd, 'diff', '--stat', 'HEAD')])
  const parts = [JOBS[job] ?? JOBS.go_on, `${from} worked on it before you in ${s.cwd || 'an unknown folder'}${branch ? `, on the branch ${branch}` : ''}. This note was put together from its log. Check the files themselves before you rely on it.`]
  const asked = s.prompts.length > 6 ? [s.prompts[0], ...s.prompts.slice(-5)] : s.prompts
  parts.push('## What the user asked for, oldest first', asked.map(p => quote(cut(p, 1500))).join('\n\n'))
  if (s.reply) parts.push(`## The last thing ${from} said`, quote(cut(s.reply, 3000)))
  if (now.state !== 'done') parts.push('## Where it stopped', now.detail || 'In the middle of its turn.')
  if (s.files.length) parts.push('## Files it changed', s.files.slice(-30).map(f => `- ${s.cwd && f.startsWith(s.cwd + path.sep) ? path.relative(s.cwd, f) : f}`).join('\n'))
  const commands = s.commands.slice(-8)
  if (commands.length) parts.push('## The last commands it ran', commands.map(c => `- \`${c.text.replaceAll('`', "'")}\`${c.ok === false ? ' (failed)' : c.ok === null ? ' (did not finish)' : ''}`).join('\n'))
  if (status) parts.push('## Changes not committed yet', '```\n' + cut(status, 2000) + (stat ? '\n\n' + cut(stat, 2000) : '') + '\n```')
  return hideSecrets(parts.join('\n\n')) + '\n'
}

/** The whole conversation as text. Not the contents of files: those the next agent reads itself. */
export function wholeTalk(s, from) {
  const names = { user: 'User', agent: from, did: null }
  const lines = s.talk.map(t => names[t.who] ? `## ${names[t.who]}\n\n${t.text}` : `- ${t.text}`)
  return hideSecrets(`# The conversation with ${from}\n\n${s.cut ? 'It was very long, so its beginning is missing.\n\n' : ''}${lines.join('\n\n')}`) + '\n'
}

export const START = { claude: 'claude', codex: 'codex', gemini: 'gemini -i', antigravity: 'agy -i' }
const sh = text => `'${text.replaceAll("'", "'\\''")}'`
const ps = text => `'${text.replaceAll("'", "''")}'`

/** What an agent started in a terminal hears first. Its session is known by these words. */
export const firstWords = (file, platform = process.platform) => platform === 'win32' ? `Read the file ${file} and do what it says` : null
export function startCommand(agent, cwd, file, platform = process.platform, how = {}) {
  const [bin, ...rest] = START[agent].split(' '), start = [bin, ...flags(agent, how).map(f => /^[\w.=-]+$/.test(f) ? f : platform === 'win32' ? ps(f) : sh(f)), ...rest].join(' ')
  // PowerShell loses quotes and foreign letters on the way to a program, so there the agent reads the file itself
  if (platform === 'win32') return `${cwd ? `cd ${ps(cwd)}; ` : ''}${start} ${ps(firstWords(file, platform))}`
  return `${cwd ? `cd ${sh(cwd)} && ` : ''}${start} "$(cat ${sh(file)})"`
}

/** A session opens again only from its own folder. */
export const inFolder = (cwd, command, platform = process.platform) => !cwd ? command : platform === 'win32' ? `cd ${ps(cwd)}; ${command}` : `cd ${sh(cwd)} && ${command}`

export function saveBrief(text, project, kind = '') {
  const dir = path.join(home(), 'briefs')
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const stamp = new Date().toISOString().slice(0, 23).replace(/[:.T]/g, '-')
  const file = path.join(dir, `${stamp}-${project.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 40) || 'work'}${kind}.md`)
  fs.writeFileSync(file, text, { mode: 0o600 })
  return file
}
