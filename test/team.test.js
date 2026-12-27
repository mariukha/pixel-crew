import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { uncommitted } from '../src/changes.js'
import { question, Teams, verdict } from '../src/team.js'
import { clean, flags, readAgy, readCodex, readGemini } from '../src/models.js'
import { turn } from '../src/turn.js'
import { forWindows } from '../src/win.js'

process.env.PIXEL_CREW_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-'))

function folder(git = true) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'work-')), run = (...a) => execFileSync('git', a, { cwd, stdio: 'pipe' }).toString()
  if (git) { run('init', '-q'); fs.writeFileSync(path.join(cwd, 'old.txt'), 'old\n'); run('add', '.'); run('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x'); fs.appendFileSync(path.join(cwd, 'old.txt'), 'the user was here\n') }
  return { cwd, run }
}
/** Agents who answer from a list. Each entry is an answer, or a function that also does something. */
function actors(script, cwd) {
  const heard = [], sessions = {}
  const take = (agent, o, prompt) => {
    heard.push({ agent, ...o, prompt })
    let stop
    const answer = new Promise(ok => {
      const session = o.session ?? `${agent}-${sessions[agent] = (sessions[agent] ?? 0) + 1}`
      stop = () => ok({ stopped: true, session })
      let a = script.shift()
      if (typeof a === 'function') a = a(cwd)
      if (a !== 'hang') setImmediate(ok, { session, text: null, error: null, ...typeof a === 'string' ? { text: a } : a })
    })
    return { answer, stop: () => stop() }
  }
  return { take, heard }
}
const settled = async (teams, t) => { for (let i = 0; i < 2000; i++) { if (t.status !== 'working' && !teams.running.size) return; await new Promise(ok => setTimeout(ok, 10)) } throw new Error(`still ${t.status}`) }
const reached = async (heard, n) => { for (let i = 0; i < 800 && heard.length < n; i++) await new Promise(ok => setTimeout(ok, 10)); assert.equal(heard.length, n) }
const write = (name, text, says) => cwd => { fs.writeFileSync(path.join(cwd, name), text); return says }
const roles = { builder: 'claude', checker: 'codex' }

test('the lines that steer the work are found, also when decorated', () => {
  assert.deepEqual(['x\n**VERDICT: FIX**', 'VERDICT: OK\n\n> Verdict: fix.', '`VERDICT: OK`', 'no verdict: ok here'].map(verdict), ['FIX', 'FIX', 'OK', null])
  assert.equal(question('Done.\n**ASK:** Which colour?'), 'Which colour?')
  assert.equal(question('Task: none'), null)
})
test('the work goes round until they agree, and each hears only what is new', async () => {
  const { cwd, run } = folder(), { take, heard } = actors([write('a.txt', 'one\n', 'I wrote a'), 'Bug in a\nVERDICT: FIX', write('a.txt', 'two\n', 'Fixed a'), 'VERDICT: OK'], cwd)
  const teams = new Teams({ take }), t = teams.create({ task: 'Make a', cwd, roles })
  await settled(teams, t)
  assert.equal(t.status, 'agreed')
  assert.deepEqual(heard.map(h => [h.agent, h.session, h.write]), [['claude', null, true], ['codex', null, false], ['claude', 'claude-1', true], ['codex', 'codex-1', false]])
  assert.match(heard[1].prompt, /Make a[\s\S]*I wrote a[\s\S]*\+one/)
  assert.doesNotMatch(heard[1].prompt, /the user was here/, 'your own changes are not theirs')
  assert.match(heard[2].prompt, /Bug in a/); assert.doesNotMatch(heard[2].prompt, /## The task/)
  assert.match(heard[3].prompt, /-one\n\+two/)
  assert.deepEqual(t.talk.map(m => m.files), [['a.txt'], [], ['a.txt'], []])
  assert.equal(run('diff', '--cached', '--name-only'), '', 'the index of the user is untouched')
})
test('a plan reaches both others, and three checks are the end', async () => {
  const { cwd } = folder(false), bad = 'Still bad\nVERDICT: FIX', { take, heard } = actors(['The plan is X', 'b1', bad, 'b2', bad, 'b3', bad, 'b4', 'VERDICT: OK'], cwd)
  const teams = new Teams({ take }), t = teams.create({ task: 'T', cwd, roles: { planner: 'gemini', ...roles } })
  await settled(teams, t)
  assert.deepEqual([t.status, t.round], ['rounds', 3])
  assert.match(heard[1].prompt, /The plan is X/); assert.match(heard[2].prompt, /The plan is X[\s\S]*not in git/); assert.doesNotMatch(heard[3].prompt, /The plan is X/)
  teams.go(t.id); await settled(teams, t)
  assert.equal(t.status, 'agreed')
})
test('a question waits for you, and your answer goes to the one who asked', async () => {
  const { cwd } = folder(), { take, heard } = actors(['ASK: Red or blue?', 'Made it blue', 'VERDICT: OK', 'And bold', 'VERDICT: OK'], cwd)
  const teams = new Teams({ take }), t = teams.create({ task: 'T', cwd, roles })
  await settled(teams, t)
  assert.deepEqual([t.status, t.reason], ['waiting', 'Red or blue?'])
  assert.throws(() => teams.go(t.id))
  teams.go(t.id, { text: 'Blue' }); await settled(teams, t)
  assert.match(heard[1].prompt, /The user adds\n\nBlue/); assert.equal(heard[1].session, 'claude-1')
  teams.go(t.id, { text: 'Bold too' }); await settled(teams, t)
  assert.equal(t.status, 'agreed'); assert.match(heard[3].prompt, /Bold too/)
})
test('stopped in the middle, gone on, also after the room was closed', async () => {
  const { cwd } = folder(), { take, heard } = actors(['hang', 'hang'], cwd)
  const teams = new Teams({ take }), t = teams.create({ task: 'T', cwd, roles })
  await reached(heard, 1)
  assert.throws(() => teams.remove(t.id)); assert.equal(teams.busyIn(cwd), true)
  teams.stop(t.id); await settled(teams, t)
  assert.equal(t.status, 'stopped')
  teams.go(t.id, { text: 'Hurry' }); await reached(heard, 2)
  assert.match(heard[1].prompt, /cut off[\s\S]*Hurry/); assert.equal(heard[1].session, 'claude-1')

  const next = actors([{ error: 'No conversation found' }, 'Done', 'VERDICT: OK'], cwd), later = new Teams({ take: next.take }), same = later.get(t.id)
  assert.deepEqual([same.status, same.reason], ['stopped', 'closed'])
  same.roles.builder.cutOff = true
  later.go(t.id); await settled(later, same)
  assert.equal(same.status, 'agreed'); assert.equal(next.heard[1].session, null, 'a session that was never written is begun anew')
  teams.stop(t.id)
})
test('an agent out of limit can be replaced, and the new one learns everything', async () => {
  const { cwd } = folder(), { take, heard } = actors(['Built it', { error: 'Usage limit reached' }, 'VERDICT: FIX because of X', 'Fixed', 'VERDICT: OK'], cwd)
  const teams = new Teams({ take }), t = teams.create({ task: 'The task', cwd, roles })
  await settled(teams, t)
  assert.deepEqual([t.status, t.reason, t.next], ['error', 'Usage limit reached', 'checker'])
  teams.go(t.id, { swap: { role: 'checker', agent: 'gemini' } }); await settled(teams, t)
  assert.equal(t.status, 'agreed')
  assert.equal(heard[2].agent, 'gemini'); assert.match(heard[2].prompt, /The task[\s\S]*Built it/)
})
test('a check without a verdict is asked for once more', async () => {
  const { cwd } = folder(), { take, heard } = actors(['Built', 'Looks fine to me', 'VERDICT: OK'], cwd)
  const teams = new Teams({ take }), t = teams.create({ task: 'T', cwd, roles })
  await settled(teams, t)
  assert.equal(t.status, 'agreed'); assert.match(heard[2].prompt, /no verdict/)
})
test('words to one of them reach only that one', async () => {
  const { cwd } = folder(), { take, heard } = actors(['Built', 'VERDICT: OK', 'Looked at the names\nVERDICT: FIX', 'Renamed', 'VERDICT: OK', 'New plan', 'Built again', 'VERDICT: OK'], cwd)
  const teams = new Teams({ take }), t = teams.create({ task: 'T', cwd, roles: { ...roles } })
  await settled(teams, t)
  teams.go(t.id, { text: 'Look at the names, SECRET', to: 'checker' }); await settled(teams, t)
  assert.equal(t.status, 'agreed')
  assert.deepEqual(heard.map(h => h.agent), ['claude', 'codex', 'codex', 'claude', 'codex'])
  assert.match(heard[2].prompt, /only to you\n\nLook at the names, SECRET/)
  assert.ok([0, 1, 3, 4].every(i => !heard[i].prompt.includes('SECRET')))
  teams.get(t.id).roles.builder = { agent: 'gemini', session: null }
  teams.go(t.id, { text: 'More' }); await settled(teams, t)
  assert.doesNotMatch(heard[5].prompt, /SECRET/, 'not even one who takes the place over'); assert.match(heard[5].prompt, /The user adds\n\nMore/)
})
test('words to all, written in the middle, are heard by each', async () => {
  const { cwd } = folder(); let teams, t
  const { take, heard } = actors(['Built', () => { teams.go(t.id, { text: 'In blue' }); return 'VERDICT: OK' }, 'Blue now', 'VERDICT: OK'], cwd)
  teams = new Teams({ take }); t = teams.create({ task: 'T', cwd, roles })
  await settled(teams, t)
  assert.equal(heard.length, 4); assert.match(heard[2].prompt, /In blue/); assert.match(heard[3].prompt, /In blue/)
})
test('one alone, with a model and a level of thinking', async () => {
  const { cwd } = folder(), { take, heard } = actors(['Built'], cwd), teams = new Teams({ take })
  const t = teams.create({ task: 'T', cwd, roles: { builder: { agent: 'codex', model: 'm-1', effort: 'high' } } })
  await settled(teams, t)
  assert.equal(t.status, 'agreed'); assert.deepEqual([heard[0].model, heard[0].effort], ['m-1', 'high'])
  assert.deepEqual(flags('codex', { model: 'm-1', effort: 'high' }), ['-m', 'm-1', '-c', 'model_reasoning_effort=high'])
  assert.deepEqual(flags('claude', { effort: 'max' }), ['--effort', 'max']); assert.deepEqual(flags('gemini', { model: 'g', effort: 'high' }), ['-m', 'g'])
  assert.throws(() => clean({ model: '--yolo' })); assert.throws(() => clean({ model: 'a; rm' })); assert.equal(clean({ effort: 'x y' }).effort, null)
})
test('one who checks himself: one talk, and it goes round until all is well', async () => {
  const { cwd } = folder(), { take, heard } = actors([write('a.txt', 'one\n', 'I wrote a'), 'Bug in a\nVERDICT: FIX', write('a.txt', 'two\n', 'Fixed a'), 'VERDICT: OK'], cwd)
  const teams = new Teams({ take }), t = teams.create({ task: 'Make a', cwd, roles: { builder: { agent: 'antigravity', model: 'm-1' }, checker: { agent: 'antigravity', self: true } } })
  assert.equal(teams.of('antigravity:antigravity-1'), undefined)
  await settled(teams, t)
  assert.equal(t.status, 'agreed')
  assert.deepEqual(heard.map(h => [h.session, h.write, h.model]), [[null, true, 'm-1'], ['antigravity-1', false, 'm-1'], ['antigravity-1', true, 'm-1'], ['antigravity-1', false, 'm-1']])
  assert.doesNotMatch(heard[0].prompt, /With you|for the checker/)
  assert.match(heard[1].prompt, /your own work[\s\S]*a\.txt/); assert.doesNotMatch(heard[1].prompt, /\+one|## The task/, 'he knows it already')
  assert.match(heard[2].prompt, /that you found/); assert.doesNotMatch(heard[2].prompt, /Bug in a/)
  assert.equal(teams.of('antigravity:antigravity-1').role, 'builder')
})
test('the lists of models are read from what the tools print', () => {
  assert.deepEqual(readCodex('note\n{"models":[{"slug":"a","display_name":"A","visibility":"list","supported_reasoning_levels":[{"effort":"low"}]},{"slug":"b","visibility":"hide"}]}'), [{ id: 'a', name: 'A', efforts: ['low'] }])
  assert.deepEqual(readGemini('Available Gemini Models:\n\nauto (Auto)\n  Description: x\n\ngemini-9 (gemini-9)\n  Context limit: 1').map(m => m.id), ['auto', 'gemini-9'])
  assert.deepEqual(readAgy('Available models:\ngemini-3.8-flash-high\n* claude-sonnet-9  Claude\n').map(m => [m.id, m.efforts.length]), [['gemini-3.8-flash-high', 0], ['claude-sonnet-9', 3]])
})
test('a turn: the message goes in, the answer, the session or the reason come out', async () => {
  const win = process.platform === 'win32', bin = fs.mkdtempSync(path.join(os.tmpdir(), 'bin-')), old = process.env.PATH
  const put = (name, js) => {
    if (win) fs.writeFileSync(path.join(bin, `${name}.cmd`), `@ECHO off\r\n"${process.execPath}" "%~dp0\\${name}" %*\r\n`) // as npm does it
    fs.writeFileSync(path.join(bin, name), `#!${process.execPath}\nlet i='';process.stdin.on('data',d=>i+=d).on('end',()=>{${js}})\n`, { mode: 0o755 })
  }
  put('claude', `console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,result:'heard '+i+' '+process.argv.includes('--resume')+' '+(process.argv.at(-1).match(/Bash\\(node "[^"]+" invite:\\*\\)/)?'quotes':process.argv.at(-1)),session_id:'s1'}))`)
  put('codex', `console.log('{"type":"thread.started","thread_id":"t1"}');console.log(JSON.stringify({type:'turn.failed',error:{message:'limit'}}));process.exitCode=1`)
  put('gemini', `setInterval(()=>{},1000)`)
  process.env.PATH = `${bin}${path.delimiter}${old}`
  try {
    const o = { cwd: bin, write: true }
    assert.deepEqual(await turn('claude', { ...o, session: 's1' }, 'привіт').answer, { session: 's1', text: 'heard привіт true quotes', error: null })
    const c = await turn('codex', o, 'x').answer
    assert.deepEqual([c.session, c.error], ['t1', 'limit'])
    const g = turn('gemini', o, 'x'); setTimeout(g.stop, 200)
    assert.equal((await g.answer).stopped, true)
    process.env.PATH = '/nowhere'
    assert.match((await turn('codex', o, 'x').answer).error, /codex was not found/)
  } finally { process.env.PATH = old }
})

test('the changes that are not committed yet, also in new files, and only in the files asked for', async () => {
  const { cwd, run } = folder()
  fs.writeFileSync(path.join(cwd, 'new one.txt'), 'hello\n'); fs.writeFileSync(path.join(cwd, 'other.txt'), 'x')
  const found = await uncommitted(cwd, ['old.txt', path.join(cwd, 'new one.txt'), 'gone.txt', '/etc/passwd', '../x'])
  assert.deepEqual(found.map(f => f.name), ['old.txt', 'new one.txt'])
  assert.match(found[0].text, /^\+the user was here$/m); assert.equal(found[1].text, '+hello')
  assert.match(run('status', '--porcelain'), /\?\? "?new one/)
  assert.equal(await uncommitted(fs.mkdtempSync(path.join(os.tmpdir(), 'no-')), ['a']), null)
})
test('on Windows a batch file gets its arguments as they are', () => {
  const there = f => f === 'C:\\npm\\codex.cmd' || f === 'C:\\bin\\claude.exe', env = { Path: 'C:\\bin;C:\\npm', ComSpec: 'cmd' }
  assert.deepEqual(forWindows('claude', ['a "b"'], env, there), ['C:\\bin\\claude.exe', ['a "b"'], {}])
  const [cmd, args, more] = forWindows('codex', ['', 'a&b "c"\\'], env, there)
  assert.equal(cmd, 'cmd'); assert.equal(more.windowsVerbatimArguments, true)
  const once = t => t.replace(/\^(.)/g, '$1')
  assert.equal(once(once(args[3].slice(1, -1))), 'C:\\npm\\codex.cmd "" "a&b \\"c\\"\\\\"')
  assert.equal(forWindows('gemini', [], env, there)[0], 'gemini')
})
