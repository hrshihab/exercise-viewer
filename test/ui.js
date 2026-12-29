// Test of every control of the page. In the browser console of the viewer: (await import('/test/ui.js')).default()  (npm run dev; it plays through the whole page for about a minute)
export default async function () {
  const $ = (q) => document.querySelector(q), wt = (t) => new Promise((r) => setTimeout(r, t)), v = window.viewer, out = [], B = document.body.dataset
  const ok = (name, x, more = '') => out.push(`${x ? 'ok ' : 'BAD'} ${name}${x ? '' : ' ' + more}`)
  const key = (k) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
  const till = async (f, ms = 5000) => { for (let t = 0; t < ms && !f(); t += 50) await wt(50); return Boolean(f()) }
  const still = async () => { await wt(80); return till(() => v.state().move === undefined, 8000) }
  const errors = []; addEventListener('error', (e) => errors.push(e.message)); addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)))
  const name = () => $('#current').textContent
  key('Escape'); await wt(200)
  for (const p of ['muscles', 'faults', 'guide']) { $(`#tabs [data-v=${p}]`).click(); await wt(120); ok('open ' + p, B.pane === p && !$('#panel').inert && $(`[data-p=${p}]`).offsetHeight > 0) }
  $('#tabs [data-v=guide]').click(); await wt(100); ok('second press closes', B.pane === '' && $('#panel').inert)
  $('#tune').click(); await wt(100); ok('options', B.pane === 'options'); key('Escape'); await wt(100); ok('Escape closes panel', B.pane === '')
  $('#tabs [data-v=muscles]').click(); $('.mus').click(); await wt(100); await till(() => v.state().move === undefined); ok('muscle zoom', v.state().focus && v.state().d < (innerWidth > 760 ? 4 : 6), JSON.stringify(v.state()))
  $('.mus').click(); await wt(1200); ok('muscle off', !v.state().focus)
  $('#tabs [data-v=faults]').click(); const n = document.querySelectorAll('.bad').length; ok('mistakes listed', n >= 1)
  for (let i = 0; i < n; i++) { document.querySelectorAll('.bad')[i].click(); await wt(150); ok('mistake ' + i, !$('#fault').hidden && $('#every').hidden && $('#fix').textContent.length > 5 && $('#word').dataset.v === 'wrong'); $('#form [data-v=good]').click(); await wt(80); ok('correct ' + i, $('#word').dataset.v === 'good'); $('#done').click(); await wt(120); ok('back ' + i, $('#fault').hidden && !$('#every').hidden && $('#word').dataset.v === 'name') }
  $('#shut').click(); await wt(900)
  const T = v.controls.target, C = v.camera.position
  $('#tune').click(); await wt(700)
  const sees = { front: () => C.z > T.z + 2, back: () => C.z < T.z - 2, left: () => C.x > T.x + 2, right: () => C.x < T.x - 2, top: () => C.y > T.y + 3 }
  for (const k in sees) { $(`#views [data-v=${k}]`).click(); await still(); ok('camera ' + k, sees[k](), [C.x, C.y, C.z].map((x) => x.toFixed(1)).join()) }
  if (!$('#hands').hidden) { $('#hands').click(); await still(); ok('camera hands', v.state().d < 3, v.state().d) }
  $('#views [data-v=reset]').click(); await still(); ok('camera reset', C.z > T.z)
  for (const s of ['0.25', '0.5', '1']) { $(`#speed [data-v="${s}"]`).click(); ok('speed ' + s, $(`#speed [data-v="${s}"]`).getAttribute('aria-pressed') === 'true') }
  for (const [g, a] of [['look', ['anatomy', 'realistic']], ['sex', ['male', 'female']], ['quality', ['auto', '4k']]]) for (const x of a) { $(`#${g} [data-v="${x}"]`).click(); for (let i = 0; i < 80 && $(`#${g} [data-v="${x}"]`).getAttribute('aria-pressed') !== 'true'; i++) await wt(100); ok(`${g} ${x}`, $(`#${g} [data-v="${x}"]`).getAttribute('aria-pressed') === 'true'); await wt(300) }
  $('#names').click(); ok('names on', await till(() => [...document.querySelectorAll('.lab')].some((l) => l.offsetWidth > 0 && getComputedStyle(l).visibility !== 'hidden'))); $('#names').click(); $('#shut').click(); await wt(300)
  $('#play').click(); await wt(200); ok('pause', B.paused === 'on' && getComputedStyle($('#time')).visibility === 'visible')
  const t = $('#time'); t.value = String(Math.round(Number(t.max) / 2)); t.dispatchEvent(new Event('input')); await wt(150); ok('time line', Math.abs(v.state().clock - Number(t.value)) < 1.01)
  key(' '); await wt(150); ok('space plays', B.paused === '')
  const was = name(); key('ArrowRight'); ok('arrow next', await till(() => name() !== was)); await wt(500); key('ArrowLeft'); ok('arrow back', await till(() => name() === was), name())
  key('/'); await wt(300); ok('/ opens list', $('#picker').open)
  const find = async (q) => { $('#find').value = q; $('#find').dispatchEvent(new Event('input')); await wt(200); return document.querySelectorAll('#rows button').length }
  ok('search', (await find('pushup')) > 5 && (await find('push-up')) > 5); ok('nothing found', (await find('zzzz')) === 0 && $('#count').textContent.length > 3, $('#count').textContent)
  await find(''); $('#works').value = 'Lats'; $('#works').dispatchEvent(new Event('change')); await wt(200); const lats = document.querySelectorAll('#rows button').length; ok('muscle filter', lats > 10 && lats < 743, lats)
  $('#works').value = ''; $('#works').dispatchEvent(new Event('change')); await wt(200)
  await find('barbell deadlift'); document.querySelector('#rows button').click(); await wt(2200); ok('choose', !$('#picker').open && /deadlift/i.test(name()), name())
  if (!$('#teach').hidden) { // without recordings there is no lesson to test
  await v.start(); v.voice.muted = true; await wt(300); ok('lesson', B.lesson === 'on' && !$('#lesson').hidden && $('#said').textContent.length > 3)
  const l0 = v.line(); key('ArrowRight'); ok('lesson next', await till(() => v.line() === l0 + 1), v.line()); $('#before').click(); ok('lesson previous', await till(() => v.line() === l0), v.line())
  $('#hold').click(); ok('lesson pause', await till(() => v.voice.paused)); $('#hold').click(); ok('lesson goes on', await till(() => !v.voice.paused))
  $('#tune').click(); await wt(500); ok('options in the lesson', B.pane === 'options' && B.lesson === 'on'); $('#shut').click(); await wt(100)
  document.querySelectorAll('#steps button')[5].click(); for (let i = 0; i < 40 && v.line() !== 5; i++) await wt(50); ok('step 6', v.line() === 5, v.line())
  $('#end').click(); await wt(300); ok('lesson ends', B.lesson === '' && $('#lesson').hidden)
  }
  ok('no errors', !errors.length, errors.join(' | '))
  return [out.filter((x) => x.startsWith('BAD')), out.length]
}
