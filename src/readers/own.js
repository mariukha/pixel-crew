// Any other agent: a script, a bot, a tool nobody has heard of. It tells about itself:
//   pixel-crew tell "Night bot" run "Running the backup"
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { home, writeJson } from '../crew.js'
import { list } from '../files.js'
import { set, touch } from '../session.js'

export const name = 'Own'
const root = () => path.join(home(), 'agents')
export const installed = () => fs.existsSync(root())
export const files = since => list(root(), 1, f => f.endsWith('.json'), since).map(f => ({ ...f, id: path.basename(f.file, '.json'), whole: true }))
export const resume = () => ''
export const STATES = ['think', 'read', 'write', 'run', 'ask', 'done', 'limit', 'error', 'stopped']

export function apply(s, d) {
  if (!STATES.includes(d.state)) return
  touch(s, d.at)
  s.turn = d.since ?? d.at
  s.cwd = String(d.cwd ?? '')
  s.title = String(d.name)
  s.ownName = String(d.name)
  s.prompts = [String(d.name)]
  s.reply = String(d.text ?? '')
  set(s, d.state, String(d.text ?? ''))
}

export function tell(name, state, text = '', cwd = process.cwd()) {
  if (!name || !STATES.includes(state)) throw new Error(`Say who and what: pixel-crew tell "Night bot" <${STATES.join('|')}> "a few words"`)
  const file = path.join(root(), `${crypto.createHash('sha256').update(name).digest('hex').slice(0, 16)}.json`)
  writeJson(file, { name, state, text, cwd, at: Date.now() })
}
