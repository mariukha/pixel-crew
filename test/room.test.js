import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

// The room without a browser: only who sits where.
function room() {
  const g = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true })
  const box = { getContext: () => g, addEventListener() {}, clientWidth: 900 }
  const all = vm.createContext({ document: { getElementById: () => box }, matchMedia: () => ({ matches: false }), Math, Date, Map, Set })
  const read = f => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8')
  vm.runInContext(read('scenes.js') + read('room.js') + ';globalThis.out={arrange,step,draw,people,SCENES,PETS,WEARS,PLANTS,BREWS,begin,poke,thing,size:()=>WIDE,eventNow:()=>event,set:(s,p,l)=>{place=s;petKind=p;sky=l},dress:f=>{wearOf=f}}', all)
  return all.out
}
const crew = (n, state = 'write') => Array.from({ length: n }, (_, i) => ({ id: `claude:${i}`, agent: 'claude', state, detail: '', helpers: 0 }))

test('everyone has a desk of his own, however many they are', () => {
  for (const n of [1, 6, 7, 14, 15, 24, 25, 35, 60]) {
    const r = room()
    r.arrange(crew(n), crew(n), new Set()); r.step(.1); r.draw()
    const desks = new Set([...r.people.values()].map(p => `${p.desk.x},${p.desk.y}`))
    assert.equal(desks.size, Math.min(n, 35), `${n} agents`)
  }
})
test('people keep their desks when others leave, and those who leave are gone', () => {
  const r = room(), all = crew(12)
  r.arrange(all, all, new Set())
  const before = { ...r.people.get('claude:9').desk }
  r.arrange(all.slice(6), all, new Set())
  for (let i = 0; i < 400; i++) r.step(.1)
  assert.equal(r.people.size, 6)
  assert.deepEqual({ ...r.people.get('claude:9').desk }, before)
  r.arrange(crew(12, 'limit').slice(6), all, new Set()); r.step(.1); r.draw()
  assert.deepEqual([...r.people.values()].map(p => p.goal[2]).sort(), ['nap', 'nap', 'nap', 'nap', 'sleep', 'sleep'])
})

test('every place, pet and costume can be drawn, at any time of day and in any size of the room', () => {
  const r = room(), wears = Object.keys(r.WEARS), pets = Object.keys(r.PETS)
  assert.ok(r.SCENES.length >= 24); assert.equal(new Set(r.SCENES.map(s => s.id)).size, r.SCENES.length)
  for (const all of [crew(4), crew(35)]) r.SCENES.forEach((s, i) => {
    for (const x of [r.PETS[s.pet ?? 'cat'], r.WEARS[s.wear ?? 'plain'], r.PLANTS[s.plant ?? 'pot'], r.BREWS[s.brew ?? 'coffee']]) assert.ok(x, s.id)
    for (const n of [s, r.WEARS[s.wear ?? 'plain'], r.PETS[s.pet ?? 'cat']]) assert.equal(n.name.length, 3)
    r.set(s, pets[i % pets.length], ['day', 'dusk', 'night'][i % 3]); r.dress(x => wears[(i + +x.id.split(':')[1]) % wears.length])
    r.arrange(all, all, new Set()); r.begin()
    for (let k = 0; k < 12; k++) { r.step(1); r.draw() }
    assert.equal(r.eventNow(), null, `${s.id} comes to an end`)
  })
})
test('a click on a thing wakes it up, and on the floor it calls the pet', () => {
  const r = room()
  r.arrange(crew(2), crew(2), new Set()); r.step(.1)
  const [x, y, w, h] = r.SCENES[0].spot
  assert.equal(r.poke(x + w / 2, y + h / 2), 'event'); assert.ok(r.eventNow())
  assert.equal(r.poke(210, 258), 'pet'); assert.equal(r.poke(355, 70), 'brew'); assert.equal(r.poke(400, 240), null)
})
