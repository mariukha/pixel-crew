import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { asking, Asks, setAsking, tellPort, wish } from '../src/asks.js'
import { serve } from '../src/server.js'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "my asks "))
process.env.PIXEL_CREW_HOME = path.join(dir, 'crew'); process.env.CLAUDE_CONFIG_DIR = path.join(dir, 'claude'); process.env.CODEX_HOME = path.join(dir, 'codex')
const claude = path.join(dir, 'claude', 'settings.json'), codex = path.join(dir, 'codex', 'hooks.json'), json = f => JSON.parse(fs.readFileSync(f, 'utf8'))
const theirs = { model: 'opus', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }], PermissionRequest: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'mine.sh' }] }] } }

test('the settings of the user keep all that was in them', () => {
  assert.equal(asking(), null)
  fs.mkdirSync(path.dirname(claude)); fs.mkdirSync(path.dirname(codex)); fs.writeFileSync(claude, JSON.stringify(theirs))
  setAsking(true); setAsking(true)
  assert.equal(asking(), true)
  assert.equal(json(claude).model, 'opus'); assert.equal(json(claude).hooks.PermissionRequest.length, 2); assert.equal(json(codex).hooks.PermissionRequest.length, 1)
  setAsking(false)
  assert.deepEqual(json(claude), theirs); assert.deepEqual(json(codex), {}); assert.equal(asking(), false)
  fs.writeFileSync(codex, '{ "hooks": // mine\n}')
  assert.throws(() => setAsking(true), /cannot read/); assert.deepEqual(json(claude), theirs, 'nothing is changed by half'); fs.rmSync(codex)
})
test('the wish is shown in full, and nothing in it can hide', () => {
  assert.deepEqual(wish('Bash', { command: 'rm a\nrm b', description: 'Clean' }), { tool: 'Bash', text: 'rm a\nrm b', why: 'Clean' })
  assert.equal(wish('Bash', { command: 'ls \u202egpj.x\r\u200b' }).text, 'ls \\u202egpj.x\\u000d\\u200b')
  assert.match(wish('Edit', { file_path: '/a.js', old_string: 'x', new_string: 'y' }).text, /a\.js[\s\S]*- x\n\+ y/)
  assert.match(wish('mcp__mail__send', { to: 'Ann' }).text, /Ann/)
})
test('who waits, how long, and who does not', async () => {
  const a = new Asks({ patience: { claude: 5000, codex: 60 } }), what = { session: 's', cwd: '/w', tool: 'Bash', input: { command: 'ls' } }
  assert.equal(await a.add({ ...what, agent: 'codex' }).answer, null, 'nobody looks at the page')
  a.look(); const c = a.add({ ...what, agent: 'codex' }); assert.equal(a.waiting().length, 1); assert.equal(await c.answer, null, 'then it asks in its window')
  assert.equal(await a.add({ ...what, agent: 'claude', input: { command: 'x'.repeat(70_000) } }).answer, null, 'too long to be read here')
  const one = a.add({ ...what, agent: 'claude' }), two = a.add({ ...what, agent: 'claude' }), [first] = a.waiting()
  a.answer(first.id, 'deny'); assert.equal(await one.answer, 'deny'); assert.equal(a.answer(first.id, 'allow'), false)
  a.waiting(() => ({ updated: Date.now() + 5000 })); assert.equal(await two.answer, null, 'it was answered in the window')
})
test('the way from the agent to the page and back', async t => {
  const key = 'k'.repeat(32), server = await serve({ port: 0, key }), port = server.address().port, root = `http://localhost:${port}`, headers = { origin: root, cookie: `crew${port}=${key}`, 'content-type': 'application/json' }
  t.after(() => server.close())
  setAsking(true); tellPort(port); fs.writeFileSync(path.join(process.env.PIXEL_CREW_HOME, 'key'), key)
  const event = { session_id: 'abc', cwd: '/w', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'git push' } }
  const ask = (more = {}, env = {}) => new Promise(ok => { const c = spawn(json(claude).hooks.PermissionRequest.at(-1).hooks[0].command, { shell: true, env: { ...process.env, PIXEL_CREW_QUIET: '', ...env } }); let out = ''; c.stdout.on('data', d => { out += d }); c.on('close', code => ok([code, out && JSON.parse(out).hookSpecificOutput.decision.behavior])); c.stdin.end(JSON.stringify({ ...event, ...more })) })
  const waits = async () => { for (let i = 0; i < 200; i++) { const { asks } = await (await fetch(`${root}/api/state?seen`, { headers })).json(); if (asks.length) return asks[0]; await new Promise(ok => setTimeout(ok, 25)) } throw new Error('nobody asked') }
  const say = async (id, answer) => (await fetch(`${root}/api/answer`, { method: 'POST', headers, body: JSON.stringify({ id, answer }) })).status
  for (const [answer, got] of [['allow', 'allow'], ['deny', 'deny'], [undefined, ''], ['yes please', '']]) {
    const done = ask(), a = await waits(); assert.deepEqual([a.session, a.text], ['claude:abc', 'git push'])
    assert.equal(await say(a.id, answer), 200); assert.deepEqual(await done, [0, got]); assert.equal(await say(a.id, 'allow'), 409)
  }
  assert.deepEqual(await ask({ tool_name: 'AskUserQuestion' }), [0, '']); assert.deepEqual(await ask({}, { PIXEL_CREW_QUIET: '1' }), [0, ''])
  assert.equal((await fetch(`${root}/api/ask`, { method: 'POST', headers: { ...headers, cookie: '' }, body: '{}' })).status, 403)
  tellPort(1); assert.deepEqual(await ask(), [0, ''], 'the page is closed'); setAsking(false)
})
