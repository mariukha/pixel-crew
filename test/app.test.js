import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { atLogin, makeApp } from '../src/app.js'
import { serve } from '../src/server.js'

process.env.PIXEL_CREW_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-'))

test('the app for a Mac holds a whole copy of the program', { skip: process.platform === 'win32' }, () => {
  const place = fs.mkdtempSync(path.join(os.tmpdir(), "it's ")), app = makeApp(place), run = path.join(app, 'Contents', 'MacOS', 'pixel-crew')
  assert.equal(makeApp(place), app, 'making it again replaces it')
  assert.ok(fs.statSync(run).mode & 0o100)
  execFileSync('sh', ['-n', run])
  assert.match(execFileSync(process.execPath, [path.join(app, 'Contents', 'Resources', 'bin', 'pixel-crew.js'), '--help']).toString(), /in the notch/)
})
test('starting with the Mac: not said yet, yes, no', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agents-')), ask = yes => atLogin(yes, '/A & B/Pixel Crew.app', dir)
  assert.deepEqual([ask(), ask(true), ask()], [null, true, true])
  assert.match(fs.readFileSync(path.join(dir, fs.readdirSync(dir)[0]), 'utf8'), /A &amp; B/)
  assert.deepEqual([ask(false), ask()], [false, false]); assert.deepEqual(fs.readdirSync(dir), [])
})
test('the notch: its own page with the size of the notch, a shared look, and the way out', async t => {
  let page = 0, quit = 0
  const key = 'k'.repeat(32), server = await serve({ port: 0, key, app: { page: () => page++, quit: () => quit++ } })
  t.after(() => server.close())
  const root = `http://localhost:${server.address().port}`, r = await fetch(`${root}/notch.html?key=${key}&w=185&h=x"y`, { redirect: 'manual' }), cookie = r.headers.get('set-cookie').split(';')[0]
  assert.equal(r.headers.get('location'), '/notch.html?w=185&h=32')
  assert.equal((await fetch(`${root}/notch.html`)).status, 403)
  const post = async (what, body = {}) => (await fetch(`${root}/api/${what}`, { method: 'POST', headers: { cookie, origin: root, 'content-type': 'application/json' }, body: JSON.stringify(body) })).status
  assert.equal(await post('look', { key: 'place', value: 'moon' }), 200); assert.equal(await post('look', { key: '__proto__', value: 'x' }), 400)
  assert.equal((await (await fetch(`${root}/api/state`, { headers: { cookie } })).json()).look.place, 'moon')
  await post('page'); await post('quit'); await new Promise(ok => setTimeout(ok, 200))
  assert.deepEqual([page, quit], [1, 1])
})
