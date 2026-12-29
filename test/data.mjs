// Are all files there, and does every reference point at something that exists?  npm test
import { existsSync, readFileSync, readdirSync } from 'node:fs'
const P = new URL('../public/', import.meta.url), json = (f) => JSON.parse(readFileSync(new URL(f, P), 'utf8')), bad = []
const need = (f, why) => existsSync(new URL(f, P)) || bad.push(`${why}: ${f} is missing`)
const list = json('exercises.json'), ids = new Set()
// The name stands on a weight plate, or else at a place in src/names.json.
const names = JSON.parse(readFileSync(new URL('../src/names.json', import.meta.url))), weights = new Map()
const plate = (n) => { if (!weights.has(n)) { const c = json(`equipment/${n}.json`).colors ?? []; weights.set(n, c.includes(0xc9d0d4) && c.includes(0x2b3036)) } return weights.get(n) }
/** Clips, bodies and equipment: 4 letters, the end of the header as a number, the header as JSON, then the numbers. */
const header = (f) => { const b = readFileSync(new URL(f, P)); return JSON.parse(b.subarray(8, b.readUInt32LE(4)).toString()) }
for (const e of list) {
  if (ids.has(e.id)) bad.push(`${e.id} is there twice`)
  ids.add(e.id)
  if (!e.name || !e.kind || !e.muscles.length || !e.wrong.length) bad.push(`${e.id}: name, kind, muscles or mistakes are empty`)
  need(`thumb/${e.id}.webp`, e.id)
  for (const l of ['en', 'bn']) {
    if (need(`guide/${l}/${e.id}.json`, e.id) !== true) continue
    const g = json(`guide/${l}/${e.id}.json`)
    for (const k of ['setup', 'steps', 'force', 'feel', 'breath', 'tempo', 'safety']) if (!g[k]?.length) bad.push(`${e.id}: "${k}" is empty in ${l}`)
  }
  for (const sex of ['male', 'female']) {
    const f = `clips/${e.id}-${sex}.bin`
    if (need(f, e.id) !== true) continue
    const h = header(f)
    const own = [h.prop, h.stationary, ...(h.pieces ?? []).map((p) => p[0]), ...(h.rigid ?? [])].filter(Boolean), place = names.at[`${e.id}|${sex}`] ?? names.at[e.id]
    if (place ? !names.places[place[0]]?.[place[1]] || (place[0] && !own.includes(place[0])) : !own.some(plate) && !(h.parts ?? []).some((p) => p[0] === 0 && p[1] >= 0.2 && p[3] === 0x30353b)) bad.push(`${f}: no place for the name (src/names.json)`)
    for (const w of e.wrong) if (!(w.id in h.paths)) bad.push(`${f}: the mistake "${w.id}" has no movement`)
    for (const n of [h.prop, h.stationary, ...(h.pieces ?? []).map((p) => p[0]), ...(h.rigid ?? [])]) if (n) for (const t of ['bin', 'json']) need(`equipment/${n}.${t}`, e.id)
    for (const look of ['anatomy', 'realistic']) for (const t of ['bin', 'json']) need(`bodies/${look}-${h.rig.slice(5).replace(/-male$/, '')}.${t}`, e.id)
  }
}
// Every language has the same words, none empty.
const langs = readdirSync(new URL('guide/', P)).filter((l) => l !== 'en'), words = Object.keys(json('guide/bn/ui.json')).sort().join('|')
for (const l of langs) { const u = json(`guide/${l}/ui.json`); if (Object.keys(u).sort().join('|') !== words) bad.push(`guide/${l}/ui.json has other words than guide/bn/ui.json`); for (const k in u) if (!u[k].trim()) bad.push(`guide/${l}/ui.json: "${k}" is empty`) }
console.log(bad.length ? bad.join('\n') : `ok: ${list.length} exercises, ${list.reduce((n, e) => n + e.wrong.length, 0)} mistakes, ${langs.length + 1} languages`)
process.exit(bad.length ? 1 : 0)
