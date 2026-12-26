// Which models can be chosen. Every tool is asked for its own list, because it depends on the account and changes often.
import { execFile } from 'node:child_process'

const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']
const ask = (bin, args) => new Promise((ok, no) => execFile(bin, args, { timeout: 60_000, maxBuffer: 1 << 26, shell: process.platform === 'win32' && bin !== 'agy' }, (e, out) => e && !out ? no(e) : ok(out)))
const json = text => JSON.parse(text.slice(text.search(/[[{]/)))

const LISTS = {
  // Claude Code has no list to ask for, but these names always mean the newest model of each kind
  claude: async () => ['opus', 'sonnet', 'haiku', 'fable'].map(id => ({ id, name: id[0].toUpperCase() + id.slice(1), efforts: LEVELS })),
  codex: async () => readCodex(await ask('codex', ['debug', 'models'])),
  gemini: async () => readGemini(await ask('gemini', ['--list-models'])),
  antigravity: async () => readAgy(await ask('agy', ['models'])),
}
export const readCodex = out => json(out).models.filter(m => (m.visibility ?? 'list') === 'list').map(m => ({ id: m.slug, name: m.display_name ?? m.slug, efforts: (m.supported_reasoning_levels ?? []).map(l => l.effort).filter(e => ['minimal', ...LEVELS, 'ultra'].includes(e)) }))
export const readGemini = out => [...out.matchAll(/^([a-z][\w.-]+) \(.*\)$/gm)].map(m => ({ id: m[1], name: m[1], efforts: [] }))
/** Most names already hold the level, such as gemini-x-high. */
export const readAgy = out => [...new Set([...out.matchAll(/^\W*([a-z][a-z0-9]*(?:[-.][a-z0-9.]+)+)\b/gm)].map(m => m[1]))].map(id => ({ id, name: id, efforts: /-(minimal|low|medium|high|xhigh|extra|max)$/.test(id) ? [] : LEVELS.slice(0, 3) }))
/** What can be chosen when the model is left as it is. */
export const EFFORTS = { claude: LEVELS, codex: ['low', 'medium', 'high', 'xhigh'], gemini: [], antigravity: LEVELS.slice(0, 3) }

export class Models {
  constructor(lists = LISTS) { this.lists = lists; this.known = {}; this.asked = {} }
  of(agent) {
    if (this.lists[agent] && Date.now() - (this.asked[agent] ?? 0) > 6 * 3_600_000) {
      this.asked[agent] = Date.now()
      this.lists[agent]().then(list => { this.known[agent] = list }, () => {})
    }
    return this.known[agent] ?? []
  }
}

/** Only plain names reach a command line. */
export function clean({ model, effort } = {}) {
  const ok = (v, r) => typeof v === 'string' && r.test(v) ? v : null
  if (model && !ok(model, /^[A-Za-z0-9][\w.:/@[\]-]{0,99}$/)) throw Object.assign(new Error('That is not a name of a model'), { code: 400 })
  return { model: model || null, effort: ok(effort, /^[a-z]{2,10}$/) }
}
/** The same choice in the words of each tool. */
export function flags(agent, { model, effort } = {}) {
  const m = model ? [agent === 'codex' || agent === 'gemini' ? '-m' : '--model', model] : []
  if (!effort || agent === 'gemini') return m
  return [...m, ...agent === 'codex' ? ['-c', `model_reasoning_effort=${effort}`] : ['--effort', effort]]
}
