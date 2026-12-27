import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { asking, Asks, setAsking } from './asks.js'
import { uncommitted } from './changes.js'
import { firstWords, inFolder, saveBrief, START, startCommand, wholeTalk, writeBrief } from './brief.js'
import { openTerminal } from './terminal.js'
import { clean, EFFORTS, Models } from './models.js'
import { chooseFolder } from './folder.js'
import { mateText } from './mates.js'
import { oneLine, settle } from './session.js'
import { Talks } from './talks.js'
import { forget, taught, teach } from './teach.js'
import { Teams } from './team.js'
import { canTeam } from './turn.js'
import { READERS, Watcher } from './watch.js'
import { hasWindow, showWindow } from './window.js'

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
const same = (a, b) => { const [x, y] = [a, b].map(v => crypto.createHash('sha256').update(String(v ?? '')).digest()); return crypto.timingSafeEqual(x, y) }
const WORKS = ['think', 'read', 'write', 'run', 'ask']
const fail = (code, text) => Object.assign(new Error(text), { code })

export function serve({ port = 4747, hours, demo = false, key, watcher = new Watcher({ hours }), terminal = openTerminal, show = showWindow, window = hasWindow, choose = chooseFolder, teams = demo ? null : new Teams(), models = new Models(), talks = new Talks({ crew: watcher.crew }), asks = new Asks(), app = {} } = {}) {
  if (teams) teams.left = agent => { const rows = watcher.view?.agents.find(a => a.key === agent)?.spring; return rows?.length ? Math.min(...rows.map(r => r.left)) : null }
  const orders = actions(watcher, terminal, show, teams, talks, window, app, choose, asks)
  let notchSeen = 0
  const server = http.createServer(async (req, res) => {
    const send = (code, body, type = 'application/json', more = {}) => {
      res.writeHead(code, { 'content-type': type.startsWith('font') ? type : `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'same-origin', ...more })
      res.end(type === 'application/json' ? JSON.stringify(body) : body)
    }
    try {
      // Only pages opened from this computer, not a website that points its name here.
      const { port } = server.address(), here = [`localhost:${port}`, `127.0.0.1:${port}`]
      if (!here.includes(req.headers.host)) return send(403, { error: 'This page answers only on this computer' })
      const url = new URL(req.url, 'http://localhost'), cookie = `crew${port}`
      if (url.pathname === '/api/hello') return send(200, { app: 'pixel-crew', notch: Boolean(app.notch) || Date.now() - notchSeen < 15_000 })
      if (key && url.searchParams.has('key') && same(url.searchParams.get('key'), key)) return send(302, '', 'text/plain', { location: url.pathname === '/notch.html' ? `/notch.html?w=${Number(url.searchParams.get('w') ?? 185) || 0}&h=${+url.searchParams.get('h') || 32}` : '/', 'set-cookie': `${cookie}=${key}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000` })
      if (key && !same(req.headers.cookie?.match(new RegExp(`(?:^|; )${cookie}=(\\w+)`))?.[1], key)) return send(403, 'This page needs its key. Run pixel-crew once more, and it will open by itself.', 'text/plain')

      if (/\/notch\.html/.test(req.headers.referer ?? '')) notchSeen = Date.now()
      if (req.method === 'GET' && url.pathname === '/api/state') return send(200, demo ? { demo: true } : (url.searchParams.has('seen') && asks.look(), together(watcher, teams, models, talks, app, asks)))
      if (req.method === 'POST') {
        if (!here.some(h => req.headers.origin === `http://${h}`) || !/^application\/json/.test(req.headers['content-type'] ?? '')) return send(403, { error: 'Not from this page' })
        const order = url.pathname.match(/^\/api\/(\w+)$/)?.[1]
        if ((demo && !['page', 'quit'].includes(order)) || !Object.hasOwn(orders, order ?? '')) return send(404, { error: 'Not found' })
        return send(200, await orders[order](await readBody(req), res))
      }
      if (req.method !== 'GET') return send(405, { error: 'Not allowed' })
      const file = path.join(PUBLIC, path.normalize(url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname))), type = TYPES[path.extname(file)]
      if (!file.startsWith(PUBLIC + path.sep) || !type || !fs.existsSync(file)) return send(404, { error: 'Not found' })
      send(200, fs.readFileSync(file), type)
    } catch (e) { if (!res.headersSent) send(typeof e.code === 'number' ? e.code : 500, { error: e.message }) }
  })
  server.on('close', () => { teams?.close(); talks.close(); asks.close() })
  return new Promise((ok, no) => server.once('error', no).listen(port, '127.0.0.1', () => ok(server)))
}

/** The room together with the teams: who has which role, and which team waits for you. */
function together(watcher, teams, models, talks, app, asks) {
  const view = watcher.look(), waits = asks.waiting(id => watcher.find(id)), of = new Map(view.sessions.map(s => [s.id, teams.of(s.id)]))
  return { ...view, wanted: app.wanted ?? null, app: app.login ? { login: app.login() } : null, look: watcher.crew.data.look, taught: taught(), asking: asking(), asks: waits, invites: invites(watcher), agents: view.agents.map(a => ({ ...a, teams: canTeam(a.key), models: models.of(a.key), efforts: EFFORTS[a.key] ?? [] })), teams: teams.view(), sessions: view.sessions.map(v => {
    const full = watcher.find(v.id), s = { ...v, chat: talks.view(v.id), ...WORKS.includes(v.state) && full && talks.over(full) && { state: 'stopped', detail: '' } }, place = of.get(s.id)
    const w = waits.find(w => w.session === v.id)
    if (w) Object.assign(s, { state: 'ask', detail: `Wants your OK: ${oneLine(w.text, 80)}`, home: false })
    if (!place) return s
    const { team: t, role } = place, before = t.talk.findLast(m => t.roles[m.who] && m.who !== role), r = before && t.roles[before.who]
    return { ...s, title: t.task.replace(/\s+/g, ' ').slice(0, 80), prompt: t.task, team: { id: t.id, role }, from: r?.session ? `${r.agent}:${r.session}` : null,
      ...t.status === 'waiting' && t.asked === role && { state: 'ask', detail: t.reason, home: false } }
  }) }
}

/** Who asks to let another agent in. Old and answered ones are left out. */
function invites(watcher) {
  const old = Date.now() - 3 * 3_600_000, view = watcher.view
  return view.sessions.flatMap(v => (watcher.find(v.id)?.invites ?? []).filter(i => i.at > old && !watcher.crew.data.answered[i.id]).slice(-3).map(i => ({ id: i.id, session: v.id, to: i.to, text: i.text }))).slice(0, 10)
}

function actions(watcher, terminal, show, teams, talks, window, app, choose, asks) {
  const find = id => {
    watcher.look()
    const s = watcher.find(id)
    if (!s) throw fail(404, 'That agent is no longer in the logs')
    return s
  }
  const known = agent => { if (!Object.hasOwn(START, agent ?? '')) throw fail(400, 'I do not know how to start that agent') }
  const launch = async (agent, cwd, text, more, how, here, commands) => {
    if (here) {
      watcher.crew.expect(agent, more.note ?? text, more)
      await talks.begin(agent, cwd, text, clean(how), commands)
      return { said: true }
    }
    const file = saveBrief(text, path.basename(cwd || 'work')), command = startCommand(agent, cwd, file, process.platform, clean(how))
    watcher.crew.expect(agent, firstWords(file) ?? more.note ?? text, more)
    return { command, opened: await terminal(command) }
  }
  const folder = cwd => {
    const dir = path.resolve(String(cwd ?? '').trim().replace(/^~(?=$|[\\/])/, os.homedir()))
    if (!String(cwd ?? '').trim() || !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw fail(400, 'There is no such folder')
    return dir
  }
  return {
    async team({ task, cwd, roles, commands, thrift, session }) {
      if (typeof task !== 'string' || !task.trim()) throw fail(400, 'Write what the team should do')
      const wanted = Object.fromEntries(['planner', 'builder', 'checker'].filter(r => roles?.[r]).map(r => [r, roles[r]]))
      if (!wanted.builder || !Object.values(wanted).every(x => canTeam(x?.agent))) throw fail(400, 'A team needs someone who builds')
      for (const [role, x] of Object.entries(wanted)) wanted[role] = role === 'checker' && x.self ? { agent: wanted.builder.agent, self: true } : { agent: x.agent, ...clean(x) }
      const dir = folder(cwd), s = session && find(session)
      if (teams.busyIn(dir)) throw fail(409, 'Another team works in this folder now')
      const most = thrift ? 10_000 : 40_000, from = s && READERS[s.agent].name, talk = s && wholeTalk(s, from)
      const background = s ? `${await writeBrief(s, from)}\n${talk.length > most ? `[The beginning is cut]\n${talk.slice(-most)}` : talk}` : ''
      return { id: teams.create({ task: task.trim(), cwd: dir, roles: wanted, commands, thrift, background }).id }
    },
    /** The conversation as it stands in the log. */
    async talk({ session }) {
      const s = find(session), all = s.talk.slice(-200)
      return { talk: all.map(m => ({ who: m.who, text: m.text.length > 20_000 ? `${m.text.slice(0, 20_000)}\n…` : m.text })), cut: Boolean(s.cut) || s.talk.length > all.length }
    },
    async write({ session, text, commands, force }) {
      const s = find(session)
      if (typeof text !== 'string' || !text.trim()) throw fail(400, 'Write something first')
      if (!canTeam(s.agent)) throw fail(400, 'This agent cannot be written to from here')
      if (teams.of(session)?.team.status === 'working') throw fail(409, 'It works in a team now. Stop the team first')
      if (talks.on(session) || (WORKS.includes(settle(s).state) && !talks.over(s))) throw fail(409, 'It is at work. Write when it has finished')
      if (!force) {
        // Two places must not go on with one session, or each loses what the other said
        const ours = watcher.crew.data.ours[session], twins = watcher.look().sessions.some(o => o.id !== session && o.agent === s.agent && o.cwd === s.cwd && !watcher.crew.data.ours[o.id])
        const where = await window(s, !ours && !twins)
        if (where === 'yes') return { did: await show(s) ? 'shown' : 'unclear' }
        if (where === 'unclear' && !ours) return { did: 'unclear' }
      }
      await talks.write(s, text, { commands: Boolean(commands) })
      return { did: 'sent' }
    },
    async changes({ session }) { const s = find(session); return { files: s.cwd && s.files.length ? await uncommitted(s.cwd, s.files) : [] } },
    async look({ key, value }) {
      if (typeof key !== 'string' || typeof value !== 'string' || !/^(place|daily|sky|pet|language|teach|answers|wear[:@][\w:.-]{1,100})$/.test(key) || value.length > 30) throw fail(400, 'Not a look')
      watcher.crew.look(key, value); return {}
    },
    /** The notch asks for the whole page, or to end the program. */
    async page({ session }) { app.page?.(typeof session === 'string' && (session === 'new' || watcher.find(session)) ? session : ''); return {} },
    async login({ yes }) { if (!app.login) throw fail(400, 'Only the app for a Mac can do this'); app.login(Boolean(yes)); return {} },
    async quit({ force }) {
      if (!force && (talks.running.size || teams?.running.size)) throw fail(409, 'Agents are at work')
      setTimeout(() => app.quit?.(), 100); return {}
    },
    /** What an agent may read about another one. */
    async mate({ session }) { const s = find(session); return { text: await mateText(s) } },
    async hush({ session }) { talks.stop(session); return {} },
    async refuse({ invite }) { if (typeof invite === 'string') watcher.crew.answered(invite); return {} },
    /** An agent wants an OK, and the answer goes back when you have given it. Null: it asks in its own window. */
    async ask(what, res) {
      const a = asks.add(what)
      res.on('close', a.drop)
      return { answer: await a.answer }
    },
    async answer({ id, answer }) {
      if (!asks.answer(String(id), ['allow', 'deny'].includes(answer) ? answer : null)) throw fail(409, 'It no longer waits for this')
      return {}
    },
    async asking({ yes }) { return { files: setAsking(Boolean(yes)) } },
    async teach({ yes }) { yes ? teach() : forget(); return {} },
    async teamgo({ id, text, to, swap }) {
      if (swap && !canTeam(swap.agent)) throw fail(400, 'I do not know how to start that agent')
      teams.go(id, { text: typeof text === 'string' ? text : '', to: typeof to === 'string' ? to : null, swap: swap && { role: swap.role, agent: swap.agent, ...clean(swap) } }); return {}
    },
    async teamstop({ id }) { teams.stop(id); return {} },
    async teamremove({ id }) { teams.remove(id); return {} },
    async brief({ session, job }) { const s = find(session); return { text: await writeBrief(s, READERS[s.agent].name, job) } },
    async pass({ session, to, text, name, whole, model, effort, here, commands, invite }) {
      const s = find(session)
      known(to)
      if (typeof text !== 'string' || !text.trim()) throw fail(400, 'The note is empty')
      const note = text
      if (whole) text = `${text.trimEnd()}\n\n## The whole conversation\n\nIt is in the file ${saveBrief(wholeTalk(s, READERS[s.agent].name), path.basename(s.cwd || 'work'), '-talk')}\nIt is long, so open it only when this note is not enough, and then look for the part you need.\n`
      const done = await launch(to, s.cwd, text, { name, from: session, note }, { model, effort }, here, commands)
      if (typeof invite === 'string') watcher.crew.answered(invite)
      return done
    },
    /** The window of the system for choosing a folder. The path is null when you closed it. */
    async folder({ from, words }) { return { path: await choose(typeof from === 'string' ? from : '', String(words ?? 'Pixel Crew').slice(0, 80)) } },
    async start({ agent, cwd, text, name, model, effort, here, commands }) {
      known(agent)
      if (typeof text !== 'string' || !text.trim()) throw fail(400, 'Write what the agent should do')
      if (/^\s*-/.test(text)) text = `Task: ${text}` // a leading dash would look like an option
      const dir = folder(cwd)
      return launch(agent, dir, text, { name }, { model, effort }, here, commands)
    },
    /** To the window where it runs. If there is none and it is not busy, a new one opens. */
    async go({ session }) {
      const s = find(session)
      if (teams.of(session)?.team.status === 'working') throw fail(409, 'It works in a team now. Stop the team first')
      if (talks.on(session)) throw fail(409, 'It is at work. Write when it has finished')
      if (await show(s)) return { did: 'shown' }
      if (WORKS.includes(settle(s).state) && !talks.over(s)) return { did: 'none' }
      const resume = READERS[s.agent].resume(s.id)
      if (!resume) throw fail(400, 'This agent cannot be opened from here')
      const command = inFolder(s.cwd, resume)
      watcher.crew.windowed(session)
      return { command, did: await terminal(command) ? 'opened' : 'copy' }
    },
    async name({ session, name }) { find(session); watcher.crew.name(session, name); watcher.view = null; return {} },
    async home({ sessions, back }) {
      if (!Array.isArray(sessions)) throw fail(400, 'Who goes home?')
      for (const id of sessions) { const s = watcher.find(id); if (s) watcher.crew.sendHome(id, back ? 0 : s.updated) }
      watcher.view = null
      return {}
    },
  }
}

async function readBody(req) {
  let text = ''
  for await (const chunk of req) { text += chunk; if (text.length > 1e6) throw fail(413, 'Too long') }
  try { const d = JSON.parse(text); if (d && typeof d === 'object') return d } catch {}
  throw fail(400, 'Not JSON')
}
