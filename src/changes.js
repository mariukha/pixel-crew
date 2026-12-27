// What really changed in a folder, seen by git. The repository stays untouched: the index and all new objects are kept elsewhere.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)

export class Changes {
  constructor(cwd, dir) { Object.assign(this, { cwd, dir }) }

  async git(...args) {
    const { stdout } = await run('git', ['-c', 'core.fsmonitor=false', '-c', 'core.safecrlf=false', '-c', 'core.quotepath=false', ...args], { cwd: this.cwd, env: this.env ?? process.env, maxBuffer: 1 << 28, timeout: 120_000 })
    return stdout
  }
  /** Remembers how all files look now. Null when the folder is not in git. */
  async now() {
    try {
      this.env = undefined
      const real = path.resolve(this.cwd, (await this.git('rev-parse', '--git-path', 'objects')).trim()), index = path.resolve(this.cwd, (await this.git('rev-parse', '--git-path', 'index')).trim())
      const top = (await this.git('rev-parse', '--show-toplevel')).trim(), mine = path.join(this.dir, 'index')
      fs.mkdirSync(path.join(this.dir, 'objects'), { recursive: true, mode: 0o700 })
      fs.rmSync(mine, { force: true })
      if (fs.existsSync(index)) fs.copyFileSync(index, mine)
      this.env = { ...process.env, GIT_INDEX_FILE: mine, GIT_OBJECT_DIRECTORY: path.join(this.dir, 'objects'), GIT_ALTERNATE_OBJECT_DIRECTORIES: real }
      await this.git('-C', top, 'add', '-A')
      return (await this.git('write-tree')).trim()
    } catch { return null }
  }
  /** The difference between two such moments: the files, and the text of the changes up to a size. */
  async between(a, b, max = 60_000) {
    if (!a || !b) return null
    if (a === b) return { files: [], text: '' }
    const files = (await this.git('diff', '--name-only', '--no-renames', a, b)).split('\n').filter(Boolean)
    const text = await this.git('diff', '--no-ext-diff', '--no-textconv', '--no-color', a, b)
    return { files, text: text.length > max ? `${text.slice(0, max)}\n[The rest is cut. Read the files.]` : text }
  }
}

/** What is not committed yet in some files. Null when the folder is not in git. */
export async function uncommitted(cwd, files) {
  const git = async (...args) => (await run('git', ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', ...args], { cwd, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, maxBuffer: 1 << 26, timeout: 30_000 })).stdout
  let top
  // Windows has short and long names for one folder, and only the real one can be compared
  try { top = fs.realpathSync.native((await git('rev-parse', '--show-toplevel')).trim()) } catch { return null }
  const real = f => { try { return path.join(fs.realpathSync.native(path.dirname(f)), path.basename(f)) } catch { return f } }
  const names = [...new Set(files.map(f => path.relative(top, real(path.resolve(cwd, f)))))].filter(f => f && !f.startsWith('..') && !path.isAbsolute(f)).map(f => f.replaceAll(path.sep, '/')).slice(-60)
  const first = await git('rev-parse', '-q', '--verify', 'HEAD').then(() => 'HEAD', () => '4b825dc642cb6eb9a060e54bf8d69288fbee4904') // or the empty tree
  const found = []
  for (const name of names) {
    let text = await git('-C', top, 'diff', '--no-ext-diff', '--no-textconv', '--no-color', first, '--', `:(literal)${name}`).catch(() => '')
    // Git does not compare files that it has not met yet
    if (!text && (await git('-C', top, 'ls-files', '--others', '--exclude-standard', '--', `:(literal)${name}`).catch(() => ''))) {
      try { const full = path.join(top, name); if (fs.lstatSync(full).isFile() && fs.statSync(full).size < 1e6) { const body = fs.readFileSync(full, 'utf8'); text = body.includes('\0') ? '+(not a text)' : body.replace(/\n$/, '').split('\n').map(l => `+${l}`).join('\n') } } catch {}
    }
    if (text) found.push({ name, text: text.length > 60_000 ? `${text.slice(0, 60_000)}\n…` : text })
  }
  return found
}
