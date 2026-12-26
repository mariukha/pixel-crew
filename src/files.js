import fs from 'node:fs'
import path from 'node:path'

/** Files under a folder that changed since a moment. */
export function list(root, depth, wanted, since) {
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
