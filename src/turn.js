// One turn of one agent without a window: a message goes in, its answer comes out.
// The agent keeps its own session between turns, so it remembers all it did and heard.
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { flags } from './models.js'
import { forWindows } from './win.js'

// The commands that are always fine: they ask you to let another agent in, or tell what the others do
const OURS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'pixel-crew.js')
const INVITE = ['invite', 'crew', 'read'].map(c => `Bash(node "${OURS}" ${c}:*)`).join(',')
const win = process.platform === 'win32'
const json = text => { try { return JSON.parse(text) } catch { return null } }
const objects = out => out.split('\n').map(json).filter(Boolean)

/**
 * How each tool is asked. `write` may change files, `commands` may run commands without asking.
 * args gives the command line and the id of a new session if we choose it, read gives { text, session, error }.
 */
const TOOLS = {
  claude: {
    bin: 'claude',
    args({ session, write, commands, ...how }) {
      const id = session ?? crypto.randomUUID(), bash = commands ? ['Bash'] : []
      return { id, args: ['-p', '--output-format', 'json', session ? '--resume' : '--session-id', id, ...flags('claude', how),
        ...write ? ['--permission-mode', 'acceptEdits', '--allowedTools', bash.length ? 'Bash' : INVITE] : ['--permission-mode', 'dontAsk', '--tools', ['Read', 'Grep', 'Glob', ...bash].join(','), '--allowedTools', ['Read', 'Grep', 'Glob', ...bash].join(',')]] }
    },
    read(out) {
      const all = json(out), d = Array.isArray(all) ? all.findLast(x => x.type === 'result') : all ?? objects(out).findLast(x => x.type === 'result')
      return d ? { text: d.result, session: d.session_id, denied: d.permission_denials?.map(x => x.tool_name), error: d.is_error || d.subtype !== 'success' ? d.result || d.errors?.join('. ') || d.subtype : null } : {}
    },
  },
  codex: {
    // Its commands run in its own sandbox: they cannot write outside the folder or reach the network.
    bin: 'codex',
    args: ({ session, write, ...how }) => ({ args: ['exec', '--json', '--skip-git-repo-check', ...flags('codex', how), '-s', write ? 'workspace-write' : 'read-only', ...session ? ['resume', session] : [], '-'] }),
    read(out) {
      const all = objects(out), done = all.some(d => d.type === 'turn.completed')
      const failed = all.findLast(d => d.type === 'turn.failed' || d.type === 'error')
      return {
        text: all.findLast(d => d.type === 'item.completed' && d.item?.type === 'agent_message')?.item.text,
        session: all.find(d => d.type === 'thread.started')?.thread_id,
        error: done ? null : failed?.error?.message ?? failed?.message ?? null,
      }
    },
  },
  gemini: {
    bin: 'gemini',
    args({ session, write, commands, ...how }) {
      const id = session ?? crypto.randomUUID()
      return { id, args: ['-p', '', '--output-format', 'json', '--skip-trust', ...flags('gemini', how), '--approval-mode', write ? commands ? 'yolo' : 'auto_edit' : 'plan', session ? '--resume' : '--session-id', id] }
    },
    read(out) { const d = json(out.slice(out.indexOf('{'))); return d ? { text: d.response, session: d.session_id, error: d.error?.message ?? null } : {} },
  },
  antigravity: {
    bin: 'agy',
    args: ({ session, write, commands, ...how }, prompt) => ({ silent: true, args: ['-p', prompt, '--output-format', 'json', ...flags('antigravity', how), '--mode', write ? commands ? 'auto' : 'accept-edits' : 'plan', ...session ? ['--conversation', session] : []] }),
    read(out) { const d = json(out.slice(out.indexOf('{'))); return d ? { text: d.response, session: d.conversation_id, error: d.status === 'SUCCESS' ? null : d.error || d.status } : {} },
  },
}
export const canTeam = agent => Object.hasOwn(TOOLS, agent)

/** Starts a turn. The answer is a promise, stop() ends the agent and all it started. */
export function turn(agent, options, prompt) {
  const tool = TOOLS[agent], { args, id, silent } = tool.args(options, prompt)
  // An agent started from inside another one must not think that it is the same session
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDECODE|PIXEL_CREW_QUIET|CLAUDE_CODE_(ENTRYPOINT|SESSION|SSE)|CODEX_(THREAD|SANDBOX))/.test(k)))
  if (!options.asks) env.PIXEL_CREW_QUIET = '1' // nobody sits by a team, so it does not wait for an OK
  let child, stopped = false
  const stop = () => {
    stopped = true
    if (!child?.pid || child.exitCode !== null) return
    if (win) return void spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' }).on('error', () => {})
    const kill = signal => { try { process.kill(-child.pid, signal) } catch {} }
    kill('SIGTERM'); setTimeout(kill, 4000, 'SIGKILL').unref()
  }
  const answer = new Promise(ok => {
    let out = '', err = ''
    const [bin, list, more] = win ? forWindows(tool.bin, args, env) : [tool.bin, args, {}]
    child = spawn(bin, list, { cwd: options.cwd, env, detached: !win, windowsHide: true, ...more, stdio: ['pipe', 'pipe', 'pipe'] })
    const end = r => { clearTimeout(limit); ok({ session: options.session ?? id ?? null, ...r }) }
    const limit = setTimeout(() => { err = 'It worked for an hour without an answer and was stopped'; stop(); stopped = false }, options.time ?? 3_600_000)
    if (id) options.begun?.(id)
    let told = Boolean(id)
    child.stdout.setEncoding('utf8').on('data', d => {
      out += d
      // Codex chooses the id itself and says it in the first line
      if (!told && out.includes('\n')) { told = true; const first = tool.read(out).session; if (first) options.begun?.(first) }
      if (out.length > 5e7) out = out.slice(-2.5e7)
    })
    child.stderr.setEncoding('utf8').on('data', d => { err = (err + d).slice(-4000) })
    child.stdin.on('error', () => {}).end(silent ? '' : prompt)
    child.on('error', e => end({ error: options.cwd && !fs.existsSync(options.cwd) ? `The folder is gone: ${options.cwd}` : e.code === 'ENOENT' ? `The command ${tool.bin} was not found` : e.message }))
    child.on('close', code => {
      const got = tool.read(out), text = got.text?.trim(), session = got.session ?? undefined
      if (stopped) return end({ stopped: true, ...session && { session } })
      const error = got.error || (code ? err.trim().split('\n').slice(-3).join(' ') || `${tool.bin} ended with code ${code}` : text ? null : 'It gave no answer')
      end({ text, error, ...got.denied?.length && { denied: got.denied }, ...session && { session } })
    })
  })
  return { answer, stop }
}
