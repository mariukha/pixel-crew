import path from 'node:path'

// What a session can be doing. Every reader speaks only these words.
//   think, read, write, run   busy
//   ask                       stopped until you answer
//   done                      finished its turn
//   limit, error, stopped     not moving
export const BUSY = new Set(['think', 'read', 'write', 'run'])

export function newSession(agent, id) {
  return {
    agent, id, cwd: '', title: '', prompts: [], reply: '', talk: [], size: 0, invites: [], used: 0, context: 0, state: 'done', detail: '',
    started: 0, updated: 0, turn: 0, files: [], commands: [], resets: null, hidden: false,
    pending: new Map(), parent: null,
  }
}

export const oneLine = (text, max = 90) => {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim()
  return line.length > max ? line.slice(0, max - 1).trimEnd() + '…' : line
}

export function touch(s, time) {
  const at = typeof time === 'number' ? time : Date.parse(time)
  if (!Number.isFinite(at)) return
  if (!s.started) s.started = at
  if (at > s.updated) s.updated = at
}

/** Text with all its spacing made alike, to see that two are the same. */
export const flat = text => String(text ?? '').replace(/\s+/g, ' ').trim()

const ROOM = 600_000 // letters of one conversation that are kept, the newest ones

/** Keeps the conversation. Some logs write a message twice, or again each time it grows. */
export function note(s, who, text) {
  const last = s.talk.at(-1)
  if (last?.who === who && who !== 'did' && text.startsWith(last.text)) { s.size += text.length - last.text.length; last.text = text; return }
  s.talk.push({ who, text }); s.size += text.length
  while (s.size > ROOM && s.talk.length > 1) { s.size -= s.talk.shift().text.length; s.cut = true }
}
export function answer(s, text) {
  const clean = String(text ?? '').trim()
  if (!clean) return
  s.reply = clean
  note(s, 'agent', clean)
}

export function ask(s, text) {
  const clean = String(text ?? '').replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim()
  if (!clean) return
  if (s.prompts.at(-1) !== clean) s.prompts.push(clean)
  note(s, 'user', clean)
  s.turn = s.updated
  s.reply = ''
  s.resets = null
  s.pending.clear()
  set(s, 'think')
}

export function set(s, state, detail = '') {
  s.state = state
  s.detail = detail
}

export function begin(s, id, call) {
  s.pending.set(id, { ...call, at: s.updated })
  note(s, 'did', call.command ? `Ran: ${call.command}` : call.file ? `${call.detail} (${call.file})` : call.detail)
  if (call.invite && !s.invites.some(i => i.id === id)) s.invites.push({ id, at: s.updated, ...call.invite })
  if (call.file && call.state === 'write') changed(s, call.file)
  if (call.command) {
    s.commands.push({ id, text: call.command, ok: null })
    if (s.commands.length > 40) s.commands.shift()
  }
  set(s, call.state, call.detail)
}

export function finish(s, id, ok = true) {
  s.pending.delete(id)
  const command = s.commands.findLast(c => c.id === id)
  if (command) command.ok = ok
  if (command && !ok) note(s, 'did', `Failed: ${command.text}`)
  const next = [...s.pending.values()].at(-1)
  if (next) set(s, next.state, next.detail)
  else set(s, 'think')
}

export function changed(s, file) {
  const full = path.isAbsolute(file) || !s.cwd ? file : path.join(s.cwd, file)
  s.files = s.files.filter(f => f !== full)
  s.files.push(full)
}

const base = file => String(file ?? '').split(/[\\/]/).pop()

/** An agent calls another one with the command `pixel-crew invite codex "text"`. The log tells us who called, and it needs no rights. */
export function inviteIn(command) {
  const m = command.match(/^(?:cd\s+(?:"[^"]*"|'[^']*'|\S+)\s*(?:&&|;)\s*)?(?:\S*node(?:\.exe)?\s+)?(?:"[^"\n]*pixel-crew(?:\.js)?"|'[^'\n]*pixel-crew(?:\.js)?'|\S*pixel-crew(?:\.js)?)\s+invite\s+(claude|codex|gemini|antigravity|agy)\b\s*([\s\S]*)$/)
  if (!m) return null
  const text = m[2].trim(), q = text[0]
  const said = q === '"' ? text.slice(1).replace(/"[^"]*$/, '').replace(/\\(["$`\\])/g, '$1') : q === "'" ? text.slice(1).replace(/'[^']*$/, '').replaceAll(`'\\''`, "'") : text
  return { to: m[1] === 'agy' ? 'antigravity' : m[1], text: said.trim().slice(0, 8000) }
}

/** Turns the many names of tools into one of our words. */
export function describe(name, args = {}) {
  const file = args.file_path ?? args.absolute_path ?? args.notebook_path ?? args.AbsolutePath ?? args.TargetFile ?? args.Path ?? args.path
  const command = args.command ?? args.cmd ?? args.CommandLine
  const key = String(name).toLowerCase()
  if (/askuserquestion|request_user_input|ask_question|ask_user|exitplanmode/.test(key)) {
    const question = args.questions?.[0]?.question ?? args.question
    return { state: 'ask', detail: key === 'exitplanmode' ? 'Has a plan for you to approve' : question ? oneLine(question, 140) : 'Has a question for you' }
  }
  if (command) {
    const text = Array.isArray(command) ? command.slice(/^(ba|z)?sh$/.test(base(command[0])) ? 2 : 0).join(' ') : String(command)
    const invite = inviteIn(text)
    if (invite) return { state: 'run', detail: 'Calling another agent', command: oneLine(text, 200), invite }
    return { state: 'run', detail: `Running ${oneLine(text, 60)}`, command: oneLine(text, 200) }
  }
  if (/edit|write|replace|patch|create_file/.test(key) && !/todo/.test(key)) return { state: 'write', detail: file ? `Editing ${base(file)}` : 'Editing', file }
  if (/web|fetch|browse/.test(key)) return { state: 'read', detail: 'Searching the web' }
  if (/read|view/.test(key)) return { state: 'read', detail: file ? `Reading ${base(file)}` : 'Reading' }
  if (/grep|glob|search|find|list|^ls$/.test(key)) return { state: 'read', detail: 'Looking through the files' }
  if (/^(agent|task|invoke_subagent|spawn_agent)$/.test(key)) return { state: 'run', helper: true, detail: `Waiting for a helper${args.description ? `: ${oneLine(args.description, 50)}` : ''}` }
  return { state: 'run', detail: `Using ${oneLine(name, 40)}` }
}

// A member of a deleted team still has the message to the team as its first words. The task in it says more.
const task = text => String(text ?? '').match(/^You are the \w+ in a small team[\s\S]*?## The task from the user\s+([\s\S]+?)(?:\n\n## |$)/)?.[1] ?? text

const minutes = n => n * 60_000

/** The final word on a session: the log says what happened last, the clock says whether that is still true. */
export function settle(s, now = Date.now()) {
  let { state, detail } = s
  const quiet = now - s.updated
  const call = [...s.pending.values()].at(-1)
  // Edits take no time. One that hangs is a permission prompt, which no agent writes to its log.
  if (state === 'write' && call && quiet > 12_000) [state, detail] = ['ask', `${detail}: probably waiting for your OK`]
  else if (state === 'run' && call?.escalated && quiet > 5_000) [state, detail] = ['ask', `Wants your OK: ${oneLine(call.command, 80)}`]
  else if (state === 'think' && s.reply && quiet > 45_000) [state, detail] = ['done', '']
  if (BUSY.has(state) && quiet > (state === 'run' ? minutes(45) : minutes(12))) [state, detail] = ['stopped', 'Went quiet in the middle of its work']
  if (state === 'limit' && s.resets && s.resets < now) [state, detail] = ['stopped', 'Its limit is back, it can go on']
  return {
    id: `${s.agent}:${s.id}`, agent: s.agent, cwd: s.cwd, project: base(s.cwd) || 'no folder',
    title: s.title || oneLine(task(s.prompts[0]), 80) || 'Untitled', prompt: s.prompts.at(-1) ?? '', reply: s.reply,
    state, detail, updated: s.updated, turn: s.turn || s.started, files: s.files.slice(-30), resets: s.resets, model: s.model ?? '', used: s.used, context: s.context, said: s.talk.length + s.size,
    helpers: BUSY.has(state) ? [...s.pending.values()].filter(c => c.helper).length : 0,
  }
}
