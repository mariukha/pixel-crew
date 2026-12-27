// The room and the people in it. Everything is drawn with rectangles, there are no pictures. The places are in scenes.js.
// It is 480 by 270 for a few agents and grows when more of them come.
const canvas = document.getElementById('c'), stage = document.getElementById('stage'), screen_ = canvas.getContext('2d')
let g = screen_ // everything draws here, also into other canvases
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const R = (x, y, w, h, k) => { g.fillStyle = k; g.fillRect(Math.round(x), Math.round(y), w, h) }
const glow = (x, y, r, k, a) => {
  const q = g.createRadialGradient(x, y, 0, x, y, r)
  if (k.length === 4) k = '#' + [...k.slice(1)].map(c => c + c).join('') // #fff
  q.addColorStop(0, k); q.addColorStop(1, k + '00')
  g.globalAlpha = a; g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalAlpha = 1
}
const shade = (x, y, w) => { g.globalAlpha = .25; R(x, y, w, 3, '#000'); g.globalAlpha = 1 }

// ---- people. The shirt and the hat tell the tool, the face is one's own.
const KINDS = {
  claude: { shirt: '#c9633f', hat: 'phones', trim: '#f3ead6' },
  codex: { shirt: '#6a4bb0', hat: 'cap', trim: '#8f6fd6' },
  gemini: { shirt: '#2f6fc0', hat: 'beanie', trim: '#7db0ea' },
  antigravity: { shirt: '#3d8a57', hat: 'bun', trim: '#f4c22c' },
  own: { shirt: '#6b7480', hat: 'none', trim: '#d9a13a' },
}
const kind = key => KINDS[key] ?? KINDS.own
const SKIN = ['#f0c49a', '#d99e72', '#8a5a3c', '#c98d62', '#6f4630', '#e8b48c'], HAIR = ['#3c2a22', '#d98a2b', '#2a1c2e', '#8c3b2a', '#1f2a33', '#c9b08a', '#6b6f7a']
const hash = text => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h ^ h >>> 13 }
const face = (agent, id) => { const h = hash(id) >>> 0; return { ...kind(agent), skin: SKIN[h % 6], hair: HAIR[(h >>> 5) % 7] } }

let place = SCENES[0], petKind = 'cat', event = null, nextEvent = 60, dance = 0, cheers = 0, shaken = 0, wipe = 0, wearOf = () => null
let t = 0, people = new Map(), notes = [], party = [], sheet = null, machine = false, chosenId = null, WIDE = 480, HIGH = 270, dx = 0
const cat = { x: 210, y: 264, to: 210, wait: 4, glad: 0 }

function hat(x, u, k) {
  const wear = WEARS[k.wear]
  if (wear?.hat) return wear.hat(x, u, k)
  if (k.hat === 'cap') { R(x - 6, u - 36, 12, 4, k.shirt); R(x - 7, u - 33, 17, 2, k.trim) }
  else if (k.hat === 'beanie') { R(x - 6, u - 37, 12, 5, k.shirt); R(x - 7, u - 33, 14, 2, k.trim); R(x - 1, u - 39, 3, 3, k.trim) }
  else if (k.hat === 'phones') { R(x - 6, u - 35, 12, 2, k.trim); R(x - 8, u - 33, 2, 3, k.trim); R(x + 6, u - 33, 2, 3, k.trim); R(x - 9, u - 30, 3, 6, '#3b3a48'); R(x + 6, u - 30, 3, 6, '#3b3a48') }
  else if (k.hat === 'bun') { R(x - 3, u - 38, 6, 5, k.hair); R(x - 3, u - 34, 6, 1, k.trim) }
  else R(x - 5, u - 34, 10, 2, k.hair)
}
const SEATED = ['type', 'read', 'think', 'nap']
function zzz(x, y, f) {
  for (let i = 0; i < 3; i++) {
    const q = (f * .5 + i / 3) % 1, s = 2 + i % 2, zx = x + q * 12 + i * 2 | 0, zy = y - q * 24 | 0
    g.globalAlpha = 1 - q; R(zx, zy, s + 2, 1, '#fff'); R(zx + s - 1, zy + 1, 1, 1, '#fff'); R(zx + 1, zy + 2, 1, 1, '#fff'); R(zx, zy + 3, s + 2, 1, '#fff')
  }
  g.globalAlpha = 1
}
function person(x, y, k, pose, f, left) {
  const step = pose === 'walk' ? Math.sin(f * 11) : 0, b = pose === 'walk' ? Math.abs(step) * 1.4 : Math.sin(f * 2.2) > .6 ? 1 : 0
  x = Math.round(x); y = Math.round(y)
  const seated = SEATED.includes(pose)
  if (!seated) { shade(x - 8, y - 1, 16); R(x - 5, y - 8, 4, 8 - Math.max(0, step * 3 | 0), '#2e2a3a'); R(x + 1, y - 8, 4, 8 - Math.max(0, -step * 3 | 0), '#2e2a3a') }
  const u = y - (pose === 'ask' ? Math.abs(Math.sin(f * 6)) * 2 | 0 : b), e = left ? -1 : pose === 'walk' ? 1 : 0
  R(x - 6, u - 19, 12, 12, k.shirt); R(x - 6, u - 12, 12, 1, k.trim)
  const wear = WEARS[k.wear]
  wear?.body?.(x, u, k)
  R(x - 6, u - 31, 12, 12, k.skin)
  if (!wear?.bald) { R(x - 6, u - 33, 12, 4, k.hair); R(x - 7, u - 31, 2, 6, k.hair); R(x + 5, u - 31, 2, 6, k.hair) }
  const up = pose === 'think' ? -1 : 0
  if (f % 4 < .14 || pose === 'nap') { R(x - 3 + e, u - 25, 2, 1, '#241c26'); R(x + 2 + e, u - 25, 2, 1, '#241c26') } else { R(x - 3 + e, u - 26 + up, 2, 2, '#241c26'); R(x + 2 + e, u - 26 + up, 2, 2, '#241c26') }
  if (pose === 'ask') R(x - 1, u - 23, 3, 3, '#8c3b34'); else R(x - 1 + e, u - 22, 3, 1, '#8c3b34')
  wear?.face?.(x, u, k)
  hat(x, u, k)
  const hand = (a, c) => R(x + a, u + c, 3, 3, k.skin), arm = (a, c, h) => R(x + a, u + c, 3, h, k.shirt)
  if (pose === 'type') { const q = Math.floor(f * 9) % 2; arm(-9, -17, 8); arm(6, -17, 8); hand(-8, -10 - q); hand(5, -11 + q) }
  else if (pose === 'read') { arm(-9, -17, 6); arm(6, -17, 6) }
  else if (pose === 'think') { arm(-9, -17, 8); arm(6, -17, 6); hand(4, -20); for (let i = 0; i < 3; i++) if (f * 1.6 % 4 > i + .5) R(x + 11 + i * 4, u - 33 - i * 2, 2, 2, '#fff8e6') }
  else if (pose === 'cup') { const q = cheers > 0 ? 9 + Math.sin(f * 14) * 2 | 0 : f % 7 < 1.3 ? 6 : 0; arm(-9, -18, 9); hand(-9, -9); arm(6, -17 - q / 2, 7); hand(6, -12 - q); R(x + 5, u - 16 - q, 5, 5, '#f6f2e6'); R(x + 10, u - 15 - q, 1, 3, '#f6f2e6') }
  else if (pose === 'watch') { arm(-9, -17, 7); arm(6, -17, 7); R(x - 6, u - 15, 12, 9, '#c59a5b'); R(x - 5, u - 14, 10, 7, '#fbf7ea'); for (let i = 0; i < 3; i++) R(x - 4, u - 13 + i * 2, 5 + i, 1, '#8d8798') }
  else if (pose === 'ask') { const q = Math.sin(f * 9) * 2 | 0; arm(-9, -18, 9); hand(-9, -9); R(x + 7, u - 30, 3, 13, k.shirt); R(x + 7 + q, u - 34, 3, 4, k.skin); R(x + 8 + q, u - 48, 1, 15, '#5b3a28'); R(x + 9 + q, u - 48, 10, 7, '#c8281e') }
  else { arm(-9, -18, 9 + step); arm(6, -18, 9 - step); hand(-9, -9 + step); hand(6, -9 - step) }
}
function asleep(x, y, k, f) {
  const b = Math.sin(f * 1.5) > 0 ? 1 : 0
  R(x - 19, y - 8 - b, 28, 8 + b, k.shirt); R(x - 19, y - 8 - b, 20, 8 + b, ['school', 'submarine', 'farm', 'desert'].includes(place.id) ? '#4f7fae' : '#d9a13a'); R(x - 19, y - 5 - b, 20, 1, '#00000033')
  R(x + 7, y - 11, 11, 10, k.skin); R(x + 15, y - 12, 4, 11, k.hair); R(x + 9, y - 7, 2, 1, '#241c26'); R(x + 9, y - 4, 2, 1, '#241c26')
  zzz(x + 20, y - 14, f)
}
/** A helper: a small robot that hurries around its boss. */
function helper(x, y, f, k) {
  const b = Math.abs(Math.sin(f * 7)) * 2 | 0
  x = Math.round(x); shade(x - 4, y - 1, 8)
  R(x - 3, y - 2, 2, 2, '#565c68'); R(x + 1, y - 2, 2, 2, '#565c68'); R(x - 4, y - 8 - b, 8, 6, k.shirt); R(x - 4, y - 14 - b, 8, 6, '#c8d0d8'); R(x - 2, y - 12 - b, 1, 2, '#20262e'); R(x + 1, y - 12 - b, 1, 2, '#20262e'); R(x, y - 16 - b, 1, 2, k.trim)
}
function robot(x, y, f, on) {
  if (dance > 0) { x += Math.sin(f * 9) * 6; y -= Math.abs(Math.sin(f * 9)) * 6; on = true }
  const b = on ? Math.abs(Math.sin(f * 6)) | 0 : 0, m = '#8b929c', eye = on ? '#7dfb8d' : '#3b4a42'
  x = Math.round(x); shade(x - 9, y - 1, 18)
  R(x - 6, y - 5, 4, 5, '#565c68'); R(x + 2, y - 5, 4, 5, '#565c68'); R(x - 8, y - 19 - b, 16, 14, '#aeb6c0'); R(x - 5, y - 16 - b, 10, 8, '#e9e2d0'); R(x - 7, y - 31 - b, 14, 11, '#c8d0d8'); R(x - 5, y - 28 - b, 10, 5, '#20262e')
  R(x - 3, y - 27 - b, 2, 3, eye); R(x + 2, y - 27 - b, 2, 3, eye); R(x, y - 35 - b, 1, 4, m); R(x - 1, y - 37 - b, 3, 3, on && f % 1 < .5 ? '#ff5a45' : '#7a4a44')
  if (on) { const a = Math.sin(f * 10) * 3 | 0; R(x - 12, y - 17 + a, 4, 3, m); R(x + 8, y - 17 - a, 4, 3, m); R(x + 12, y - 22 - a, 2, 8, '#eef2f5') } else { R(x - 11, y - 17, 3, 9, m); R(x + 8, y - 17, 3, 9, m) }
}
function drawPet() {
  const jump = cat.glad > 0 ? Math.abs(Math.sin(cat.glad * 9)) * 9 : 0, walks = Math.abs(cat.to - cat.x) > 1
  if (petKind === 'cat') { g.save(); g.translate(0, -jump | 0); drawCat(); g.restore(); return }
  const pet = PETS[petKind], h = pet.rows.length * 2, w = pet.rows[0].length * 2, s = Math.sin(t * 11), lift = pet.fly ? 14 + Math.sin(t * 2.4) * 4 : pet.hop && walks ? Math.abs(s) * 6 : walks ? Math.abs(s) * 1.6 : 0
  if (pet.fly || pet.hop) shade(Math.round(cat.x) - 8, cat.y - 1, 16)
  sprite(petKind === 'bat' && s > 0 ? ['p...........', 'pp..p..p..pp', '.pppppppppp.', '...pkppkp...', '....pppp....', '.....pp.....'] : pet.rows, pet.pal, Math.round(cat.x - w / 2), Math.round(cat.y - h - lift - jump), cat.left, 2)
}
function drawCat() {
  const { y } = cat, x = Math.round(cat.x), o = '#d9822f', left = cat.to < cat.x, p = (a, w) => left ? x - a - w : x + a
  if (Math.abs(cat.to - cat.x) <= 1) { R(x - 6, y - 9, 11, 9, o); R(x - 4, y - 15, 9, 7, o); R(x - 4, y - 17, 2, 2, o); R(x + 3, y - 17, 2, 2, o); R(x - 2, y - 12, 1, 1, '#241c26'); R(x + 2, y - 12, 1, 1, '#241c26'); R(x - 9 - (Math.sin(t * 2) > 0), y - 3, 5, 2, '#b5651d'); return }
  const s = Math.sin(t * 12) > 0 ? 1 : 0
  R(p(-8, 14), y - 8, 14, 5, o); R(p(5, 7), y - 12, 7, 6, o); R(p(6, 2), y - 14, 2, 2, o); R(p(10, 2), y - 14, 2, 2, o); R(p(9, 1), y - 10, 1, 1, '#241c26'); R(p(-7 + s, 2), y - 3, 2, 3, '#b5651d'); R(p(3 - s, 2), y - 3, 2, 3, '#b5651d'); R(p(-11, 3), y - 12, 2, 5, '#b5651d')
}

// ---- the room itself
const SOFA = ['#7c2f3b', '#6b2632', '#96404c', '#5a1f2a'], DESK = ['#a8744a', '#5b3a28', '#7a5338']
/** What does not move is drawn once and kept as a picture. */
let kept = null, keptFor = ''
function still() {
  R(0, 0, WIDE, HIGH, '#17121b'); place.back()
  const [top, front, panel, line] = place.wood ?? WOOD
  right(() => { R(334, 88, 136, 6, top); R(334, 94, 136, 34, front); for (let i = 0; i < 4; i++) { R(338 + i * 33, 98, 29, 26, panel); R(349 + i * 33, 101, 8, 2, line) } for (const x of [370, 378]) R(x, 82, 6, 6, '#f6f2e6'); R(424, 48, 40, 40, '#59626a'); R(427, 51, 34, 22, '#1d2730'); R(438, 78, 22, 4, '#3f474e') })
  if (place.rug !== null) for (const [x, y] of rugs()) { const [a, b] = place.rug ?? ['#93392d', '#b34f3a']; R(x, y, 214, 46, a); R(x + 4, y + 4, 206, 38, b); R(x + 8, y + 8, 198, 30, a) }
}
function backdrop() {
  if (!document.createElement) return still()
  const now = `${place.id} ${WIDE} ${light()}`
  if (now !== keptFor) { keptFor = now; kept ??= document.createElement('canvas'); kept.width = WIDE; kept.height = HIGH; g = kept.getContext('2d'); try { still() } finally { g = screen_ } }
  g.drawImage(kept, 0, 0)
}
const eventAt = () => event && event.id === place.id ? Math.min(1, (G - event.at) / place.len) : null
function walls() {
  backdrop()
  const q = eventAt()
  place.live?.(q ?? undefined)
  if (q !== null) place.event?.(q)
  right(() => {
    BREWS[place.brew ?? 'coffee'](346, 66)
    for (let i = 0; i < 2; i++) { const q = (t * .35 + i / 2) % 1; g.globalAlpha = (1 - q) * .35; R(355 + Math.sin(t * 2 + i * 3) * 2, 64 - q * 18, 3, 3, '#fff') } g.globalAlpha = 1
    R(429, 77, 6, 6, machine && t % .6 < .3 ? '#ff5a45' : '#7a4a44')
    if (machine) { for (let i = 0; i < 5; i++) { const ok = (t * 2.4 | 0) % 7 > i; R(430, 54 + i * 4, 3, 2, ok ? '#7dfb8d' : '#4a5a66'); R(435, 54 + i * 4, 12 + i * 5 % 9, 2, ok ? '#5fa56c' : '#34424d') } R(438, 78, t * 14 % 22 | 0, 4, '#f4c22c'); glow(444, 62, 32, '#7dfb8d', .22) }
    else R(430, 54, 3, 2, t % 1.2 < .6 ? '#5f7482' : '#1d2730')
  })
}
const rugs = () => HIGH < 300 ? [[143, 205]] : [[143, 205], [WIDE - 270, HIGH - 72]]
function board() {
  const [, edge] = place.wood ?? WOOD
  if (place.out) for (const x of [136, 246 + dx]) { R(x, 78, 5, 42, edge); R(x, 78, 1, 42, '#ffffff33') }
  R(126, 18, 134 + dx, 62, place.id === 'office' ? '#5b3a28' : edge); R(129, 21, 128 + dx, 56, '#c99a62')
  notes.forEach((n, i) => {
    const x = noteX(i), y = noteY(i), busy = !['done', 'limit', 'stopped', 'error', 'ask'].includes(n.state), j = n.state === 'ask' ? Math.sin(t * 8) * 1.5 | 0 : 0
    R(x + 1, y + j + 1, 12, 13, '#a67c4b'); R(x, y + j, 12, 13, n.state === 'done' ? '#8fcb6b' : n.state === 'ask' ? '#ff7a5c' : busy ? '#f6e7a6' : '#c0b0a8'); R(x + 5, y + j - 1, 2, 2, kind(n.agent).shirt)
    if (n.id === chosenId) { R(x - 1, y - 1, 14, 1, '#fff'); R(x - 1, y + 13, 14, 1, '#fff'); R(x - 1, y - 1, 1, 14, '#fff'); R(x + 12, y - 1, 1, 14, '#fff') }
    if (n.state === 'done') { R(x + 3, y + 7, 2, 2, '#2c6b2f'); R(x + 5, y + 8, 2, 2, '#2c6b2f'); R(x + 7, y + 5, 2, 3, '#2c6b2f') } else for (let l = 0; l < 3; l++) R(x + 2, y + j + 4 + l * 3, busy ? 8 * Math.min(1, Math.max(0, t * .6 % 4 - l)) : 8 - l * 2, 1, '#9a8b62')
  })
}
const across = () => (120 + dx) / 15.4 | 0, noteX = i => 133 + i % across() * 15.4 | 0, noteY = i => 25 + (i / across() | 0) * 17

function desk(p) {
  const { x, y } = p.desk, on = p.at && ['type', 'read', 'think'].includes(p.pose)
  const [top, leg, front] = place.desk ?? DESK
  R(x - 26, y - 13, 4, 13, leg); R(x + 22, y - 13, 4, 13, leg); R(x - 22, y - 13, 44, 8, front); R(x - 28, y - 18, 56, 5, top); R(x - 28, y - 18, 56, 1, '#ffffff22'); R(x - 26, y - 13, 52, 2, '#00000040')
  if (p.pose === 'read' && p.at) {
    const q = Math.floor(t * 1.2) % 4, gx = x - 7 + (t * 7 % 14 | 0)
    R(x - 10, y - 27, 10, 8, '#fbf7ea'); R(x + 1, y - 27, 10, 8, '#fbf7ea'); for (let i = 0; i < 3; i++) { R(x - 8, y - 25 + i * 2, 6, 1, '#8d8798'); R(x + 3, y - 25 + i * 2, 6, 1, '#8d8798') }
    if (!q) R(x - 1, y - 30, 4, 8, '#fff')
    R(gx - 1, y - 27, 7, 7, '#3b3a48'); R(gx, y - 26, 5, 5, '#cfe6f5'); R(gx + 6, y - 20, 3, 2, '#5b3a28')
  } else { R(x - 11, y - 30, 22, 13, '#3b3a48'); R(x - 9, y - 28, 18, 9, on ? '#6d86b8' : '#4d4c5e'); R(x - 2, y - 17, 4, 2, '#3b3a48'); if (on) glow(x, y - 30, 22, '#9ab8ff', .16) }
  R(x - 25, y - 24, 5, 6, p.look.trim); R(x - 24, y - 23, 3, 1, '#4a3222')
  if (p.session && !(sheet?.held && sheet.id === p.id)) { R(x + 14, y - 21, 11, 3, '#fbf7ea'); R(x + 13, y - 19, 11, 2, '#e3d9bd') }
}
function sofa(top) {
  const [a, b, c, d] = place.sofa ?? SOFA
  g.save(); g.translate(0, top)
  if (place.bed === 'hammock') { R(10, 186, 5, 46, d); R(93, 186, 5, 46, d); for (let i = 0; i < 78; i += 2) { const v = Math.sin(i / 78 * Math.PI) * 26; R(15 + i, 196 + v, 2, 7, i / 2 % 6 < 3 ? a : b); if (i % 12 === 0) R(15 + i, 203 + v, 1, 4, c) } }
  else { R(14, 196, 82, 16, a); R(10, 204, 8, 26, b); R(92, 204, 8, 26, b); R(18, 212, 74, 14, c); R(54, 212, 1, 12, a); R(16, 226, 78, 4, d) }
  g.restore()
}
const plant = x => PLANTS[place.plant ?? 'pot'](x + 315, 130, shaken > 0 ? Math.round(Math.sin(shaken * 30) * 2) : 0)

// ---- things that answer when you click them
function puff(x, y, ks, n = 12, heart) { for (let i = 0; i < n; i++) party.push({ x, y, v: -20 - Math.random() * 30, w: Math.random() * 50 - 25, k: ks[i % ks.length], g: heart ? 12 : 90, heart, end: t + 1.6 }) }
function begin() { event = { id: place.id, at: G }; nextEvent = G + 90 + Math.random() * 120 }
/** What is under the mouse, apart from people and notes. */
function thing(x, y) {
  const inside = (a, b, w, h) => x >= a && x < a + w && y >= b && y < b + h
  if (Math.abs(x - cat.x) < 13 && y > cat.y - (PETS[petKind].fly ? 42 : 22) && y < cat.y + 5) return 'pet'
  if (Math.abs(x - (WIDE - 40)) < 16 && y > 104 && y < 150) return 'robot'
  if (inside(344 + dx, 58, 42, 32)) return 'brew'
  if (Math.abs(x - 315 - dx) < 17 && y > 82 && y < 132 || HIGH > 300 && Math.abs(x - 375) < 17 && y > 82 && y < 132) return 'plant'
  if (inside(...place.spot)) return 'event'
  return null
}
function poke(x, y) {
  const what = thing(x, y)
  if (what === 'pet') { cat.glad = 1.1; cat.to = cat.x; cat.wait = 4; puff(cat.x, cat.y - 16, ['#ff6a8a', '#ff9ab0'], 7, true) }
  else if (what === 'robot') dance = 3
  else if (what === 'brew') { cheers = 3; puff(356 + dx, 62, ['#fff', '#fff8e6', '#f4c65a'], 14) }
  else if (what === 'plant') { shaken = .9; puff(x, y - 8, ['#7dd36b', '#ffe08a', '#ff9ab0'], 9) }
  else if (what === 'event') { if (eventAt() === null) begin() }
  else if (y > 150) { cat.to = Math.max(12, Math.min(WIDE - 12, x)); cat.wait = 9 }
  return what
}

// ---- who stands where
const SIZES = [[6, 480], [14, 640], [24, 800], [35, 880]], MOST = 35
const CHECKS = /\b(test|tests|pytest|jest|vitest|lint|build|check|tsc|make|gradle|mvn)\b/i
const OWN_BUSY = ['think', 'read', 'write', 'run']

/** Places for desks, the top row first. The right end of it is left free for the machine. */
function places() {
  const list = []
  for (let y = 186; y <= HIGH - 18; y += 66) for (let x = 150; x <= WIDE - 60; x += 100) if (y > 200 || x <= WIDE - 130) list.push([x, y])
  return list
}
/** The room gets bigger at once, and smaller only when there is clearly too much space. */
function measure(n) {
  const need = SIZES.find(s => n <= s[0])?.[1] ?? 880
  if (need === WIDE || (need < WIDE && n > SIZES.find(s => s[1] === need)[0] - 2)) return
  WIDE = need; HIGH = need * 9 / 16; dx = WIDE - 480
  canvas.width = WIDE; canvas.height = HIGH
  cat.y = HIGH - 6
}

/** Takes the sessions that are in the room and decides what each person does. */
function arrange(sessions, all, asleepKinds) {
  const shown = sessions.slice(0, MOST), first = !people.size
  measure(shown.length)
  const free = places(), taken = new Set()
  for (const [id, p] of people) {
    if (shown.some(s => s.id === id)) { p.leaving = false; continue }
    p.leaving = true; p.helpers = 0; p.errand = null; p.goal = [36, HIGH + 34, 'walk']
    if (calm) people.delete(id)
  }
  for (const p of people.values()) if (!p.leaving) { const k = `${p.desk.x},${p.desk.y}`; if (free.some(f => `${f}` === k) && !taken.has(k)) taken.add(k); else p.desk = null }
  let beds = 0, checks = 0
  const sofas = HIGH > 300 ? 2 : 1
  for (const s of [...shown].sort((a, b) => a.id < b.id ? -1 : 1)) {
    let p = people.get(s.id)
    if (!p) { people.set(s.id, p = { id: s.id, agent: s.agent, look: face(s.agent, s.id) }); if (!first && !calm) { p.x = 36; p.y = HIGH + 34; p.fresh = true } }
    if (!p.desk) { const spot = free.find(f => !taken.has(`${f}`)); taken.add(`${spot}`); p.desk = { x: spot[0], y: spot[1] } }
    if (s.state === 'done' && !s.team && OWN_BUSY.includes(p.session?.state) && !calm) { cheer(p); if (!event) begin() }
    if (p.fresh && s.from && people.get(s.from) && !people.get(s.from).leaving) people.get(s.from).errand = s.id
    p.fresh = false
    const { x, y } = p.desk, sit = pose => [x, y - 12, pose], sleeps = s.state === 'limit' || (asleepKinds.has(s.agent) && s.state !== 'done')
    const wear = wearOf(s), dressed = WEARS[wear]
    p.look = { ...face(s.agent, s.id), wear: dressed ? wear : null, ...dressed?.skin && { skin: dressed.skin } }
    p.session = s; p.helpers = Math.min(4, s.helpers ?? 0)
    p.goal = sleeps ? beds < sofas ? [52, 227 + beds++ * 80, 'sleep'] : sit('nap')
      : s.state === 'ask' ? [x - 4, y + 14, 'ask']
      : s.state === 'run' && CHECKS.test(s.detail) && checks < 3 ? [WIDE - 72 - checks++ * 26, 152, 'watch', (checks - 1) * 20]
      : s.state === 'write' || s.state === 'run' ? sit('type') : s.state === 'read' ? sit('read') : s.state === 'think' ? sit('think') : [x - 4, y + 14, 'cup']
  }
  machine = checks > 0
  notes = all.slice(0, across() * 3)
}
function cheer(p) { for (let i = 0; i < 40; i++) party.push({ x: p.x ?? p.desk.x, y: (p.y ?? p.desk.y) - 30, v: -30 - Math.random() * 45, w: Math.random() * 70 - 35, k: ['#ff5a45', '#f4c22c', '#7dd36b', '#6fa8ff', '#fff'][i % 5] }) }

/** Around the desks: along the aisle in front of a row, and between two desks to another aisle. */
const aisle = y => y < 170 ? 160 : Math.min(200 + Math.max(0, Math.round((y - 190) / 66)) * 66, HIGH - 6)
function route(x, y, gx, gy) {
  const a = aisle(y), b = aisle(gy), way = [[x, a]]
  if (a !== b) { const gap = Math.max(x, gx) < 110 ? 106 : 100 + Math.round((gx - 100) / 100) * 100; way.push([gap, a], [gap, b]) }
  way.push([gx, b], [gx, gy])
  return way
}
function walk(p, dt) {
  const errand = p.errand && people.get(p.errand)
  const [gx, gy, pose] = errand && !p.leaving ? [errand.desk.x - 34, errand.desk.y + 14, 'walk'] : p.goal
  p.pose = pose
  if (p.x == null) [p.x, p.y] = [gx, gy]
  const key = `${gx},${gy}`
  if (p.to !== key) { p.to = key; p.way = Math.abs(p.x - gx) + Math.abs(p.y - gy) < 1 ? [] : route(p.x, p.y, gx, gy) }
  p.at = !p.way.length
  if (p.at && p.leaving) { people.delete(p.id); return }
  if (p.at) { if (p.errand) { p.errand = null; p.at = false } return }
  const [x, y] = p.way[0], dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy), step = 70 * dt
  if (Math.abs(dx) > 1) p.turned = dx < 0
  if (d <= step) { p.x = x; p.y = y; p.way.shift() } else { p.x += dx / d * step; p.y += dy / d * step }
}

function step(dt) {
  t += calm ? dt * .25 : dt; G += event ? dt : calm ? dt * .25 : dt
  if (event && (event.id !== place.id || G - event.at > place.len)) event = null
  if (!calm && !event && G > nextEvent) begin()
  dance -= dt; cheers -= dt; shaken -= dt; cat.glad -= dt; if (wipe > 0) wipe -= dt
  for (const p of people.values()) walk(p, calm ? 99 : dt)
  if (!calm) { if ((cat.wait -= dt) < 0) { cat.to = 112 + Math.random() * (WIDE - 250); cat.wait = 6 + Math.random() * 9 } const d = cat.to - cat.x; if (Math.abs(d) > 1) { cat.left = d < 0; cat.x += Math.sign(d) * Math.min(Math.abs(d), (Math.abs(d) > 90 ? 60 : 26) * dt) } }
  for (const p of party) { p.y += p.v * dt; p.v += (p.g ?? 90) * dt; p.x += p.w * dt }
  party = party.filter(p => p.y < HIGH && !(p.end < t))
}
function draw() {
  walls(); board()
  const q = eventAt()
  const list = [[140, () => plant(dx)], [226, () => sofa(0)], [146, () => robot(WIDE - 40 + (machine ? Math.sin(t * .8) * 14 : 0), 146, t, machine)], [cat.y, drawPet]]
  if (HIGH > 300) list.push([306, () => sofa(80)], [140, () => plant(60)])
  for (const p of people.values()) {
    const k = p.look, f = t + hash(p.id) % 97 / 7, seated = p.at && SEATED.includes(p.pose)
    if (!p.leaving) list.push([p.desk.y - 4, () => desk(p)])
    for (let i = 0; i < p.helpers; i++) list.push([p.desk.y - 3 + i % 2 * 5, () => helper(p.desk.x + 35 + i * 9 + Math.sin(f * 1.4 + i * 2) * 3, p.desk.y - 3 + i % 2 * 5, f + i, k)])
    list.push([seated ? p.desk.y - 6 : p.at && p.pose === 'sleep' ? p.y + 1 : p.y, () => {
      if (p.at && p.pose === 'sleep') return asleep(p.x + 2, p.y - 2, k, f)
      if (p.at && p.id === chosenId) { R(p.x - 3, p.y - (p.pose === 'ask' ? 54 : 45), 7, 2, '#fff8e6'); R(p.x - 1, p.y - (p.pose === 'ask' ? 52 : 43), 3, 2, '#fff8e6') }
      person(p.x, p.pose === 'nap' && p.at ? p.y + 5 : p.y, k, p.at ? p.pose : 'walk', f, p.at ? false : p.turned)
      if (p.at && p.pose === 'nap') zzz(p.x + 10, p.y - 26, f)
      if (p.errand) { R(p.x + 4, p.y - 18, 10, 12, '#fbf7ea'); for (let i = 0; i < 3; i++) R(p.x + 6, p.y - 16 + i * 3, 6, 1, '#8d8798') }
    }])
  }
  list.sort((a, b) => a[0] - b[0]).forEach(l => l[1]())
  for (const p of party) if (p.heart) sprite(['k.k', 'kkk', '.k.'], p, p.x, p.y, false, 2); else R(p.x, p.y, 2, 3, p.k)
  if (light() === 'night' || place.dark) { g.globalAlpha = place.dark ? .08 : place.out ? .24 : .1; R(0, 0, WIDE, HIGH, '#120a34'); g.globalAlpha = 1 }
  if (!place.out || light() === 'night') { glow(150, 120, 90, '#ffd890', .16); for (let x = 280; x < WIDE; x += 130) glow(x, 130, 95, '#ffd890', .16) }
  place.over?.(q ?? undefined)
  if (sheet?.held) {
    const p = people.get(sheet.over)
    if (p) { g.strokeStyle = '#fff8e6'; g.lineWidth = 2; const [x, y] = middle(p); g.strokeRect(Math.round(x) - 17, Math.round(y) - 24, 34, 46) }
    R(sheet.x - 7, sheet.y - 9, 16, 20, '#00000040'); R(sheet.x - 8, sheet.y - 10, 16, 20, '#fbf7ea'); for (let i = 0; i < 5; i++) R(sheet.x - 5, sheet.y - 7 + i * 3, 10 - i % 3 * 2, 1, '#8d8798')
  }
  if (wipe > 0) for (let y = 0; y < HIGH; y += 20) for (let x = 0; x < WIDE; x += 20) if (rnd(x * 3 + y) < wipe * 2) R(x, y, 20, 20, '#17121b')
}
/** A small picture of a place, of someone in a costume, or of a pet. */
function portrait(c, paint) {
  const was = [g, WIDE, HIGH, dx, place]
  g = c.getContext('2d')
  try { paint(g) } finally { [g, WIDE, HIGH, dx, place] = was }
}
const paintPlace = (c, id) => portrait(c, () => { WIDE = 480; HIGH = 270; dx = 0; place = scene(id); g.setTransform(c.width / 480, 0, 0, c.width / 480, 0, 0); still(); place.live?.(); place.over?.(); PLANTS[place.plant ?? 'pot'](315, 130, 0); BREWS[place.brew ?? 'coffee'](346, 66); for (const x of [150, 250, 350]) { const [a, b, f] = place.desk ?? DESK; person(x, 174, { ...kind(['claude', 'codex', 'gemini'][(x - 150) / 100]), skin: SKIN[(x / 50) % 6 | 0], hair: HAIR[x / 50 % 7 | 0], wear: place.wear }, 'type', 1); R(x - 26, 173, 4, 13, b); R(x + 22, 173, 4, 13, b); R(x - 22, 173, 44, 8, f); R(x - 28, 168, 56, 5, a); R(x - 11, 156, 22, 13, '#3b3a48') } sofa(0) })
const paintWear = (c, id, agent = 'claude') => portrait(c, () => { g.clearRect(0, 0, c.width, c.height); g.setTransform(2, 0, 0, 2, 0, 0); const w = WEARS[id]; person(c.width / 4, c.height / 2 - 3, { ...kind(agent), skin: w?.skin ?? SKIN[1], hair: HAIR[0], wear: id }, 'stand', 1) })
const paintPet = (c, id) => portrait(c, () => { g.clearRect(0, 0, c.width, c.height); if (id === 'cat') { g.setTransform(3, 0, 0, 3, c.width / 2 - Math.round(cat.x) * 3, c.height - 10 - cat.y * 3); const to = cat.to; cat.to = cat.x; drawCat(); cat.to = to; return } const p = PETS[id]; g.setTransform(1, 0, 0, 1, 0, 0); sprite(p.rows, p.pal, Math.round((c.width - p.rows[0].length * 4) / 2), c.height - p.rows.length * 4 - 10, false, 4) })
const middle = p => [p.x, p.pose === 'sleep' && p.at ? p.y - 8 : p.y - 18]

// ---- words over the heads
const tags = new Map()
function words() {
  const w = stage.clientWidth / WIDE, size = Math.max(WIDE > 480 ? 10.5 : 9, w * 5.4), room = Math.max(60, 96 * w)
  for (const [id, e] of tags) if (!people.has(id)) { e.remove(); tags.delete(id) }
  for (const p of people.values()) {
    let e = tags.get(p.id)
    if (!e) { tags.set(p.id, e = document.createElement('div')); stage.append(e) }
    const s = p.session, asks = s?.state === 'ask', loud = asks || p.id === chosenId || p.id === hovered, text = p.leaving ? '' : p.words ?? ''
    const cls = `tag${asks ? ' ask' : ''}${loud ? ' loud' : ''}`
    if (e.className !== cls) e.className = cls
    if (e.dataset.k !== p.title + text) { e.dataset.k = p.title + text; const b = document.createElement('b'), i = document.createElement('span'); b.textContent = p.title; i.textContent = text; e.replaceChildren(b, i) }
    e.style.fontSize = `${size}px`; e.style.maxWidth = `${loud ? Math.max(room, 190) : room}px`
    const half = e.offsetWidth / 2, full = stage.clientWidth, down = p.at ? { sleep: 22, ask: 55, nap: 38 }[p.pose] ?? 42 : 42
    e.style.left = `${Math.min(full - half - 4, Math.max(half + 4, p.x * w))}px`
    e.style.top = `${(p.y - down - (p.at && p.goal[3] || 0) - (p.at && p.id === chosenId ? 5 : 0)) * w}px`
    e.style.zIndex = loud ? 999 : Math.max(1, Math.round(p.y))
  }
}

// ---- the mouse: click someone or a note, or drag a sheet to someone else
let hovered = null
function onRoom({ pick, pass, tip, carry }) {
  const at = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * WIDE, (e.clientY - r.top) / r.height * HIGH] }
  const who = (x, y) => [...people.values()].filter(p => !p.leaving).map(p => { const [a, b] = middle(p); return [Math.min(Math.hypot(a - x, (b - y) * .7), Math.hypot(p.desk.x - x, p.desk.y - 18 - y)), p] }).sort((a, b) => a[0] - b[0]).find(q => q[0] < 24)?.[1]
  const note = (x, y) => notes.find((n, i) => x >= noteX(i) - 1 && x < noteX(i) + 14 && y >= noteY(i) - 2 && y < noteY(i) + 15)
  canvas.addEventListener('pointerdown', e => {
    if (e.button) return
    const [x, y] = at(e), s = note(x, y) ?? who(x, y)?.session
    if (!s) { if (!poke(x, y)) pick(null); return }
    pick(s.id); sheet = { id: s.id, x, y, x0: x, y0: y }; canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove', e => {
    const [x, y] = at(e)
    if (!sheet) { const n = note(x, y), p = n ? null : who(x, y); hovered = p?.id ?? n?.id ?? null; canvas.style.cursor = n || p || thing(x, y) ? 'pointer' : ''; return tip(n, e) }
    if (!sheet.held && Math.hypot(x - sheet.x0, y - sheet.y0) < 4) return
    const p = who(x, y)
    Object.assign(sheet, { held: true, x, y, over: p && p.id !== sheet.id && p.agent !== 'own' ? p.id : null }); canvas.style.cursor = 'grabbing'; carry(sheet.over ? p.agent : null, e)
  })
  canvas.addEventListener('pointerup', () => { tip(null); const s = sheet, to = s?.over && people.get(s.over); sheet = null; canvas.style.cursor = ''; if (s?.held && to) pass(s.id, to.agent) })
  canvas.addEventListener('pointercancel', () => { sheet = null })
  canvas.addEventListener('pointerleave', () => { hovered = null; tip(null) })
}
