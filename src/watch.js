import fs from 'node:fs'
import { inFolder, START } from './brief.js'
import { Crew } from './crew.js'
import { readLines } from './files.js'
import { BUSY, newSession, settle } from './session.js'
import * as claude from './readers/claude.js'
import * as codex from './readers/codex.js'
import * as gemini from './readers/gemini.js'
import * as antigravity from './readers/antigravity.js'
import * as own from './readers/own.js'

// To teach Pixel Crew another agent, write a reader like these and add it here.
export const READERS = { claude, codex, gemini, antigravity, own }

export class Watcher {
  constructor({ hours = 12, readers = READERS, crew = new Crew() } = {}) {
    Object.assign(this, { hours, readers, crew, bad: {}, open: new Map(), springs: {}, asked: {}, last: 0, view: null })
  }

  look(now = Date.now()) {
    if (this.view && now - this.last < 900) return this.view
    this.last = now
    const since = now - this.hours * 3_600_000
    const agents = []
    const alive = new Set()
    for (const [key, reader] of Object.entries(this.readers)) {
      if (!reader.installed()) continue
      agents.push(key)
      for (const f of reader.files(since)) { alive.add(f.file); this.read(key, reader, f) }
    }
    for (const file of this.open.keys()) if (!alive.has(file)) this.open.delete(file)

    const all = [...this.open.values()].map(o => o.session)
    const helpers = new Map()
    for (const key of agents) for (const [id, n] of this.readers[key].helpers?.(now) ?? []) helpers.set(`${key}:${id}`, n)
    for (const s of all) if (s.parent && BUSY.has(settle(s, now).state)) helpers.set(`${s.agent}:${s.parent}`, (helpers.get(`${s.agent}:${s.parent}`) ?? 0) + 1)
    const raw = all.filter(s => s.prompts.length && !s.hidden && s.updated >= since)
    for (const s of raw) if (s.spring && !(this.springs[s.agent]?.at >= s.springAt)) this.springs[s.agent] = { at: s.springAt, rows: s.spring }
    for (const key of agents) this.askSpring(key, raw, now)
    this.view = {
      now,
      agents: agents.map(key => ({ key, name: this.readers[key].name, starts: key in START, spring: this.spring(key, raw, now) })),
      sessions: raw.map(s => {
        const v = this.crew.dress(settle(s, now), s.prompts[0], now), resume = this.readers[s.agent].resume(s.id)
        return { ...v, name: v.name ?? s.ownName ?? null, helpers: Math.max(v.helpers, helpers.get(v.id) ?? 0), resume: resume && inFolder(s.cwd, resume) }
      }).sort((a, b) => b.updated - a.updated),
    }
    return this.view
  }

  read(key, reader, f) {
    let o = this.open.get(f.file)
    if (o && o.size === f.size && o.mtimeMs === f.mtimeMs) return
    if (!o || f.whole || f.size < o.at) this.open.set(f.file, o = { at: 0, session: newSession(key, f.id) })
    o.session.cwd ||= f.cwd ?? ''
    const take = text => { try { reader.apply(o.session, JSON.parse(text)) } catch { this.bad[key] = (this.bad[key] ?? 0) + 1 } }
    try {
      if (f.whole) take(fs.readFileSync(f.file, 'utf8'))
      else o.at = readLines(f.file, o.at, f.size, take)
      o.size = f.size
      o.mtimeMs = f.mtimeMs
    } catch {}
  }

  askSpring(key, raw, now) {
    const ask = this.readers[key].spring
    if (!ask || now - (this.asked[key] ?? 0) < 300_000 || !raw.some(s => s.agent === key)) return
    this.asked[key] = now
    ask(rows => { if (rows?.length) this.springs[key] = { at: now, rows } })
  }

  /** How much limit is left, or null when the agent does not say. */
  spring(key, raw, now) {
    if (key === 'own') return null
    const rows = this.springs[key]?.rows?.map(r => r.resets && r.resets < now ? { ...r, left: 100, resets: null } : r)
    if (rows?.length) return rows
    const out = raw.filter(s => s.agent === key && s.state === 'limit').sort((a, b) => b.updated - a.updated)[0]
    const newer = out && raw.some(s => s.agent === key && s.updated > out.updated && s.state !== 'limit' && s.reply)
    return out && !newer && (!out.resets || out.resets > now) ? [{ label: 'limit', left: 0, resets: out.resets }] : null
  }

  find(id) {
    return [...this.open.values()].map(o => o.session).find(s => `${s.agent}:${s.id}` === id)
  }
}
