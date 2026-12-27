#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { parseArgs } from 'node:util'
import { pageKey } from '../src/crew.js'
import { tell } from '../src/readers/own.js'
import { refreshHook, setAsking, tellPort } from '../src/asks.js'
import { atLogin, isApp, makeApp, showNotch } from '../src/app.js'
import { serve } from '../src/server.js'
import { forget, refresh, teach } from '../src/teach.js'
import { readOther, whoIsHere } from '../src/mates.js'
import { showTab } from '../src/tab.js'
import { Teams } from '../src/team.js'
import { Watcher } from '../src/watch.js'

const HELP = `pixel-crew: your coding agents as pixel people in one room

  pixel-crew                 open the room
  pixel-crew app             Mac: make the app that lives in the notch, and open it
  pixel-crew notch           Mac: only show it in the notch, without making an app
  pixel-crew check           what was found on this computer, without any texts
  pixel-crew tell <name> <state> [words]
                             show any other agent or script in the room
                             states: think read write run ask done limit error stopped

  pixel-crew crew            for agents: who else is at work here, and on what
  pixel-crew read <name>     for agents: what another one was asked, said and changed
  pixel-crew invite <tool> <text>
                             an agent asks you to let another one in
  pixel-crew teach           teach the agents that command (forget: undo it)

  pixel-crew answers         let Claude Code and Codex ask for your OK on the page too
                             (answers off: undo it)

  --demo         made-up agents instead of yours
  --hours <n>    how far back to look (12)
  --port <n>     port of the page (4747)
  --no-open      do not open the browser
`
const stop = text => { console.error(text); process.exit(1) }
let values, positionals
try {
  ({ values, positionals } = parseArgs({ allowPositionals: true, options: { demo: { type: 'boolean' }, hours: { type: 'string', default: '12' }, port: { type: 'string', default: '4747' }, 'no-open': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }))
} catch (e) { stop(`${e.message}\n\n${HELP}`) }
const hours = Number(values.hours), port = Number(values.port), [job, ...rest] = positionals
if (values.help) { console.log(HELP); process.exit() }
if (!(hours > 0) || !(port >= 0 && port < 65536) || (job && !['check', 'tell', 'crew', 'read', 'invite', 'teach', 'forget', 'answers', 'app', 'notch'].includes(job))) stop(HELP)

if (job === 'tell') {
  try { tell(rest[0], rest[1], rest.slice(2).join(' ')) } catch (e) { stop(e.message) }
} else if (job === 'invite') {
  // Nothing is done here. Pixel Crew sees this command in the log of the agent, so it knows who asked
  if (!['claude', 'codex', 'gemini', 'antigravity', 'agy'].includes(rest[0]) || !rest[1]) stop('Say whom and why: pixel-crew invite codex "what it should do"')
  console.log('Asked. The user will let the new agent in on the page of Pixel Crew. Do not wait for it.')
} else if (job === 'crew' || job === 'read') {
  try { console.log(job === 'crew' ? await whoIsHere(port) : await readOther(rest.join(' '), port)) } catch (e) { stop(e.message) }
  process.exit()
} else if (job === 'answers') {
  const yes = rest[0] !== 'off'
  try { console.log(`${yes ? 'Written' : 'Removed from'}:\n${setAsking(yes).join('\n')}${yes ? '\nWhen you start Codex next time, it asks whether you trust this hook.' : ''}`) } catch (e) { stop(e.message) }
} else if (job === 'teach') console.log(`Written:\n${teach().join('\n')}`)
else if (job === 'forget') { forget(); console.log('Removed.') }
else if (job === 'check') {
  const w = new Watcher({ hours }), { agents, sessions } = w.look()
  if (!agents.length) console.log('No agents found.')
  for (const a of agents) {
    const mine = sessions.filter(s => s.agent === a.key), count = {}
    for (const s of mine) count[s.state] = (count[s.state] ?? 0) + 1
    console.log(`${a.name}: ${mine.length} in the last ${hours} hours. ${Object.entries(count).map(([k, n]) => `${k} ${n}`).join(', ')}${w.bad[a.key] ? `. Lines not understood: ${w.bad[a.key]}` : ''}`)
  }
} else if (job === 'app') {
  if (process.platform !== 'darwin') stop('The app is only for a Mac. Run pixel-crew without a word to open the page.')
  // An older one in the notch makes way for the new one
  const root = `http://localhost:${port}`, old = await fetch(`${root}/api/hello`, { signal: AbortSignal.timeout(2000) }).then(r => r.json()).catch(() => ({}))
  if (old.app === 'pixel-crew' && old.notch) {
    await fetch(`${root}/api/quit`, { method: 'POST', headers: { origin: root, cookie: `crew${port}=${pageKey()}`, 'content-type': 'application/json' }, body: '{}' }).then(r => { if (r.status === 409) stop('Agents are at work in the app that is open. Quit it when they have finished, then try again.') }, () => {})
    await new Promise(ok => setTimeout(ok, 1500))
  }
  const file = makeApp()
  spawn('open', [file], { stdio: 'ignore' })
  console.log(`The app is here: ${file}\nIt lives in the notch at the top of the screen. You can close this window.`)
} else {
  if (job === 'notch' && process.platform !== 'darwin') stop('There is no notch here. Run pixel-crew without a word to open the page.')
  const key = pageKey(), open = (url, now) => {
    if (now || !values['no-open']) {
      const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]]
      spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
    }
  }
  try {
    const teams = values.demo ? null : new Teams(), app = {}, server = await serve({ port, hours, demo: values.demo, key, teams, app }), url = `http://localhost:${server.address().port}/?key=${key}`
    console.log(isApp ? `Started ${new Date().toISOString()}` : `Pixel Crew is at ${url}\nLeave this window open. Press Ctrl+C to stop.`)
    refresh(); refreshHook(); if (!values.demo) tellPort(server.address().port)
    if (isApp && atLogin()) atLogin(true) // the app may have been moved
    // The teams end together with the room
    const end = () => { notch?.kill(); server.emit('close'); process.exit() }
    let notch
    app.page = async session => { app.wanted = session ? { at: Date.now(), session } : null; if (!await showTab(server.address().port)) open(session ? `${url}#${encodeURIComponent(session)}` : url, true) }; app.quit = end; app.login = isApp ? atLogin : undefined
    for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, end)
    app.notch = job === 'notch'
    if (job !== 'notch') open(url)
    else {
      // The agents work on when only the window has failed, so it is opened again
      let left = 3
      const show = () => { const began = Date.now(); notch = showNotch(server.address().port, key); notch.on('close', () => { notch = null; if (Date.now() - began > 60_000) left = 3; if (left-- > 0) setTimeout(show, 1000); else { console.log('The notch did not open, so here is the page.'); open(url) } }) }
      show()
    }
  } catch (e) {
    if (e.code !== 'EADDRINUSE') stop(e.message)
    const ours = await fetch(`http://localhost:${port}/api/hello`, { signal: AbortSignal.timeout(2000) }).then(r => r.json()).then(d => d.app === 'pixel-crew').catch(() => false)
    if (!ours) stop(`Another program uses port ${port}. Pick a different one, for example --port ${port + 1}.`)
    if (job === 'notch') { const now = await fetch(`http://localhost:${port}/api/hello`).then(r => r.json()); if (now.notch) { console.log('It is already in the notch.'); process.exit() } showNotch(port, key).on('close', () => process.exit()) } else { console.log('Pixel Crew is already running. Opening its page.'); open(`http://localhost:${port}/?key=${key}`) }
  }
}
