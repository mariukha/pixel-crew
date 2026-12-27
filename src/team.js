// A team: one plans, one builds, one checks. They work in turns, and what one says goes to the next.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { hideSecrets } from './brief.js'
import { Changes } from './changes.js'
import { home, readJson, writeJson } from './crew.js'
import { oneLine } from './session.js'
import { turn } from './turn.js'

const NAMES = { claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini CLI', antigravity: 'Antigravity' }
const quote = text => String(text).split('\n').map(l => `> ${l}`).join('\n')
const dir = () => path.join(home(), 'teams')

/** The last line that says VERDICT or ASK, however the agent has decorated it. */
export function verdict(text) {
  const m = [...String(text).matchAll(/^[\s*_#>`-]*VERDICT[\s*_`]*:[\s*_`]*(OK|FIX)\b/gim)].at(-1)
  return m ? m[1].toUpperCase() : null
}
export function question(text) {
  const m = String(text).match(/(?:^|\n)[\s*_#>`-]*ASK[\s*_`]*:[\s*_]*([^\n][\s\S]*)$/)
  return m ? m[1].replace(/[*_`\s]+$/, '').trim() : null
}

const THRIFT = 'Every token counts against a limit of the user: read only what you need, do not start helper agents, and answer briefly.'
const RULES = 'Answer in the language of the task. Nobody watches this run, so nothing you write reaches the user directly, and a request for permission is refused by itself.'

export class Teams {
  constructor({ take = turn, left = () => null } = {}) {
    this.take = take; this.left = left; this.all = new Map(); this.running = new Map()
    let files = []
    try { files = fs.readdirSync(dir()).filter(f => f.endsWith('.json')) } catch {}
    for (const f of files) {
      const t = readJson(path.join(dir(), f))
      if (!t?.id || !t.roles) continue
      if (t.status === 'working') Object.assign(t, { status: 'stopped', reason: 'closed' })
      this.all.set(t.id, t)
    }
  }

  get(id) { const t = this.all.get(id); if (!t) throw Object.assign(new Error('There is no such team'), { code: 404 }); return t }
  save(t) { t.updated = Date.now(); writeJson(path.join(dir(), `${t.id}.json`), t) }
  view() { return [...this.all.values()].map(({ trees, background, ...t }) => t).sort((a, b) => b.updated - a.updated).slice(0, 30) }
  /** The place in a team that a session has. */
  of(session) { for (const t of this.all.values()) for (const [role, r] of Object.entries(t.roles)) if (r.session && `${r.agent}:${r.session}` === session) return { team: t, role: t.roles.checker?.self && role === 'builder' && t.next === 'checker' ? 'checker' : role } }

  /** Is a team at work in this folder? Two builders in one place would spoil each other's work. */
  busyIn(cwd) { return [...this.all.values()].some(t => t.cwd === cwd && t.status === 'working') }
  remove(id) { if (this.get(id).status === 'working') throw Object.assign(new Error('Stop the team first'), { code: 409 }); this.all.delete(id); fs.rmSync(path.join(dir(), `${id}.json`), { force: true }); fs.rmSync(path.join(dir(), id), { recursive: true, force: true }) }

  create({ task, cwd, roles, commands, thrift = false, rounds = thrift ? 2 : 3, background = '' }) {
    const id = crypto.randomUUID()
    const t = { id, task, cwd, background, commands: Boolean(commands), thrift: Boolean(thrift), rounds, round: 0, status: 'working', reason: null, next: roles.planner ? 'planner' : 'builder',
      roles: Object.fromEntries(['planner', 'builder', 'checker'].filter(r => roles[r]).map(r => [r, { ...typeof roles[r] === 'string' ? { agent: roles[r] } : roles[r], session: null }])), talk: [], trees: {}, created: Date.now() }
    this.all.set(id, t); this.save(t)
    this.run(t)
    return t
  }
  say(t, who, text, more) { t.talk.push({ who, agent: t.roles[who]?.agent, text: String(text), at: Date.now(), ...more }); this.save(t) }

  /** What you wrote to this role, or to everyone, since it was last told something. */
  unheard(t, role) { return t.talk.slice(t.roles[role].told ?? 0).filter(m => m.who === 'you' && (!m.to || m.to === role)) }

  /** Your words, or simply "go on". They go to all, or to one whom you choose. A role can also be given to another tool. */
  go(id, { text = '', to = null, swap } = {}) {
    const t = this.get(id), words = text.trim()
    if (to && !t.roles[to]) to = null
    if (swap) { if (t.status === 'working') throw Object.assign(new Error('Stop the team first'), { code: 409 }); if (t.roles[swap.role]) t.roles[swap.role] = { agent: swap.agent, model: swap.model, effort: swap.effort, session: null } }
    if (words) this.say(t, 'you', words, to ? { to } : {})
    if (t.status === 'working') { this.save(t); return t }
    // After an agreement or too many rounds new words start the work again
    if (words && ['agreed', 'rounds', 'waiting'].includes(t.status)) { t.next = to ?? (t.status === 'waiting' ? t.asked ?? 'builder' : 'builder'); if (t.status !== 'waiting') t.round = 0 }
    else if (t.status === 'rounds') { t.round = 0; t.next = 'builder' }
    else if (!words && ['agreed', 'waiting'].includes(t.status)) throw Object.assign(new Error('Write something to the team'), { code: 400 })
    if (this.busyIn(t.cwd)) throw Object.assign(new Error('Another team works in this folder now'), { code: 409 })
    if (t.low && !swap) t.force = true // you have seen that little is left
    Object.assign(t, { status: 'working', reason: null, low: false }); this.save(t)
    this.run(t)
    return t
  }
  stop(id) { const t = this.get(id); if (t.status === 'working') { t.status = 'stopped'; t.reason = 'you'; this.running.get(id)?.stop(); this.save(t) } return t }
  close() { for (const r of this.running.values()) r.stop() }

  async run(t) {
    if (this.running.has(t.id)) return
    this.running.set(t.id, { stop() {} })
    try { while (t.status === 'working') await this.step(t) } catch (e) { t.status = 'error'; t.reason = e.message; this.save(t) }
    this.running.delete(t.id)
    // Someone pressed "go on" while the last turn was still ending
    if (t.status === 'working') this.run(t)
  }

  async step(t) {
    const role = t.next, r = t.roles[role]
    // One who checks himself does it in the talk where he built, so both roles share a session
    if (role === 'checker' && r.self) { const { agent, model, effort, session } = t.roles.builder; Object.assign(r, { agent, model, effort, session }) }
    const left = this.left(r.agent)
    if (left !== null && left <= 10 && !t.force) { Object.assign(t, { status: 'error', low: true, reason: `Only ${left}% of the limit is left for ${NAMES[r.agent]}` }); return this.save(t) }
    const changes = new Changes(t.cwd, path.join(dir(), t.id))
    const before = await changes.now()
    if (!('start' in t.trees)) t.trees.start = before
    const told = t.talk.length, prompt = await this.message(t, role, this.unheard(t, role), changes, before)
    if (t.status !== 'working') return
    const job = this.take(r.agent, { session: r.session, cwd: t.cwd, write: role === 'builder', commands: t.commands, model: r.model, effort: r.effort }, prompt)
    this.running.set(t.id, job)
    t.since = Date.now(); this.save(t)
    let a = await job.answer
    if (a.session && (r.session || !a.error || a.text)) r.session = a.session
    if (a.stopped || t.status !== 'working') { if (r.session) r.cutOff = true; this.save(t); return }
    if (a.error && r.cutOff && r.session) { Object.assign(r, { session: null, cutOff: false, lost: true }); return this.save(t) } // it was cut off before its session was written
    if (a.error) { t.status = 'error'; t.reason = oneLine(a.error, 300); this.save(t); return }
    r.cutOff = r.lost = false; r.told = told // what you wrote meanwhile comes with the next turn

    if (role === 'checker' && !verdict(a.text)) {
      const again = this.take(r.agent, { session: r.session, cwd: t.cwd, write: false, commands: t.commands, model: r.model, effort: r.effort }, 'Your answer has no verdict. Write only one line: VERDICT: OK if the work can be accepted, or VERDICT: FIX if something must be fixed.')
      this.running.set(t.id, again)
      const b = await again.answer
      if (t.status !== 'working') return this.save(t)
      a = { ...a, text: `${a.text}\n\n${b.text ?? ''}`.trim() }
    }
    const after = await changes.now(), diff = await changes.between(before, after, 0)
    this.say(t, role, a.text, { files: diff?.files ?? null, round: t.round })

    const asks = question(a.text)
    if (asks && role !== 'checker') { Object.assign(t, { status: 'waiting', reason: asks, asked: role }); return this.save(t) }
    t.next = this.after(t, role, a.text, after)
    this.save(t)
  }

  /** Whose turn is next. Nobody's when they agree, or when it cannot go on. */
  after(t, role, text, tree) {
    const heard = x => !t.roles[x] || !this.unheard(t, x).length
    if (!heard('planner')) return 'planner'
    if (role === 'planner') return 'builder'
    if (role === 'builder') {
      if (t.roles.checker) return 'checker'
      if (heard('builder')) t.status = 'agreed'
      return 'builder'
    }
    t.trees.checked = tree; t.round++
    const v = verdict(text)
    if (!v) Object.assign(t, { status: 'error', reason: 'The checker gave no verdict' })
    if (!v) return 'checker'
    if (!heard('builder')) return 'builder'
    if (!heard('checker')) return 'checker'
    if (v === 'OK') t.status = 'agreed'
    else if (t.round >= t.rounds) t.status = 'rounds'
    return 'builder'
  }

  /** What one agent is told. In its first turn everything, later only what is new: it remembers the rest. */
  async message(t, role, words, changes, now) {
    const r = t.roles[role], who = x => `${NAMES[t.roles[x].agent]}, the ${x}`, parts = [], first = !r.session
    const last = x => t.talk.findLast(m => m.who === x)
    if (first) {
      const others = Object.keys(t.roles).filter(x => x !== role && !t.roles[x].self).map(who)
      parts.push(`You are the ${role} in a small team that works on one task in the folder ${t.cwd}.${others.length ? ` With you: ${others.join(' and ')}. They are other coding agents with their own memory: they know only what you write and what is in the files.` : ''} ${RULES}${t.thrift ? ` ${THRIFT}` : ''}`)
      parts.push('## The task from the user', t.task)
      if (t.background) parts.push('## What was done before', t.background)
    } else if (r.cutOff) parts.push('Your last turn was cut off in the middle. First look at what is already done, then go on.')
    if (r.lost) parts.push('This turn was begun once and cut off, so a part of it may already be in the files.')
    const open = words.filter(m => !m.to), only = words.filter(m => m.to)
    if (open.length) parts.push('## The user adds', open.map(m => m.text).join('\n\n'))
    if (only.length) parts.push('## The user says only to you', only.map(m => m.text).join('\n\n'), 'The others in the team do not see this. Act on it, but do not quote or mention it in your answer, because they read your answer.')

    const past = t.talk.filter(m => !m.to || m.to === role), lost = first && t.talk.some(m => m.who !== 'you')
    if (lost) parts.push('## What the team has said so far', `You take this place over from another agent.\n\n${past.slice(-12).map(m => `### ${m.who === 'you' ? 'The user' : m.who}\n\n${quote(m.text)}`).join('\n\n')}`)
    const fresh = x => { const i = t.talk.lastIndexOf(last(x)); return i >= 0 && (first ? !lost : i >= (r.told ?? 0)) }
    if (role === 'planner') {
      parts.push('## Your turn', 'Read the code and write a plan for the builder: what to change, in which files, in which order, what must keep working and how to see that it is done. Name real files. Keep it as short as the task allows. Do not change any files.\n\nIf the task can mean two very different things and the code does not tell which, end with a line "ASK: " and one question to the user.')
    } else if (role === 'builder') {
      if (t.roles.planner && fresh('planner')) parts.push(`## The plan from ${who('planner')}`, quote(last('planner').text))
      if (t.roles.checker && fresh('checker')) parts.push(...t.roles.checker.self ? ['Now fix the problems that you found in your check.'] : [`## ${who('checker')}, has checked your work`, quote(last('checker').text)], 'Fix what is right. When you think that a point is wrong, leave the code and say why.')
      parts.push('## Your turn', `Do the work in the files. ${t.commands || r.agent === 'codex' ? 'Run the tests if there are any.' : 'You cannot run commands here, so say what should be run.'} Do not commit and do not push.\n\nAt the end write a short report${t.roles.checker && !t.roles.checker.self ? ' for the checker' : ''}: what you changed and why, what you ran and with what result, what you are not sure of. Do not say that something works if you have not seen it work.\n\nOnly if you cannot go on without the user, end with a line "ASK: " and your question.`)
    } else if (r.self && !first) {
      const files = last('builder')?.files
      parts.push('## Your turn', `Now check your own work, as if someone else had written it. Do not trust your memory or your report: open the changed files again${files?.length ? ` (${files.slice(0, 30).join(', ')})` : ''}, compare them with every point of the task, and look for missed cases and for claims that you have not seen to be true.${t.commands || r.agent === 'codex' ? ' Run the tests if you can.' : ''} Do not change any files in this turn.\n\nList only real problems, the worst first. The last line must be "VERDICT: OK" if the user can accept the work, or "VERDICT: FIX" if something must be fixed.`)
    } else {
      const since = first ? t.trees.start : t.trees.checked ?? t.trees.start, diff = await changes.between(since, now, t.thrift ? 20_000 : 60_000)
      if (fresh('planner') && t.roles.planner) parts.push(`## The plan from ${who('planner')}`, quote(last('planner').text))
      if (last('builder')) parts.push(`## The report of ${who('builder')}`, quote(last('builder').text))
      parts.push(first ? '## What really changed in the files' : '## What changed since your last check', diff ? diff.text ? `\`\`\`\`diff\n${hideSecrets(diff.text)}\n\`\`\`\`` : 'Nothing.' : 'The folder is not in git, so read the files that the report names.')
      parts.push('## Your turn', `Check the work against the task, not against the report: read the changed files and what depends on them.${t.commands || r.agent === 'codex' ? ' Run the tests if you can.' : ''} Do not change any files.${first ? '' : ' See whether the problems you named are solved and nothing new is broken. A point that the builder has argued well may be dropped.'}\n\nList only real problems, the worst first: where it is, what goes wrong and when. Leave matters of taste out. If something could not be checked, say so.\n\nThe last line must be "VERDICT: OK" if the user can accept the work, or "VERDICT: FIX" if something must be fixed.`)
    }
    return parts.join('\n\n')
  }
}
