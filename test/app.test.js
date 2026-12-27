import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { atLogin, makeApp } from '../src/app.js'
import { chooseFolder, chooser } from '../src/folder.js'
import { serve } from '../src/server.js'
import { showTab } from '../src/tab.js'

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

test('choosing a folder: what was typed is only a place to begin with, never a part of the script', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pick ')), evil = '" & (do shell script "x") & "'
  const [, args] = chooser(evil, 'Where?', 'darwin'); assert.deepEqual(args.slice(-2), [evil, 'Where?']); assert.ok(args.slice(0, -2).every(a => !a.includes('shell')))
  const asked = [], run = answer => (bin, a, o, done) => { asked.push(o.env.CREW_FROM); setImmediate(() => done(answer ? null : { code: 1 }, answer)); return { kill() {} } }
  assert.equal(await chooseFolder(path.join(dir, 'not', 'there'), 'x', run('/a b/shop/\n')), '/a b/shop')
  assert.equal(await chooseFolder('~', 'x', run('')), null)
  assert.deepEqual(asked, [dir, os.homedir()])
  const server = await serve({ port: 0, choose: async from => `${from}/shop` }), root = `http://localhost:${server.address().port}`
  const r = await fetch(`${root}/api/folder`, { method: 'POST', headers: { origin: root, 'content-type': 'application/json' }, body: '{"from":"/a"}' })
  assert.deepEqual(await r.json(), { path: '/a/shop' }); server.close()
})

test('asking for the page again: an open tab is enough, and any trouble means a new one', { skip: process.platform !== 'darwin' }, async () => {
  const says = (e, out) => showTab(4747, (cmd, args, o, done) => { assert.equal(args.at(-1), 'http://localhost:4747/'); done(e, out) })
  assert.deepEqual([await says(null, 'yes\n'), await says(null, 'no\n'), await says(new Error('not allowed'), '')], [true, false, false])
})
test('the page gets its fonts and pictures from its own server', async t => {
  const key = 'k'.repeat(32), server = await serve({ port: 0, key }); t.after(() => server.close())
  const root = `http://localhost:${server.address().port}`, cookie = (await fetch(`${root}/?key=${key}`, { redirect: 'manual' })).headers.get('set-cookie').split(';')[0]
  const css = await (await fetch(`${root}/style.css`, { headers: { cookie } })).text(), fonts = [...css.matchAll(/url\(["']?([^"')]+\.woff2)/g)].map(m => m[1])
  assert.ok(fonts.length >= 3)
  for (const f of new Set(fonts)) { const r = await fetch(new URL(f, `${root}/`), { headers: { cookie } }); assert.deepEqual([r.status, r.headers.get('content-type').split(';')[0]], [200, 'font/woff2'], f) }
})
