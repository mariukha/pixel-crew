// Claude Code and Codex run this when they need the user's OK. It asks on the page of Pixel Crew and passes the answer on.
// When it says nothing, the agent asks in its own window as always. So it is silent whenever anything is wrong.
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const read = name => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), name), 'utf8')
try {
  let text = ''
  for await (const c of process.stdin) text += c
  const event = JSON.parse(text), port = JSON.parse(read('open.json')).port
  if (process.env.PIXEL_CREW_QUIET || ['AskUserQuestion', 'ExitPlanMode'].includes(event.tool_name)) process.exit()
  const body = JSON.stringify({ agent: process.argv[2], session: event.session_id, cwd: event.cwd, tool: event.tool_name, input: event.tool_input })
  const answer = await new Promise((ok, no) => http.request({ host: '127.0.0.1', port, path: '/api/ask', method: 'POST', headers: { host: `localhost:${port}`, origin: `http://localhost:${port}`, 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), cookie: `crew${port}=${read('key').trim()}` } },
    res => { let t = ''; res.setEncoding('utf8').on('data', d => { t += d }).on('end', () => ok(res.statusCode === 200 ? JSON.parse(t).answer : null)).on('error', no) }).on('error', no).end(body))
  if (answer === 'allow' || answer === 'deny') console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: answer === 'allow' ? { behavior: 'allow' } : { behavior: 'deny', message: 'The user said no.' } } }))
} catch {}
