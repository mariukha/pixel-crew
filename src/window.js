// Finds the window where an agent already runs and brings it to the front. Only macOS lets us do that.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { promisify } from 'node:util'
import { flat } from './session.js'

const run = promisify(execFile)
const BINARY = { claude: 'claude', codex: 'codex', gemini: 'gemini', antigravity: 'agy' }

/** Lines of `ps -axww -o pid=,ppid=,tty=,command=` */
export const processes = text => text.split('\n').flatMap(l => { const m = l.match(/^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+)$/); return m ? [{ pid: +m[1], ppid: +m[2], tty: m[3], command: m[4] }] : [] })

/** Processes of that tool: the program itself, or a script that node runs. */
export function ofTool(list, agent) {
  const name = BINARY[agent]
  return name ? list.filter(p => new RegExp(`^(?:\\S*/)?(?:node|bun)?(?:\\s+--\\S+)*\\s*(?:\\S*/)?${name}(?:\\.js)?(?:\\s|$)`).test(p.command)) : []
}

/** The one that surely belongs to the session. With several in one folder and no other sign, none does. */
export function certain(list, s) {
  const words = flat(s.prompts[0]).slice(0, 60)
  return list.filter(p => p.command.includes(s.id) || (words.length > 12 && flat(p.command).includes(words)))
}
export function choose(list, folders, s) {
  const sure = certain(list, s)
  if (sure.length) return sure.find(p => p.tty !== '??') ?? sure[0]
  const near = list.filter(p => s.cwd && folders.get(p.pid) === s.cwd)
  const windows = new Set(near.map(p => p.tty === '??' ? p.pid : p.tty))
  return windows.size === 1 ? near[0] : null
}

/** The app that a process lives in, such as Terminal or an editor. */
export function appOf(list, p) {
  const all = new Map(list.map(x => [x.pid, x]))
  for (let i = 0; p && i < 30; i++, p = all.get(p.ppid)) { const m = p.command.match(/^(\/.+?\.app)\/Contents\//); if (m) return m[1] }
  return null
}

const TABS = {
  Terminal: `on run argv
tell application "Terminal"
repeat with w in windows
repeat with t in tabs of w
if tty of t is (item 1 of argv) then
set selected of t to true
set index of w to 1
activate
return "yes"
end if
end repeat
end repeat
end tell
end run`,
  iTerm: `on run argv
tell application "iTerm"
repeat with w in windows
repeat with t in tabs of w
repeat with s in sessions of t
if tty of s is (item 1 of argv) then
select w
select t
select s
activate
return "yes"
end if
end repeat
end repeat
end repeat
end tell
end run`,
}

/**
 * Has this session a window? 'yes' when that is certain, 'no', or 'unclear'.
 * alone: no other session of the same tool in the same folder.
 */
export async function hasWindow(s, alone) {
  if (process.platform !== 'darwin') return 'unclear'
  try {
    const { mine, folders, cwd } = await look(s)
    if (certain(mine, s).length) return 'yes'
    const near = mine.filter(p => folders.get(p.pid) === cwd)
    return !near.length ? 'no' : alone ? 'yes' : 'unclear'
  } catch { return 'unclear' }
}

async function look(s) {
  const list = processes((await run('ps', ['-axww', '-o', 'pid=,ppid=,tty=,command='], { maxBuffer: 1 << 25, timeout: 5000 })).stdout)
  // Turns that we run ourselves have no window
  const mine = ofTool(list, s.agent).filter(p => !/ -p | exec --json /.test(p.command)), folders = new Map()
  let cwd = s.cwd, pid
  try { cwd = fs.realpathSync(s.cwd) } catch {}
  if (mine.length) {
    // lsof complains with an error code when one of them has just ended, yet it answers for the rest
    const out = await run('lsof', ['-a', '-d', 'cwd', '-Fpn', '-p', mine.map(p => p.pid).join(',')], { timeout: 5000 }).then(r => r.stdout, e => e.stdout ?? '')
    for (const l of out.split('\n')) { if (l[0] === 'p') pid = +l.slice(1); else if (l[0] === 'n') folders.set(pid, l.slice(1)) }
  }
  return { list, mine, folders, cwd }
}

export async function showWindow(s) {
  if (process.platform !== 'darwin') return false
  try {
    const { list, mine, folders, cwd } = await look(s)
    if (!mine.length) return false
    const p = choose(mine, folders, { ...s, cwd }), app = p && appOf(list, p)
    if (!app) return false
    const name = app.split('/').pop().replace(/\d*\.app$/, '')
    if (TABS[name] && p.tty !== '??') {
      const found = await run('osascript', ['-e', TABS[name], `/dev/${p.tty}`], { timeout: 60_000 }).then(r => r.stdout.trim() === 'yes', () => false)
      if (found) return true
    }
    await run('open', [app], { timeout: 5000 })
    return true
  } catch { return false }
}
