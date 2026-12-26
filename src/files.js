import fs from 'node:fs'
import path from 'node:path'

const seen = new Map()
/**
 * Files under a folder that changed since a moment. Long histories have thousands of files. When it takes long to go
 * through them, that is done every five seconds, and in between only the files that were found are looked at.
 */
export function list(root, depth, wanted, since) {
  const key = `${root}\n${wanted}`, last = seen.get(key), now = Date.now()
  if (last && last.took > 25 && now - last.at < 5000 && now >= last.at) return last.found.flatMap(f => { try { const { mtimeMs, size } = fs.statSync(f.file); return mtimeMs >= since ? [{ file: f.file, mtimeMs, size }] : [] } catch { return [] } })
  const found = all(root, depth, wanted, since)
  seen.set(key, { found, at: now, took: Date.now() - now })
  return found
}
function all(root, depth, wanted, since) {
  const found = []
  const walk = (dir, left) => {
    let entries
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      const file = path.join(dir, e.name)
      if (e.isDirectory()) { if (left > 1) walk(file, left - 1) }
      else if (e.isFile() && wanted(file)) {
        try {
          const { mtimeMs, size } = fs.statSync(file)
          if (mtimeMs >= since) found.push({ file, mtimeMs, size })
        } catch {}
      }
    }
  }
  walk(root, depth)
  return found
}

const STEP = 4 * 1024 * 1024

/** Hands over the complete lines written since last time. Returns the new position. */
export function readLines(file, from, to, each) {
  const fd = fs.openSync(file, 'r')
  try {
    let rest = Buffer.alloc(0)
    let at = from
    while (at < to) {
      const chunk = Buffer.alloc(Math.min(STEP, to - at))
      const got = fs.readSync(fd, chunk, 0, chunk.length, at)
      if (!got) break
      at += got
      rest = rest.length ? Buffer.concat([rest, chunk.subarray(0, got)]) : chunk.subarray(0, got)
      let start = 0
      for (let end; (end = rest.indexOf(10, start)) >= 0; start = end + 1) {
        if (end > start) each(rest.toString('utf8', start, end))
      }
      rest = rest.subarray(start)
    }
    return at - rest.length
  } finally { fs.closeSync(fd) }
}
