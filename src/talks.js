// Talking with one agent from the page. Each message is one turn without a window, in the agent's own session.
import { turn } from './turn.js'

const refuse = (code, text) => Object.assign(new Error(text), { code })
const denied = a => a.denied?.length ? `It was not allowed to use: ${[...new Set(a.denied)].join(', ')}` : null

export class Talks {
  constructor({ crew, take = turn } = {}) { Object.assign(this, { crew, take, running: new Map(), after: new Map(), count: 0 }) }

  on(id) { return this.running.has(id) }
  /** What the last turn left to say, when it did not go well. */
  view(id) { const { at, ...said } = this.after.get(id) ?? {}; return { on: this.on(id), ...said } }
  /** Our turn is over, so the agent cannot be at work, even if its log stops in the middle. */
  over(s) { const at = this.after.get(`${s.agent}:${s.id}`)?.at; return !this.on(`${s.agent}:${s.id}`) && at !== undefined && s.updated <= at + 1500 }

  /** Runs a turn. An error that comes at once, such as a missing program, is thrown. */
  async run(agent, options, text) {
    let id = options.session && `${agent}:${options.session}`, job
    const known = session => { id = `${agent}:${session}`; if (job) this.running.set(id, job); this.after.delete(id); this.crew.ours(id) }
    const key = `new:${++this.count}`
    job = this.take(agent, { write: true, asks: true, ...options, begun: known }, text)
    this.running.set(id ?? key, job)
    if (id) known(id.slice(agent.length + 1))
    const end = job.answer.then(a => {
      if (!id && a.session) known(a.session)
      this.running.delete(key); this.running.delete(id)
      if (id) this.after.set(id, { at: Date.now(), ...a.stopped ? {} : a.error ? { error: a.error } : denied(a) ? { note: denied(a) } : {} })
      return a
    })
    let timer
    const fast = await Promise.race([end, new Promise(ok => { timer = setTimeout(ok, 2500) })])
    clearTimeout(timer)
    if (fast?.error && !fast.text) throw refuse(502, fast.error)
  }
  /** A new agent who lives on the page. */
  async begin(agent, cwd, text, how, commands) { await this.run(agent, { cwd, commands, ...how }, text) }

  async write(s, text, { commands } = {}) {
    const id = `${s.agent}:${s.id}`
    if (this.on(id)) throw refuse(409, 'It is at work. Write when it has finished')
    // Without this the tool would take its usual model, not the one of this conversation
    const [model, effort] = s.agent === 'codex' ? (s.model ?? '').split(', ') : [s.model]
    await this.run(s.agent, { cwd: s.cwd, session: s.id, commands, model: model || null, effort: effort || null }, text)
  }
  stop(id) { this.running.get(id)?.stop() }
  close() { for (const j of this.running.values()) j.stop() }
}
