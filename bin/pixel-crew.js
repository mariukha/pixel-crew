#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { parseArgs } from 'node:util'
import { pageKey } from '../src/crew.js'
import { tell } from '../src/readers/own.js'
import { serve } from '../src/server.js'
import { forget, teach } from '../src/teach.js'
import { Teams } from '../src/team.js'
import { Watcher } from '../src/watch.js'

const HELP = `pixel-crew: your coding agents as pixel people in one room

  pixel-crew                 open the room
  pixel-crew check           what was found on this computer, without any texts
  pixel-crew tell <name> <state> [words]
                             show any other agent or script in the room
                             states: think read write run ask done limit error stopped

  pixel-crew invite <tool> <text>
                             an agent asks you to let another one in
  pixel-crew teach           teach the agents that command (forget: undo it)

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
if (!(hours > 0) || !(port >= 0 && port < 65536) || (job && !['check', 'tell', 'invite', 'teach', 'forget'].includes(job))) stop(HELP)

if (job === 'tell') {
  try { tell(rest[0], rest[1], rest.slice(2).join(' ')) } catch (e) { stop(e.message) }
} else if (job === 'invite') {
  // Nothing is done here. Pixel Crew sees this command in the log of the agent, so it knows who asked
  if (!['claude', 'codex', 'gemini', 'antigravity', 'agy'].includes(rest[0]) || !rest[1]) stop('Say whom and why: pixel-crew invite codex "what it should do"')
  console.log('Asked. The user will let the new agent in on the page of Pixel Crew. Do not wait for it.')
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
} else {
  const key = pageKey(), open = url => {
    if (!values['no-open']) {
      const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]]
      spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
    }
  }
  try {
    const teams = values.demo ? null : new Teams(), server = await serve({ port, hours, demo: values.demo, key, teams }), url = `http://localhost:${server.address().port}/?key=${key}`
    console.log(`Pixel Crew is at ${url}\nLeave this window open. Press Ctrl+C to stop.`)
    // The teams end together with the room
    for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { server.emit('close'); process.exit() })
    open(url)
  } catch (e) {
    if (e.code !== 'EADDRINUSE') stop(e.message)
    const ours = await fetch(`http://localhost:${port}/api/hello`, { signal: AbortSignal.timeout(2000) }).then(r => r.json()).then(d => d.app === 'pixel-crew').catch(() => false)
    if (!ours) stop(`Another program uses port ${port}. Pick a different one, for example --port ${port + 1}.`)
    console.log('Pixel Crew is already running. Opening its page.')
    open(`http://localhost:${port}/?key=${key}`)
  }
}
