// What the user decides about his agents: names, who went home, and who was started from the page.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { flat } from './session.js'

export const home = () => process.env.PIXEL_CREW_HOME || path.join(os.homedir(), '.pixel-crew')

export function readJson(file, other) { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return other } }
export function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const next = `${file}.${process.pid}.tmp`
  fs.writeFileSync(next, JSON.stringify(data, null, 1), { mode: 0o600 })
  fs.renameSync(next, file)
}

export class Crew {
  constructor() {
    this.file = path.join(home(), 'crew.json')
    this.data = { names: {}, home: {}, from: {}, ours: {}, answered: {}, look: {}, ...readJson(this.file, {}) }
    this.expected = []
  }
  save() {
    for (const part of Object.values(this.data)) { const keys = Object.keys(part); for (const k of keys.slice(0, Math.max(0, keys.length - 500))) delete part[k] }
    writeJson(this.file, this.data)
  }
  name(id, name) { const clean = flat(name).slice(0, 40); if (clean) this.data.names[id] = clean; else delete this.data.names[id]; this.save() }
  sendHome(id, updated) { this.data.home[id] = updated; this.save() }

  /** An agent who was started or written to from the page, so it has no window of its own. */
  ours(id) { if (!this.data.ours[id]) { this.data.ours[id] = true; this.save() } }
  windowed(id) { if (this.data.ours[id]) { delete this.data.ours[id]; this.save() } }
  look(key, value) { if (value) this.data.look[key] = value; else delete this.data.look[key]; this.save() }
  answered(invite) { this.data.answered[invite] = true; this.save() }

  /** An agent started from the page has no session yet. It is known by its first words. */
  expect(agent, text, { name, from }) { this.expected.push({ agent, words: flat(text).slice(0, 200), name, from, at: Date.now() }) }

  /** Adds what we know to a session. */
  dress(s, first, now) {
    this.expected = this.expected.filter(e => now - e.at < 600_000)
    const i = this.expected.findIndex(e => e.agent === s.agent && s.updated >= e.at - 5000 && flat(first).startsWith(e.words))
    if (i >= 0) {
      const [e] = this.expected.splice(i, 1)
      if (e.from) this.data.from[s.id] = e.from
      if (e.name) this.name(s.id, e.name); else this.save()
    }
    return { ...s, name: this.data.names[s.id] ?? null, from: this.data.from[s.id] ?? null, home: this.data.home[s.id] >= s.updated }
  }
}

/** The key keeps other people who use the same computer away from the page. */
export function pageKey() {
  const file = path.join(home(), 'key')
  try { const key = fs.readFileSync(file, 'utf8').trim(); if (key.length >= 32) return key } catch {}
  const key = crypto.randomBytes(24).toString('hex')
  fs.mkdirSync(home(), { recursive: true, mode: 0o700 })
  fs.writeFileSync(file, key, { mode: 0o600 })
  return key
}
