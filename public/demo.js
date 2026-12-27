// Made-up agents. They work in a loop, so there is always something to see.
const demo = (() => {
  const MIN = 60_000, START = Date.now(), back = START + 72 * MIN, now = () => (Date.now() - START) / 1000
  const S = (id, name, project, title, reply, more) => ({ id, agent: id.split(':')[0], name, project, title, cwd: `/home/you/${project}`, prompt: title, reply, files: [], state: 'done', detail: '', resets: null, helpers: 0, home: false, from: null, updated: START, turn: START - (id.length * 7 % 12) * MIN, resume: 'yes', ...more })
  const LOOP = {
    code: [['write', 'Editing order.js', 9], ['read', 'Reading calendar.js', 5], ['run', 'Running npm test', 13], ['write', 'Editing order.test.js', 8]],
    push: [['think', '', 3], ['write', 'Editing search.py', 6], ['ask', 'Wants your OK: git push', 13], ['done', '', 7]],
    read: [['read', 'Reading fr.json', 9], ['think', '', 4], ['read', 'Reading de.json', 8], ['write', 'Editing de.json', 5]],
    boss: [['run', 'Waiting for a helper', 22], ['think', '', 4], ['write', 'Editing plan.md', 6]],
    bot: [['run', 'Copying photos, 214 of 900', 60]],
  }
  const crew = [
    [S('codex:1', null, 'photo-diary', 'Search photos by the people in them', 'Search works by name. I would like to push it.', { files: ['app/search.py'] }), LOOP.push],
    [S('claude:2', 'Boss', 'bakery-shop', 'Find why the page is slow', 'Three helpers are looking at the pictures, the database and the styles.', { helpers: 3 }), LOOP.boss],
    [S('gemini:1', null, 'photo-diary', 'Write the help page', 'The first half is written.', { state: 'limit', detail: 'Out of limit', resets: back, files: ['docs/help.md'] })],
    [S('antigravity:1', null, 'weather-map', 'Read the translations and find mistakes', 'Polish is done, three corrections.'), LOOP.read],
    [S('claude:3', null, 'weather-map', 'Make the map faster on phones', 'Done. It draws **only the stations you can see**.\n\n- the map opens in 0.4 seconds instead of 3\n- `map.js` is half as long\n\n```\nnpm test\n12 passed\n```', { updated: START - 4 * MIN })],
    [S('own:1', 'Night bot', 'home-server', 'Night bot', 'Copying photos, 214 of 900', { resume: '' }), LOOP.bot],
  ]
  const old = ['Check the payment page', 'Rename the old buttons', 'Describe the photos', 'Sort the invoices', 'Add a dark theme'].map((title, i) => S(`${['codex', 'claude', 'antigravity'][i % 3]}:old${i}`, null, 'weather-map', title, 'Done.', { updated: START - (i + 5) * 9 * MIN, home: true }))
  const MODELS = { claude: ['Opus', 'Sonnet', 'Haiku'], codex: ['GPT-6.3-Astra', 'GPT-6.2-Sol'], gemini: ['gemini-3.5-flash'], antigravity: ['gemini-3.8-flash'] }
  for (const k in MODELS) MODELS[k] = MODELS[k].map(name => ({ id: name.toLowerCase(), name, efforts: k === 'gemini' ? [] : ['low', 'medium', 'high'] }))
  let count = 0, skip = 0 // seconds of waiting that your answer has saved
  const TALK = [
    ['builder', 'The page takes a birthday and shows the days that are left. I have not looked at leap years.', ['src/birthday.js', 'src/page.html'], 14],
    ['checker', 'Someone born on 29 February gets "NaN days" in a normal year: birthday.js, line 12.\n\nVERDICT: FIX', [], 11],
    ['builder', 'Right. In a normal year it now counts to 1 March. I added a test for it, and it passes.', ['src/birthday.js', 'test/birthday.test.js'], 12],
    ['checker', 'The leap year works, the test covers it, and nothing else has changed.\n\nVERDICT: OK', [], 9],
  ]
  const teams = [], chats = new Map()
  let asked = true
  const assemble = d => { const id = `t${++count}`; teams.unshift({ id, task: d.task, cwd: d.cwd, roles: d.roles, begun: now(), extra: [], halt: null }); return id }
  /** Where a team is at this moment. */
  function follow(t) {
    let left = (t.halt ?? now()) - t.begun, i = 0
    const SAID = t.roles.checker ? TALK : TALK.slice(0, 1)
    while (i < SAID.length && left >= SAID[i][3]) left -= SAID[i++][3]
    const roles = Object.fromEntries(['builder', 'checker'].filter(r => t.roles[r]).map((r, n) => [r, { ...t.roles[r], session: t.roles[r].self ? `${t.id}builder` : i >= n ? `${t.id}${r}` : null }])), at = START + t.begun * 1000
    const talk = [...SAID.slice(0, i).map(([who, text, files], n) => ({ who, agent: t.roles[who].agent, text, files, at: at + SAID.slice(0, n + 1).reduce((s, x) => s + x[3], 0) * 1000 })), ...t.extra].sort((a, b) => a.at - b.at)
    const over = i === SAID.length, state = over ? 'agreed' : t.halt ? 'stopped' : 'working', next = SAID[i]?.[0] ?? 'builder'
    return { view: { id: t.id, task: t.task, cwd: t.cwd, roles, talk, status: state, reason: null, next }, people: Object.entries(roles).filter(([role, r]) => r.session && (!roles.checker?.self || role === (next === 'checker' ? 'checker' : 'builder'))).map(([role, r]) => {
      const busy = state === 'working' && next === role, steps = role === 'builder' ? [['write', 'Editing birthday.js'], ['run', 'Running npm test'], ['write', 'Editing birthday.test.js']] : [['read', 'Reading birthday.js'], ['think', '']]
      const [now_, detail] = busy ? steps[Math.min(steps.length - 1, left / 5 | 0)] : ['done', '']
      return S(`${r.agent}:${r.session}`, null, t.cwd.split('/').pop(), t.task, talk.findLast(m => m.who === role)?.text ?? '', { cwd: t.cwd, state: now_, detail, updated: Date.now(), turn: at, team: { id: t.id, role }, from: role === 'checker' && !r.self ? `${roles.builder.agent}:${roles.builder.session}` : null })
    }) }
  }
  const pushAt = () => (now() + skip) % 29, pushing = () => pushAt() >= 9 && pushAt() < 22
  const add = (agent, more) => crew.push([S(`${agent}:new${++count}`, more.name || null, more.project, more.title, '', { ...more, born: now(), updated: Date.now(), turn: Date.now() }), LOOP.code])
  assemble({ task: 'Show how many days are left until a birthday', cwd: '/home/you/party-page', roles: { builder: { agent: 'claude' }, checker: { agent: 'codex' } } })
  return {
    state() {
      const all = teams.map(follow)
      const row = (label, left, resets = null) => [{ label, left, resets }]
      return {
        agents: [['claude', 'Claude Code', null], ['codex', 'Codex', [...row('5 hours', 38, back), ...row('week', 71, START + 90 * 60 * MIN)]], ['gemini', 'Gemini CLI', row('limit', 0, back)], ['antigravity', 'Antigravity', [...row('5 hours', 84, back), ...row('week', 52, START + 70 * 60 * MIN)]], ['own', 'Own', null]].map(([key, name, spring]) => ({ key, name, spring, starts: key !== 'own', teams: key !== 'own', models: MODELS[key] ?? [], efforts: key === 'gemini' || key === 'own' ? [] : ['low', 'medium', 'high'] })),
        teams: all.map(t => t.view), invites: asked && now() > 40 ? [{ id: 'i1', session: 'claude:2', to: 'codex', text: 'Look at the slow pictures on the start page' }] : [],
        asks: pushing() ? [{ id: `push${skip}`, session: 'codex:1', tool: 'Bash', text: 'git push origin main', why: 'Send the search to GitHub', cwd: '/home/you/photo-diary', until: null }] : [],
        sessions: [...all.flatMap(t => t.people), ...crew.filter(([s]) => !(s.born > now() - 1.5)).map(([s, steps], n) => {
          if (!steps || s.home) return s
          if (s.born > now() - 14) return { ...s, state: 'read', detail: 'Reading the note', updated: Date.now() }
          let at = (now() + n * 3 * (n > 1) + (s.id === 'codex:1' ? skip : 0)) % steps.reduce((sum, x) => sum + x[2], 0)
          const [state, detail] = steps.find(x => (at -= x[2]) < 0) ?? steps[0]
          return { ...s, state, detail, helpers: state === 'run' ? s.helpers : 0, updated: Date.now() }
        }), ...old].map(s => { const c = chats.get(s.id), wait = c?.some(m => m.at > now()); return { ...s, used: 41_000, context: 30_000, said: (c ?? []).filter(m => m.at <= now()).length, ...wait && { state: 'think', detail: '', chat: { on: true } } } }),
      }
    },
    async send(what, d) {
      if (what === 'talk') { const s = demo.state().sessions.find(s => s.id === d.session); return { cut: false, talk: [{ who: 'user', text: s.prompt }, ...s.files.map(f => ({ who: 'did', text: `Editing ${f}` })), ...s.reply && !(chats.get(s.id)?.length) ? [{ who: 'agent', text: s.reply }] : [], ...(chats.get(s.id) ?? []).filter(m => m.at <= now())] } }
      if (what === 'changes') return { files: demo.state().sessions.find(s => s.id === d.session).files.map(name => ({ name, text: '@@ -10,4 +10,5 @@\n def search(words):\n-    return by_name(words)\n+    found = by_name(words)\n+    return found or by_face(words)' })) }
      if (what === 'write') { const c = chats.get(d.session) ?? []; chats.set(d.session, c); const o = demo.state().sessions.find(s => s.id === d.session); if (!c.length && o.reply) c.push({ who: 'agent', text: o.reply, at: 0 }); c.push({ who: 'user', text: d.text, at: now() }, { who: 'agent', text: 'This is a demo, so I cannot really answer. With your own agents this message goes into this same conversation.', at: now() + 5 }); return { did: 'sent' } }
      if (what === 'answer') { if (pushing()) skip += 22.1 - pushAt(); return {} }
      if (what === 'refuse' || (what === 'pass' && d.invite)) asked = false
      const s = crew.find(([s]) => s.id === d.session)?.[0] ?? old.find(s => s.id === d.session)
      if (what === 'brief') return { text: `${d.job === 'review' ? 'Review this work. Do not change any files.' : 'Pick this work up where it stopped and finish it.'}\n\n${s.name ?? 'Another agent'} worked on it before you in ${s.cwd}.\n\n## What the user asked for\n\n> ${s.prompt}\n\n## The last thing it said\n\n> ${s.reply}\n${s.files.length ? `\n## Files it changed\n\n- ${s.files.join('\n- ')}\n` : ''}` }
      if (what === 'team') { if (!d.task.trim()) throw new Error('Write what the agent should do'); return { id: assemble(d) } }
      const t = teams.find(t => t.id === d.id)
      if (what === 'teamstop') t.halt = now()
      if (what === 'teamremove') teams.splice(teams.indexOf(t), 1)
      if (what === 'teamgo') { if (d.text) t.extra.push({ who: 'you', to: d.to, text: d.text, at: Date.now() }); if (t.halt) { t.begun += now() - t.halt; t.halt = null } }
      if (what === 'name' && s) s.name = d.name.trim() || null
      if (what === 'home') { for (const x of [...crew.map(c => c[0]), ...old]) if (d.sessions.includes(x.id)) x.home = !d.back; return {} }
      if (what === 'go') return { did: 'demo' }
      if (what === 'pass') add(d.to, { name: d.name, project: s.project, title: s.title, files: s.files, from: s.id })
      if (what === 'start') { if (!d.text.trim()) throw new Error('Write what the agent should do'); add(d.agent, { name: d.name, project: d.cwd.split('/').pop() || 'new-project', title: d.text }) }
      return d.here ? { said: true } : { opened: true }
    },
  }
})()
