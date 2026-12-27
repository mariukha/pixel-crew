import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { hideSecrets, startCommand, wholeTalk, writeBrief } from '../src/brief.js'
import * as antigravity from '../src/readers/antigravity.js'
import * as claude from '../src/readers/claude.js'
import * as codex from '../src/readers/codex.js'
import * as gemini from '../src/readers/gemini.js'
import { appOf, choose, ofTool, processes } from '../src/window.js'
import * as own from '../src/readers/own.js'
import { newSession, settle } from '../src/session.js'
import { serve } from '../src/server.js'
import { Watcher } from '../src/watch.js'

process.env.PIXEL_CREW_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-'))
const T = Date.parse('2026-12-20T10:00:00Z')
const at = s => new Date(T + s * 1000).toISOString()
const play = (reader, lines) => { const s = newSession('x', '1'); lines.forEach(l => reader.apply(s, l)); return s }
const user = (s, text) => ({ type: 'user', timestamp: at(s), cwd: '/w/shop', message: { content: text } })
const says = (s, content, stop_reason = null) => ({ type: 'assistant', timestamp: at(s), message: { content, stop_reason } })
const edit = { type: 'tool_use', id: 'a', name: 'Edit', input: { file_path: '/w/shop/cart.js' } }

test('claude: an edit is work, and a hanging edit is a question', () => {
  const s = play(claude, [user(0, 'Fix the cart'), says(2, [edit], 'tool_use')])
  assert.equal(settle(s, T + 4000).state, 'write')
  assert.equal(settle(s, T + 4000).detail, 'Editing cart.js')
  assert.equal(settle(s, T + 60_000).state, 'ask')
  assert.deepEqual(s.files, ['/w/shop/cart.js'])
})
test('claude: finished, asked, interrupted, helpers ignored', () => {
  const start = [user(0, 'Fix the cart')]
  assert.equal(play(claude, [...start, says(3, [{ type: 'text', text: 'Fixed.' }], 'end_turn')]).state, 'done')
  assert.equal(play(claude, [...start, says(3, [{ type: 'tool_use', id: 'q', name: 'AskUserQuestion', input: { questions: [{ question: 'Which one?' }] } }])]).detail, 'Which one?')
  assert.equal(play(claude, [...start, user(4, [{ type: 'text', text: '[Request interrupted by user]' }])]).state, 'stopped')
  assert.equal(play(claude, [...start, { ...says(5, [edit]), isSidechain: true }]).files.length, 0)
})
test('claude: a failed command is remembered as failed', () => {
  const s = play(claude, [user(0, 'Test it'), says(1, [{ type: 'tool_use', id: 'b', name: 'Bash', input: { command: 'npm test' } }]), user(9, [{ type: 'tool_result', tool_use_id: 'b', is_error: true }])])
  assert.equal(s.commands[0].ok, false)
  assert.equal(s.state, 'think')
})
test('claude: the limit and when it comes back', () => {
  const s = play(claude, [user(0, 'Go'), { ...says(1, [{ type: 'text', text: "You've hit your limit · resets 11:30pm" }]), isApiErrorMessage: true, error: 'rate_limit' }])
  assert.equal(s.state, 'limit')
  const d = new Date(s.resets)
  assert.deepEqual([d.getHours(), d.getMinutes()], [23, 30])
  assert.ok(s.resets > T)
})

const ev = (s, payload, type = 'event_msg') => ({ timestamp: at(s), type, payload })
test('codex: a task that begins with a picture is a task too', () => {
  const task = (...texts) => play(codex, [ev(0, { cwd: '/w/shop' }, 'session_meta'), ev(1, { type: 'message', role: 'user', content: texts.map(text => ({ text })) }, 'response_item')]).prompts
  assert.deepEqual(task('<image name=[Image #1] path="/w/a b.png">', undefined, '</image>', 'Draw it like this'), ['Draw it like this'])
  assert.deepEqual(task('<image name=[Image #1]>', '</image>'), ['A picture'])
  assert.deepEqual(task('Codex could not read the local image at `-`: No such file', 'Go on'), ['Go on'])
  assert.deepEqual(task('<environment_context>x</environment_context>'), [])
})
test('codex: a turn from start to end, with limits', () => {
  const lines = [
    ev(0, { cwd: '/w/shop', source: 'cli' }, 'session_meta'), ev(1, { type: 'user_message', message: 'Add search' }),
    ev(1, { type: 'message', role: 'user', content: [{ text: 'Add search' }] }, 'response_item'),
    ev(2, { type: 'function_call', name: 'exec_command', call_id: 'c', arguments: '{"cmd":"npm test"}' }, 'response_item'),
  ]
  const s = play(codex, lines)
  assert.deepEqual(s.prompts, ['Add search'])
  assert.equal(s.detail, 'Running npm test')
  const rest = [
    ev(5, { type: 'function_call_output', call_id: 'c', output: 'Process exited with code 1' }, 'response_item'),
    ev(6, { type: 'custom_tool_call', name: 'apply_patch', call_id: 'p', input: '*** Begin Patch\n*** Update File: src/find.js\n' }, 'response_item'),
    ev(7, { type: 'custom_tool_call_output', call_id: 'p', output: 'ok' }, 'response_item'),
    ev(8, { type: 'token_count', rate_limits: { limit_id: 'codex', primary: { used_percent: 87, window_minutes: 300, resets_at: 1797000000 } } }),
    ev(9, { type: 'task_complete', last_agent_message: 'Done' }),
  ]
  rest.forEach(l => codex.apply(s, l))
  assert.equal(s.state, 'done')
  assert.equal(s.commands[0].ok, false)
  assert.deepEqual(s.files, [path.join('/w/shop', 'src/find.js')])
  assert.deepEqual(s.spring, [{ label: '5 hours', left: 13, resets: 1797000000000 }])
})
test('codex: a command outside the sandbox waits for you', () => {
  const s = play(codex, [ev(0, { type: 'user_message', message: 'Push' }), ev(1, { type: 'function_call', name: 'exec_command', call_id: 'c', arguments: '{"cmd":"git push","sandbox_permissions":"require_escalated"}' }, 'response_item')])
  assert.equal(settle(s, T + 10_000).detail, 'Wants your OK: git push')
})

test('gemini: approval, then a repeated message with the result', () => {
  const m = status => ({ id: 'm', type: 'gemini', timestamp: at(2), content: '', toolCalls: [{ id: 't', name: 'run_shell_command', args: { command: 'ls' }, status }] })
  const s = play(gemini, [{ sessionId: 'z', directories: ['/w/shop'] }, { id: 'u', type: 'user', timestamp: at(0), content: [{ text: 'List it' }] }, m('awaiting_approval')])
  assert.equal(s.state, 'ask')
  gemini.apply(s, m('success'))
  assert.equal(s.state, 'think')
  assert.equal(s.commands.length, 1)
  gemini.apply(s, { id: 'n', type: 'gemini', timestamp: at(4), content: 'Two files.' })
  assert.equal(s.state, 'done')
})
test('antigravity: request, command, answer, limits', () => {
  const s = play(antigravity, [{ type: 'USER_INPUT', created_at: at(0), content: '<USER_REQUEST>Check it</USER_REQUEST>' }, { type: 'PLANNER_RESPONSE', step_index: 1, created_at: at(1), tool_calls: [{ name: 'run_command', args: { CommandLine: '"make"' } }] }])
  assert.equal(s.detail, 'Running make')
  antigravity.apply(s, { type: 'GENERIC', created_at: at(2) })
  antigravity.apply(s, { type: 'PLANNER_RESPONSE', created_at: at(3), content: 'Fine' })
  assert.equal(s.state, 'done')
  assert.equal(antigravity.parseUsage('Gemini Models  Five Hour Limit Remaining  64%  2026-12-20T15:00:00Z')[0].left, 64)
})

test('the note keeps what matters and hides keys', async () => {
  const s = play(claude, [user(0, 'Fix it, my key is sk-abcdefghijklmnopqrstuv'), says(2, [edit]), user(3, [{ type: 'tool_result', tool_use_id: 'a' }]), says(4, [{ type: 'text', text: 'Half done' }])])
  const text = await writeBrief(s, 'Claude Code')
  assert.match(text, /Fix it/); assert.match(text, /cart\.js/); assert.match(text, /Half done/)
  assert.doesNotMatch(text, /abcdefghij/)
  assert.equal(hideSecrets('password = hunter2000'), 'password = [hidden]')
})
test('the whole conversation is kept once, in order, without keys', () => {
  const s = play(codex, [
    ev(0, { type: 'user_message', message: 'Add search, token = abcdef123456' }), ev(1, { type: 'agent_message', message: 'I will try an index' }),
    ev(1, { type: 'message', role: 'assistant', content: [{ text: 'I will try an index' }] }, 'response_item'),
    ev(2, { type: 'function_call', name: 'exec_command', call_id: 'c', arguments: '{"cmd":"npm test"}' }, 'response_item'), ev(3, { type: 'function_call_output', call_id: 'c', output: 'exited with code 1' }, 'response_item'),
    ev(4, { type: 'user_message', message: 'No, keep it simple' }), ev(5, { type: 'task_complete', last_agent_message: 'Done simply' }),
  ])
  assert.deepEqual(s.talk.map(t => t.who), ['user', 'agent', 'did', 'did', 'user', 'agent'])
  const text = wholeTalk(s, 'Codex')
  assert.ok(text.indexOf('an index') < text.indexOf('Failed: npm test') && text.indexOf('Failed') < text.indexOf('keep it simple'))
  assert.doesNotMatch(text, /abcdef123456/)
})
test('the command survives quotes in names', () => {
  assert.equal(startCommand('gemini', '', '/b.md', 'linux', { model: 'g-1' }), `gemini -m g-1 -i "$(cat '/b.md')"`)
  assert.equal(startCommand('codex', "/w/it's", '/b.md', 'linux'), `cd '/w/it'\\''s' && codex "$(cat '/b.md')"`)
  assert.equal(startCommand('claude', 'C:\\w', 'C:\\b.md', 'win32'), `cd 'C:\\w'; claude 'Read the file C:\\b.md and do what it says'`)
})

test('the watcher follows a growing file and waits for whole lines', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-crew-'))
  process.env.CLAUDE_CONFIG_DIR = home
  fs.mkdirSync(path.join(home, 'projects/p'), { recursive: true })
  const file = path.join(home, 'projects/p/one.jsonl')
  const now = Date.now()
  const line = JSON.stringify({ ...user(0, 'Привіт'), timestamp: new Date(now).toISOString() }) + '\n'
  fs.writeFileSync(file, line + '{"type":"assi')
  const w = new Watcher({ readers: { claude } })
  assert.equal(w.look(now).sessions[0].title, 'Привіт')
  fs.writeFileSync(file, line + JSON.stringify({ ...says(0, [{ type: 'text', text: 'Hi' }], 'end_turn'), timestamp: new Date(now + 1).toISOString() }) + '\n')
  assert.equal(w.look(now + 2000).sessions[0].state, 'done')
})

const live = (name, text, more = []) => [JSON.stringify({ ...user(0, text), timestamp: new Date().toISOString(), cwd: os.tmpdir() }), ...more].join('\n') + '\n'
function office() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'logs-'))
  process.env.CLAUDE_CONFIG_DIR = home
  const dir = path.join(home, 'projects/p')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}
test('many agents of one kind, their helpers, and scripts of your own', () => {
  const dir = office()
  for (let i = 0; i < 9; i++) fs.writeFileSync(path.join(dir, `s${i}.jsonl`), live(`s${i}`, `Task ${i}`))
  fs.mkdirSync(path.join(dir, 's3/subagents'), { recursive: true })
  for (const n of ['a', 'b']) fs.writeFileSync(path.join(dir, `s3/subagents/agent-${n}.jsonl`), '{}\n')
  own.tell('Night bot', 'run', 'Copying files')
  assert.throws(() => own.tell('Night bot', 'dance'))
  const { sessions } = new Watcher({ readers: { claude, own } }).look()
  assert.equal(sessions.filter(s => s.agent === 'claude').length, 9)
  assert.equal(sessions.find(s => s.id === 'claude:s3').helpers, 2)
  const bot = sessions.find(s => s.agent === 'own')
  assert.deepEqual([bot.name, bot.state, bot.detail], ['Night bot', 'run', 'Copying files'])
})
test('codex: a helper belongs to its parent and is not a person', () => {
  const s = play(codex, [ev(0, { source: { subagent: { thread_spawn: { parent_thread_id: 'boss' } } } }, 'session_meta')])
  assert.deepEqual([s.hidden, s.parent], [true, 'boss'])
})
test('the server: key, names, going home, starting and passing', async t => {
  const dir = office(), file = path.join(dir, 'one.jsonl'), opened = []
  fs.writeFileSync(file, live('one', 'Fix the cart'))
  const server = await serve({ port: 0, key: 'k'.repeat(32), watcher: new Watcher({ readers: { claude } }), terminal: async c => { opened.push(c); return true }, show: async () => false })
  t.after(() => server.close())
  const { port } = server.address(), root = `http://127.0.0.1:${port}`
  assert.equal((await fetch(root)).status, 403)
  const entry = await fetch(`${root}/?key=${'k'.repeat(32)}`, { redirect: 'manual' }), cookie = entry.headers.get('set-cookie').split(';')[0]
  assert.equal((await fetch(`${root}/?key=wrong`)).status, 403)
  const get = async () => { await new Promise(ok => setTimeout(ok, 950)); return (await (await fetch(`${root}/api/state`, { headers: { cookie } })).json()).sessions }
  const post = async (what, body, origin = root) => { const r = await fetch(`${root}/api/${what}`, { method: 'POST', headers: { cookie, origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }); return [r.status, await r.json()] }
  assert.equal((await post('go', { session: 'claude:one' }, 'https://evil.example'))[0], 403)
  assert.equal((await fetch(`${root}/..%2fpackage.json`, { headers: { cookie } })).status, 404)
  const http = await import('node:http')
  assert.equal(await new Promise(ok => http.get({ port, host: '127.0.0.1', path: '/api/state', headers: { host: 'evil.example', cookie } }, r => { r.resume(); ok(r.statusCode) })), 403)

  await post('name', { session: 'claude:one', name: ' Olia ' })
  await post('home', { sessions: ['claude:one'] })
  let [s] = await get()
  assert.deepEqual([s.name, s.home], ['Olia', true])
  fs.appendFileSync(file, live('one', 'And the footer'))
  ;[s] = await get()
  assert.equal(s.home, false, 'new work brings it back')

  assert.equal((await post('start', { agent: 'claude', cwd: '/no/such', text: 'Hi' }))[0], 400)
  assert.equal((await post('start', { agent: 'constructor', cwd: os.tmpdir(), text: 'Hi' }))[0], 400)
  const [, passed] = await post('pass', { session: 'claude:one', to: 'claude', text: 'Check   this\nplease', name: 'Checker', whole: true })
  const win = process.platform === 'win32', note = opened[0].match(win ? /Read the file (.+?) and do/ : /cat '(.+?)'/)[1]
  const brief = fs.readFileSync(note, 'utf8'), talk = fs.readFileSync(brief.match(/file (.+)/)[1], 'utf8')
  assert.match(talk, /Fix the cart[\s\S]*And the footer/)
  assert.equal(passed.opened, true)
  assert.match(opened[0], win ? /claude 'Read the file/ : /claude "\$\(cat '/)
  fs.writeFileSync(path.join(dir, 'two.jsonl'), live('two', win ? `Read the file ${note} and do what it says` : 'Check this please'))
  const two = (await get()).find(x => x.id === 'claude:two')
  assert.deepEqual([two.name, two.from], ['Checker', 'claude:one'])
  assert.equal((await post('go', { session: 'claude:one' }))[1].did, 'none', 'a busy one is not opened twice')
  fs.appendFileSync(file, JSON.stringify({ ...says(0, [{ type: 'text', text: 'Fixed' }], 'end_turn'), timestamp: new Date().toISOString() }) + '\n')
  await get()
  assert.equal((await post('go', { session: 'claude:one' }))[1].did, 'opened')
  assert.match(opened[1], /claude --resume one$/)
})

test('the window of an agent is found, or not guessed', () => {
  const list = processes(`
    1     0 ??       /sbin/launchd
   10     1 ??       /System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal
   11    10 ttys001  -zsh
   12    11 ttys001  claude
   13    10 ttys002  -zsh
   14    13 ttys002  node /opt/homebrew/bin/codex --model x
   20     1 ??       /Applications/Visual Studio Code.app/Contents/MacOS/Electron
   21    20 ttys003  /Users/a/.local/bin/claude --resume abc-1
   22    11 ttys001  vim claude.md`)
  assert.deepEqual(ofTool(list, 'claude').map(p => p.pid), [12, 21])
  assert.deepEqual(ofTool(list, 'codex').map(p => p.pid), [14])
  const mine = ofTool(list, 'claude'), s = (id, cwd) => ({ id, cwd, prompts: ['Hi'] })
  assert.equal(choose(mine, new Map(), s('abc-1', '/w')).pid, 21)
  assert.equal(choose(mine, new Map([[12, '/w']]), s('zzz', '/w')).pid, 12)
  assert.equal(choose(mine, new Map([[12, '/w'], [21, '/w']]), s('zzz', '/w')), null)
  assert.equal(appOf(list, mine[0]), '/System/Applications/Utilities/Terminal.app')
  assert.equal(appOf(list, mine[1]), '/Applications/Visual Studio Code.app')
})
