import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { inviteIn } from '../src/session.js'
import { serve } from '../src/server.js'
import { Talks } from '../src/talks.js'
import { Teams } from '../src/team.js'
import { Watcher } from '../src/watch.js'
import * as claude from '../src/readers/claude.js'

process.env.PIXEL_CREW_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-'))
const home = process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-'))
const dir = path.join(home, 'projects', 'x'), cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'work-'))
fs.mkdirSync(dir, { recursive: true })
const say = (id, type, content, more = {}) => fs.appendFileSync(path.join(dir, `${id}.jsonl`), JSON.stringify({ type, sessionId: id, cwd, uuid: String(Math.random()), timestamp: new Date().toISOString(), message: { role: type, content, ...more } }) + '\n')

test('a call for another agent is understood in a command, and nothing else is', () => {
  assert.deepEqual(inviteIn('node "/a b/bin/pixel-crew.js" invite codex "Fix \\"it\\""'), { to: 'codex', text: 'Fix "it"' })
  assert.deepEqual(inviteIn("pixel-crew invite agy 'It'\\''s slow'"), { to: 'antigravity', text: "It's slow" })
  for (const no of ['grep "pixel-crew invite codex" README.md', 'pixel-crew check', 'pixel-crew invite someone "x"', 'echo pixel-crew invite codex']) assert.equal(inviteIn(no), null, no)
})

test('talking with one agent from the page', async t => {
  const turns = [], opened = []
  let where = 'no'
  const take = (agent, o, text) => { let end; const answer = new Promise(ok => { end = ok }); const id = o.session ?? 'fresh'; o.begun?.(id); turns.push({ agent, ...o, text, end: a => end({ session: id, ...a }) }); return { answer, stop: () => end({ stopped: true, session: id }) } }
  const watcher = new Watcher({ readers: { claude } })
  const server = await serve({ port: 0, key: 'k'.repeat(32), watcher, terminal: async c => { opened.push(c); return true }, show: async () => true, window: async () => where, teams: new Teams({ take }), talks: new Talks({ crew: watcher.crew, take }) })
  t.after(() => server.close())
  const root = `http://127.0.0.1:${server.address().port}`, cookie = (await fetch(`${root}/?key=${'k'.repeat(32)}`, { redirect: 'manual' })).headers.get('set-cookie').split(';')[0]
  const get = async () => { await new Promise(ok => setTimeout(ok, 950)); return (await fetch(`${root}/api/state`, { headers: { cookie } })).json() }
  const post = async (what, body) => { const r = await fetch(`${root}/api/${what}`, { method: 'POST', headers: { cookie, origin: root, 'content-type': 'application/json' }, body: JSON.stringify(body) }); return [r.status, await r.json()] }

  say('one', 'user', 'Fix the cart')
  await get()
  assert.equal((await post('write', { session: 'claude:one', text: 'Hi' }))[0], 409, 'not while it works')
  const usage = { input_tokens: 10, cache_creation_input_tokens: 200, cache_read_input_tokens: 3000, output_tokens: 50 }
  say('one', 'assistant', [{ type: 'thinking', thinking: 'x' }], { id: 'm1', model: 'claude-sonnet-5-6', usage })
  say('one', 'assistant', [{ type: 'text', text: 'Fixed' }], { id: 'm1', model: 'claude-sonnet-5-6', usage, stop_reason: 'end_turn' })
  let [s] = (await get()).sessions
  assert.deepEqual([s.used, s.context], [260, 3210], 'one answer in two lines is counted once')
  assert.deepEqual((await post('talk', { session: 'claude:one' }))[1].talk.map(m => [m.who, m.text]), [['user', 'Fix the cart'], ['agent', 'Fixed']])

  where = 'yes'; assert.equal((await post('write', { session: 'claude:one', text: 'Hi' }))[1].did, 'shown')
  where = 'unclear'; assert.equal((await post('write', { session: 'claude:one', text: 'Hi' }))[1].did, 'unclear')
  assert.equal(turns.length, 0, 'nothing was sent behind the back of a window')
  assert.equal((await post('write', { session: 'claude:one', text: 'And why?', force: true }))[1].did, 'sent')
  assert.deepEqual([turns[0].session, turns[0].model, turns[0].commands, turns[0].text], ['one', 'claude-sonnet-5-6', false, 'And why?'])
  assert.equal((await post('write', { session: 'claude:one', text: 'More' }))[0], 409)

  // Stopped in the middle: its log says nothing about that
  say('one', 'user', 'And why?')
  await post('hush', { session: 'claude:one' })
  ;[s] = (await get()).sessions
  assert.equal(s.state, 'stopped')
  assert.equal((await post('write', { session: 'claude:one', text: 'Go on' }))[1].did, 'sent', 'a session of the page needs no question')
  turns[1].end({ text: 'ok', denied: ['Bash', 'Bash'] })
  assert.match((await get()).sessions[0].chat.note, /not allowed to use: Bash$/)

  // It calls another one
  say('one', 'assistant', [{ type: 'tool_use', id: 'call1', name: 'Bash', input: { command: 'node "/x/bin/pixel-crew.js" invite claude "Write the tests"' } }], { id: 'm2' })
  let state = await get()
  assert.deepEqual(state.invites, [{ id: 'call1', session: 'claude:one', to: 'claude', text: 'Write the tests' }])
  assert.equal(turns.length, 2, 'nobody comes in without the user')
  assert.equal((await post('pass', { session: 'claude:one', to: 'claude', text: 'Write the tests', whole: true, here: true, invite: 'call1' }))[0], 200)
  assert.match(turns[2].text, /The whole conversation[\s\S]*-talk/)
  assert.equal(opened.length, 0)
  say('fresh', 'user', turns[2].text)
  state = await get()
  assert.deepEqual([state.invites.length, state.sessions.find(x => x.id === 'claude:fresh').from, state.sessions.find(x => x.id === 'claude:fresh').chat.on], [0, 'claude:one', true])
})

test('a team waits before it uses up the last of a limit', async () => {
  const heard = [], teams = new Teams({ left: a => a === 'claude' ? 6 : 80, take: (agent, o, prompt) => { heard.push(prompt); return { answer: Promise.resolve({ session: 's', text: 'Done' }), stop() {} } } })
  const team = teams.create({ task: 'x', cwd, roles: { builder: 'claude' }, thrift: true })
  const rest = async () => { for (let i = 0; i < 200 && (team.status === 'working' || teams.running.size); i++) await new Promise(ok => setTimeout(ok, 10)) }
  await rest()
  assert.match(team.reason, /^Only 6% of the limit/); assert.equal(heard.length, 0)
  teams.go(team.id, {}); await rest()
  assert.equal(heard.length, 1); assert.match(heard[0], /Every token counts/); assert.equal(team.status, 'agreed')
})
