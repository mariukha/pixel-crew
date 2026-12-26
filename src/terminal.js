import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { home } from './crew.js'

const start = (cmd, args) => new Promise(ok => {
  const p = spawn(cmd, args, { detached: true, stdio: 'ignore' })
  p.once('error', () => ok(false)); p.once('spawn', () => { p.unref(); ok(true) })
})

/** Opens a terminal window and runs the command there. False when no terminal was found. */
export async function openTerminal(command) {
  const dir = path.join(home(), 'run'), win = process.platform === 'win32', mac = process.platform === 'darwin'
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  for (const f of fs.readdirSync(dir)) if (Date.now() - fs.statSync(path.join(dir, f)).mtimeMs > 86_400_000) fs.rmSync(path.join(dir, f))
  const file = path.join(dir, `${Date.now()}.${win ? 'ps1' : 'command'}`)
  // Windows PowerShell reads the file as UTF-8 only with this mark in front
  fs.writeFileSync(file, win ? `\ufeff${command}\r\n` : `#!/bin/sh\n${command}\nexec "\${SHELL:-/bin/sh}"\n`, { mode: 0o700 })
  if (mac) return start('open', [file])
  if (win) return start('cmd', ['/c', 'start', '', 'powershell', '-NoExit', '-ExecutionPolicy', 'Bypass', '-File', file])
  if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return false
  for (const [cmd, flag] of [['x-terminal-emulator', '-e'], ['gnome-terminal', '--'], ['konsole', '-e'], ['xterm', '-e']]) if (await start(cmd, [flag, file])) return true
  return false
}
