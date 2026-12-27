// Programs from npm are batch files on Windows. Those need cmd, and cmd reads quotes and signs in its own way.
import fs from 'node:fs'
import path from 'node:path'

/** The whole path of a program, or null. */
export function onPath(bin, env = process.env, there = fs.existsSync) {
  const dirs = (Object.entries(env).find(([k]) => k.toLowerCase() === 'path')?.[1] ?? '').split(';').filter(Boolean)
  for (const dir of dirs) for (const ext of ['.exe', '.cmd', '.bat']) { const f = path.win32.join(dir, bin + ext); if (there(f)) return f }
  return null
}
// A batch file hands its arguments on, so they are read twice and each sign is guarded twice
const guard = t => t.replace(/[()\][%!^"`<>&|;, *?]/g, '^$&')
export const quoted = arg => guard(guard(`"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')}"`))
/** What to give to spawn: [program, arguments, more options]. */
export function forWindows(bin, args, env = process.env, there) {
  const file = onPath(bin, env, there)
  if (!file || file.endsWith('.exe')) return [file ?? bin, args, {}]
  return [env.ComSpec ?? env.comspec ?? 'cmd.exe', ['/d', '/s', '/c', `"${[guard(file), ...args.map(quoted)].join(' ')}"`], { windowsVerbatimArguments: true }]
}
