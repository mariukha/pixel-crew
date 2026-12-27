import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mates-'))
Object.assign(process.env, { PIXEL_CREW_HOME: path.join(dir, 'crew'), CLAUDE_CONFIG_DIR: path.join(dir, 'claude'), CODEX_HOME: path.join(dir, 'codex'), GEMINI_CLI_HOME: dir, HOME: dir, CLAUDE_CODE_SESSION_ID: 'me' })
delete process.env.CODEX_THREAD_ID
const { readOther, whoIsHere } = await import('../src/mates.js')
const { serve } = await import('../src/server.js')
const { pageKey } = await import('../src/crew.js')
const { hideSecrets } = await import('../src/brief.js')
const { inviteIn } = await import('../src/session.js')
const { forget, refresh, taught, teach } = await import('../src/teach.js')
const { turn } = await import('../src/turn.js')
const { Talks } = await import('../src/talks.js')

const work = path.join(dir, 'shop'), logs = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', 'x')
fs.mkdirSync(work); fs.mkdirSync(logs, { recursive: true })
const say = (id, type, content, more) => fs.appendFileSync(path.join(logs, `${id}.jsonl`), JSON.stringify({ type, sessionId: id, cwd: work, timestamp: new Date().toISOString(), message: { role: type, content, ...more } }) + '\n')
say('me', 'user', 'My own task')
say('other-session', 'user', 'Fix the cart with token=abcdef123456')
say('other-session', 'assistant', [{ type: 'tool_use', id: 'e1', name: 'Edit', input: { file_path: path.join(work, 'cart.js') } }])
say('other-session', 'user', [{ type: 'tool_result', tool_use_id: 'e1' }])
say('other-session', 'assistant', [{ type: 'text', text: 'The cart adds up now.' }], { stop_reason: 'end_turn' })

for (const [how, start] of [['from the logs', async () => 1], ['from the program that runs', async t => { const s = await serve({ port: 0, key: pageKey() }); t.after(() => s.close()); return s.address().port }]])
  test(`agents see each other, ${how}`, async t => {
    const port = await start(t), here = await whoIsHere(port, work)
    assert.match(here, /^- claude:-session "Fix the cart.*" done, in this folder, changed cart\.js$/)
    assert.doesNotMatch(here, /My own task/)
    for (const who of ['claude:-session', 'the cart', 'claude']) {
      const text = await readOther(who, port)
      assert.match(text, /Fix the cart[\s\S]*The cart adds up now\.[\s\S]*cart\.js[\s\S]*whole conversation is in/)
      assert.doesNotMatch(text, /abcdef123456|Pick this work up/)
    }
    await assert.rejects(readOther('nobody at all', port), /Nobody is called/)
  })
test('the skill goes to the tools that are used, is renewed, and goes away', () => {
  fs.mkdirSync(path.join(dir, '.gemini', 'antigravity-cli'), { recursive: true })
  assert.equal(taught(), false); refresh(); assert.equal(taught(), false, 'nothing is written without a yes')
  const places = teach().map(f => path.relative(dir, f).replaceAll(path.sep, '/'))
  assert.deepEqual(places, ['claude/skills/pixel-crew/SKILL.md', '.gemini/config/skills/pixel-crew/SKILL.md'])
  const file = path.join(dir, places[0]), text = fs.readFileSync(file, 'utf8')
  assert.ok(text.match(/^description: (.*)$/m)[1].length < 260, 'this line is in every talk, so it is short')
  fs.writeFileSync(file, text.replace('briefly', 'old')); refresh(); assert.equal(fs.readFileSync(file, 'utf8'), text)
  forget(); assert.equal(fs.existsSync(path.dirname(file)), false)
})
test('small things that went wrong once', async () => {
  assert.equal(hideSecrets('postgres://bob:hunter22@db/x and Authorization: Bearer abcdefghijklmnop1234'), 'postgres://bob:[hidden]@db/x and Authorization: Bearer [hidden]')
  assert.deepEqual(inviteIn('cd "/a b" && node /x/pixel-crew.js invite claude "Go"'), { to: 'claude', text: 'Go' })
  assert.match((await turn('claude', { cwd: '/no/such/folder' }, 'x').answer).error, /The folder is gone/)
  const talks = new Talks({ crew: { ours() {} }, take: () => ({ answer: new Promise(() => {}), stop() {} }) }); let quit = 0
  const server = await serve({ port: 0, talks, app: { quit: () => quit++ } }), root = `http://localhost:${server.address().port}`
  const post = async body => (await fetch(`${root}/api/quit`, { method: 'POST', headers: { origin: root, 'content-type': 'application/json' }, body: JSON.stringify(body) })).status
  talks.begin('claude', dir, 'x'); assert.equal(await post({}), 409, 'agents at work are not stopped by accident'); assert.equal(await post({ force: true }), 200)
  await new Promise(ok => setTimeout(ok, 200)); assert.equal(quit, 1); server.close()
})
