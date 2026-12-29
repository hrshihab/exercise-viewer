// Real shoulders rise and fill when the arms go up. The skeleton has no collar bones, so a deep notch stays between shoulder and neck.
// This measures the notch once per exercise, in its own highest arm position, and stores how far each point must move to fill it.
import { Quaternion, Vector3 } from 'three'
import type { Skin } from './skin'

export interface Fill { lift: Float32Array; turn: Float32Array; amount: () => [number, number] }

const smooth = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const SIDES = ['L', 'R'] as const

export function fillShoulders(skin: Skin, joints: string[], shoulder: number[], elbow: number[], rounds = 260, rise = 0.054 * (shoulder[0] / 0.185)): Fill {
  const n = skin.rest.length / 3, lift = new Float32Array(3 * n), turn = new Float32Array(3 * n), chest = joints.indexOf('chest'), head = joints.indexOf('head')
  const upper = SIDES.map((k) => joints.indexOf('upper' + k)), sign = [-1, 1]
  const arm = sign.map((s) => new Vector3(s * (elbow[0] - shoulder[0]), elbow[1] - shoulder[1], elbow[2] - shoulder[2]).normalize())
  const wide = shoulder[0] / 0.185, v = new Vector3(), q = new Quaternion(), qc = new Quaternion()
  /** How high each upper arm points, seen from the chest: -1 hangs, 0 level, 1 straight up. */
  const height = (k: number) => v.copy(arm[k]).applyQuaternion(q.fromArray(skin.real, 4 * upper[k])).applyQuaternion(qc.fromArray(skin.real, 4 * chest).conjugate()).y
  const open = (y: number) => smooth(y, -0.25, 0.8)
  const most = [0, 0], none: Fill = { lift, turn, amount: () => [0, 0] }
  if (chest < 0 || upper.some((i) => i < 0)) return none
  const best = [-1, -1], where: [string, number][] = [['good', 0], ['good', 0]]
  for (const mode of ['good', ...skin.modes]) for (let f = 0; f < skin.frames; f += 4) {
    skin.pose(f, { [mode]: 1 })
    for (const k of [0, 1]) { const y = height(k); if (y > best[k] + (mode === 'good' ? 0 : 0.15)) { best[k] = y; where[k] = [mode, f] } }
  }
  // neighbours on the seamless skin
  if (!best.some((y) => open(y) >= 0.05)) return none
  const near: Set<number>[] = [], add = (a: number, b: number) => (near[a] ??= new Set()).add(b)
  const T = skin.triangles
  const high = shoulder[1] - 0.3
  for (let i = 0; i < T.length; i += 3) if (skin.rest[3 * T[i] + 1] > high) for (let c = 0; c < 3; c++) { add(T[i + c], T[i + ((c + 1) % 3)]); add(T[i + ((c + 1) % 3)], T[i + c]) }
  // the body itself is the biggest connected piece; cloth lies on it and follows it
  const piece = new Int32Array(n).fill(-1), size: number[] = []
  for (let i = 0; i < n; i++) if (near[i] && piece[i] < 0) {
    const stack = [i]; piece[i] = size.length; let c = 0
    while (stack.length) { const a = stack.pop()!; c++; for (const b of near[a]) if (piece[b] < 0) { piece[b] = size.length; stack.push(b) } }
    size.push(c)
  }
  const body = size.indexOf(Math.max(...size))
  const m16 = skin.mats, R = skin.real, D = skin.dual
  /** The same bending as on the graphics chip. Returns the turn, for the way back. */
  const bend = (i: number, out: Float32Array, o: number, back: Quaternion) => {
    const x = skin.rest[3 * i], y = skin.rest[3 * i + 1], z = skin.rest[3 * i + 2], b = 4 * i, f = 4 * skin.slots[b]
    const r = [0, 0, 0, 0], d = [0, 0, 0, 0]; let px = 0, py = 0, pz = 0
    for (let c = 0; c < 4; c++) {
      const w = skin.shares[b + c]; if (!w) continue
      const j = 4 * skin.slots[b + c], s = R[f] * R[j] + R[f + 1] * R[j + 1] + R[f + 2] * R[j + 2] + R[f + 3] * R[j + 3] < 0 ? -w : w, m = 4 * j
      for (let e = 0; e < 4; e++) { r[e] += R[j + e] * s; d[e] += D[j + e] * s }
      px += w * (m16[m] * x + m16[m + 4] * y + m16[m + 8] * z + m16[m + 12]); py += w * (m16[m + 1] * x + m16[m + 5] * y + m16[m + 9] * z + m16[m + 13]); pz += w * (m16[m + 2] * x + m16[m + 6] * y + m16[m + 10] * z + m16[m + 14])
    }
    const l = Math.hypot(...r); back.set(r[0] / l, r[1] / l, r[2] / l, r[3] / l)
    if (skin.arm[i]) {
      const [rx, ry, rz, rw] = [back.x, back.y, back.z, back.w], [dx, dy, dz, dw] = d.map((e) => e / l)
      v.set(x, y, z).applyQuaternion(back)
      px = v.x + 2 * (rw * dx - dw * rx + ry * dz - rz * dy); py = v.y + 2 * (rw * dy - dw * ry + rz * dx - rx * dz); pz = v.z + 2 * (rw * dz - dw * rz + rx * dy - ry * dx)
    }
    out[o] = px; out[o + 1] = py; out[o + 2] = pz; back.conjugate()
  }
  for (const k of [0, 1]) {
    most[k] = open(best[k])
    if (most[k] < 0.05) continue
    skin.pose(where[k][1], { [where[k][0]]: 1 })
    const [sx, sy, sz] = [sign[k] * shoulder[0], shoulder[1], shoulder[2]]
    // the top and the outside of the shoulder, not the armpit
    const share = (i: number) => {
      const x = (skin.rest[3 * i] - sx) * sign[k], y = skin.rest[3 * i + 1] - sy, z = skin.rest[3 * i + 2] - sz
      return (1 - smooth(Math.hypot(x, y - 0.03, z), 0.13, 0.25)) * smooth(0.7 * x + y, -0.05, 0.03)
    }
    const ids: number[] = [], cloth: number[] = [], at = new Map<number, number>()
    for (let i = 0; i < n; i++) if (near[i] && skin.rest[3 * i] * sign[k] > 0.01 && share(i) > 0) (piece[i] === body ? ids : cloth).push(i)
    ids.forEach((i, c) => at.set(i, c))
    const inside = ids.length, ring: number[] = []
    for (const i of ids) for (const b of near[i]) if (!at.has(b)) { at.set(b, inside + ring.length); ring.push(b) }
    const all = [...ids, ...ring], start = new Float32Array(3 * all.length), backs = all.map(() => new Quaternion())
    all.forEach((i, c) => bend(i, start, 3 * c, backs[c]))
    const links = ids.map((i) => [...near[i]].map((b) => at.get(b)!)), w = ids.map(share)
    const from = new Uint32Array(inside + 1), flat = new Uint32Array(links.reduce((t, l) => t + l.length, 0))
    links.forEach((l, c) => { from[c + 1] = from[c] + l.length; flat.set(l, from[c]) })
    const pullOf = Float32Array.from(w)
    const relax = (a: Float32Array, times: number, pull: number) => { // pulls every point towards the middle of its neighbours
      for (let t = 0; t < times; t++) for (let c = 0; c < inside; c++) {
        let x = 0, y = 0, z = 0
        for (let j = from[c]; j < from[c + 1]; j++) { const b = 3 * flat[j]; x += a[b]; y += a[b + 1]; z += a[b + 2] }
        const m = 1 / (from[c + 1] - from[c]), g = pull * pullOf[c], o = 3 * c
        a[o] += g * (x * m - a[o]); a[o + 1] += g * (y * m - a[o + 1]); a[o + 2] += g * (z * m - a[o + 2])
      }
    }
    const faces: number[] = []
    for (let i = 0; i < T.length; i += 3) { const f = [at.get(T[i]), at.get(T[i + 1]), at.get(T[i + 2])]; if (f.every((x) => x !== undefined)) faces.push(...(f as number[])) }
    const normals = (p: Float32Array) => {
      const out = new Float32Array(p.length)
      for (let i = 0; i < faces.length; i += 3) {
        const [a, b, c] = [3 * faces[i], 3 * faces[i + 1], 3 * faces[i + 2]], u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], q = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]]
        const f = [u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]]
        for (const o of [a, b, c]) for (let e = 0; e < 3; e++) out[o + e] += f[e]
      }
      for (let i = 0; i < out.length; i += 3) { const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1; for (let e = 0; e < 3; e++) out[i + e] /= l }
      return out
    }
    const n0 = normals(start), full = start.slice(), up = new Vector3(0, 1, 0).applyQuaternion(qc.fromArray(R, 4 * chest))
    relax(full, rounds, 1.5)
    // only outwards: hollows fill, muscles keep their size
    const move = new Float32Array(start.length)
    for (let c = 0; c < inside; c++) {
      const o = 3 * c, d = [0, 1, 2].map((e) => full[o + e] - start[o + e]), l = Math.hypot(...d), out = l ? (d[0] * n0[o] + d[1] * n0[o + 1] + d[2] * n0[o + 2]) / l : 0, g = smooth(out, 0, 0.6)
      for (let e = 0; e < 3; e++) move[o + e] = g * d[e]
    }
    // the shoulder blade lifts the slope between neck and shoulder; the arm itself stays where the exercise puts it
    for (let c = 0; c < inside; c++) {
      const i = 3 * ids[c]; let a = 0; for (let e = 0; e < 4; e++) if (/^(upper|fore|grip)/.test(joints[skin.slots[4 * ids[c] + e]])) a += skin.shares[4 * ids[c] + e]
      const d = Math.hypot((skin.rest[i] - sx) * sign[k] - 0.012, 0.6 * (skin.rest[i + 1] - sy - 0.05), skin.rest[i + 2] - sz)
      const g = rise * w[c] * (1 - smooth(d, 0.015 * wide, 0.145 * wide)) * (1 - smooth(a, 0.5, 1)) * smooth(Math.abs(skin.rest[i]), 0.035, 0.085); move[3 * c] += g * up.x; move[3 * c + 1] += g * up.y; move[3 * c + 2] += g * up.z
    }
    relax(move, 24, 0.6)
    const done = start.map((x, i) => x + move[i]), n1 = normals(done), dn = n1.map((x, i) => x - n0[i])
    const store = (i: number, c: number, back: Quaternion) => { v.fromArray(move, 3 * c).applyQuaternion(back).multiplyScalar(1 / most[k]).toArray(lift, 3 * i); v.fromArray(dn, 3 * c).applyQuaternion(back).multiplyScalar(1 / most[k]).toArray(turn, 3 * i) }
    for (let c = 0; c < inside; c++) store(ids[c], c, backs[c])
    // skin points in cubes of 4 cm, so every point of the cloth looks only at the skin around it
    const cubes = new Map<number, number[]>(), cube = (x: number, y: number, z: number) => (Math.floor(x * 25) + 100) * 1e6 + (Math.floor(y * 25) + 100) * 1e3 + Math.floor(z * 25) + 100
    ids.forEach((i, j) => { const c = cube(skin.rest[3 * i], skin.rest[3 * i + 1], skin.rest[3 * i + 2]); if (!cubes.has(c)) cubes.set(c, []); cubes.get(c)!.push(j) })
    const p = new Float32Array(3), spots = Float32Array.from(ids.flatMap((i) => [skin.rest[3 * i], skin.rest[3 * i + 1], skin.rest[3 * i + 2]]))
    for (const i of cloth) {
      if (skin.slots[4 * i] === head && skin.shares[4 * i] > 0.999) continue // hair stays on the head
      // an even mix of the skin below, so the edge of the cloth stays smooth
      const sum = [0, 0, 0, 0, 0, 0], cx = skin.rest[3 * i], cy = skin.rest[3 * i + 1], cz = skin.rest[3 * i + 2]; let all = 0
      for (let u = -1; u < 2; u++) for (let h = -1; h < 2; h++) for (let e = -1; e < 2; e++) for (const j of cubes.get(cube(cx + u * 0.04, cy + h * 0.04, cz + e * 0.04)) ?? []) {
        const x = spots[3 * j] - cx, y = spots[3 * j + 1] - cy, z = spots[3 * j + 2] - cz, d = x * x + y * y + z * z
        if (d > 0.0016) continue
        const g = Math.exp(-d / 0.00018); all += g
        for (let e = 0; e < 3; e++) { sum[e] += g * move[3 * j + e]; sum[3 + e] += g * dn[3 * j + e] }
      }
      if (all < 1e-6) continue
      bend(i, p, 0, q)
      v.fromArray(sum, 0).applyQuaternion(q).multiplyScalar(1 / all / most[k]).toArray(lift, 3 * i); v.fromArray(sum, 3).applyQuaternion(q).multiplyScalar(1 / all / most[k]).toArray(turn, 3 * i)
    }
  }
  return { lift, turn, amount: () => [0, 1].map((k) => (most[k] < 0.05 ? 0 : Math.min(open(height(k)), most[k]))) as [number, number] }
}
