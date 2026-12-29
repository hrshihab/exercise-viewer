import * as THREE from 'three'
import type { Asset, Header } from './asset'
import found from './names.json'

/** The name on the equipment. It stands in one place of each exercise: on the plate that is nearest to the first view, or else where tools/name found a flat place that the first view sees well. */
export const NAME = 'shihab'
const FONT = '700 expanded 100px Anek'

/** A place where the name can stand, in the space of the piece of equipment: middle, direction it looks, upwards, width. */
type Place = { mid: THREE.Vector3; face: THREE.Vector3; up: THREE.Vector3; wide: number; tall?: number; dark?: boolean }
const places = new WeakMap<object, Place[]>()
export const placesOf = (a: object) => places.get(a) ?? []

export type Word = { set: number[]; row: number[][]; face: THREE.Vector3; size: number }
/** A plate carries its weight twice, on two sides of the hole. Both numbers are turned to lie left and right of it, upright; the name can go above the hole. */
export function plates(a: Asset<Header>, words: Word[], ink: ArrayLike<number>) {
  const P = a.floats('positions'), N = a.floats('normals'), at = (v: number, L = P) => new THREE.Vector3().fromArray(L, 3 * v), found: Place[] = [], done = new Set<number>()
  const all = words.map((w) => { const b = new THREE.Box3(); for (const v of w.set) b.expandByPoint(at(v)); return { ...w, size: b.getSize(new THREE.Vector3()).length(), mid: b.getCenter(new THREE.Vector3()), high: Math.max(...w.set.map((v) => at(v).dot(w.face))) } })
  /** From the first digit of a number to its last one. A one is the narrow digit and stands first; a nought is empty in the middle and stands last. */
  const reads = (w: Word) => {
    if (w.row.length !== 2) return null
    const [p, q] = w.row.map((set) => { const b = new THREE.Box3(); for (const v of set) b.expandByPoint(at(v)); return b.getCenter(new THREE.Vector3()) }), line = q.clone().sub(p).normalize()
    const [one, two] = w.row.map((set, i) => {
      const own = new Set(set), c = [p, q][i], d = set.map((v) => at(v).dot(line)); let full = false
      for (let t = 0; t < ink.length && !full; t += 3) if (own.has(ink[t])) {
        const k = [0, 1, 2].map((j) => at(ink[t + j]).sub(c)), s = k.map((v, j) => v.clone().cross(k[(j + 1) % 3]).dot(w.face)), flat = Math.abs(k[1].clone().sub(k[0]).cross(k[2].clone().sub(k[0])).normalize().dot(w.face)) > 0.7
        full = flat && (s.every((x) => x > -1e-9) || s.every((x) => x < 1e-9))
      }
      return { nought: !full, wide: Math.max(...d) - Math.min(...d) }
    })
    if (Math.max(one.wide, two.wide) > 1.3 * Math.min(one.wide, two.wide)) return one.wide > two.wide ? line.negate() : line
    return one.nought === two.nought ? null : one.nought ? line.negate() : line
  }
  const box = new THREE.Box3().setFromArray(P), hangs = box.min.y > -0.03 && box.max.y < 0.5 // a plate that is held by its rim hangs upside down from the hand
  all.forEach((A, i) => {
    if (done.has(i)) return
    let best = -1, near = 3.2 * A.size
    all.forEach((B, j) => { const d = A.mid.distanceTo(B.mid); if (j > i && !done.has(j) && A.face.dot(B.face) > 0.999 && Math.abs(A.high - B.high) < 0.0015 && d > 1.2 * A.size && d < near) { near = d; best = j } })
    if (best < 0) return
    done.add(i).add(best)
    const B = all[best], face = A.face.clone().add(B.face).normalize(), hole = A.mid.clone().add(B.mid).multiplyScalar(0.5), up = new THREE.Vector3(0, 1, 0)
    if (Math.abs(face.y) > 0.9) up.set(0, 0, 1)
    else if (hangs) up.set(0, -1, 0)
    up.addScaledVector(face, -up.dot(face)).normalize()
    const right = face.clone().cross(up), line = B.mid.clone().sub(A.mid).normalize() // the stage is a mirror: this is the reader's right
    for (const w of [A, B]) {
      const way = reads(w), l = way && line.dot(way) < 0 ? line.clone().negate() : line, turn = Math.atan2(l.clone().cross(right).dot(face), l.dot(right))
      for (const v of new Set(w.set)) {
        const q = at(v).sub(hole).applyAxisAngle(face, turn).add(hole), h = q.dot(face)
        q.addScaledVector(face, (h > A.high - 0.0009 ? A.high : h) + 0.0006 - h).toArray(P, 3 * v) // level, and clear of the plate, which is not quite flat on the machines
        at(v, N).applyAxisAngle(face, turn).toArray(N, 3 * v)
      }
    }
    hole.addScaledVector(face, A.high + 0.0002 - hole.dot(face)).addScaledVector(up, 0.46 * near)
    found.push({ mid: hole, face, up, wide: 0.5 * near })
  })
  places.set(a, found)
}

const ink: Record<string, THREE.MeshStandardMaterial> = {}
const W = 512, H = 144
/** Light letters, or dark ones for a light ground. */
function letters(dark: boolean) {
  if (ink[String(dark)]) return ink[String(dark)]
  const c = document.createElement('canvas'), g = c.getContext('2d')!, map = new THREE.CanvasTexture(c)
  c.width = W; c.height = H; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8
  // Drawn at once, and again when the font of the page has arrived.
  const draw = () => {
    g.clearRect(0, 0, W, H); g.fillStyle = '#fff'; g.font = FONT
    const m = g.measureText(NAME), k = Math.min((W - 12) / m.width, (H - 8) / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent))
    g.save(); g.translate(W / 2, H / 2); g.scale(k, k); g.fillText(NAME, -m.width / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); g.restore(); map.needsUpdate = true
  }
  draw(); void document.fonts?.load(FONT, NAME).then(draw, () => {})
  return (ink[String(dark)] = new THREE.MeshStandardMaterial({ color: dark ? 0x23282d : 0xc9d0d4, map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide, roughness: dark ? 0.7 : 0.35, metalness: dark ? 0 : 0.6 }))
}
/** A plain weight disc among the simple shapes of a clip: a cylinder in this colour. */
export const isDisc = ([shape, width, , color]: number[]) => shape === 0 && width >= 0.2 && color === 0x30353b
export type Piece = { name: string; asset: Asset<Header>; mesh: THREE.Object3D }
let last: THREE.Mesh | null = null
/** Writes the name in one place: the one in names.json, or else the plate that is nearest to the first view. `from` is the direction of the first view; everything has to stand in its first position already. */
export function writeName(kit: Piece[], discs: THREE.Mesh[], id: string, sex: string, stage: THREE.Object3D, from: THREE.Vector3) {
  last?.removeFromParent(); last?.geometry.dispose(); last = null
  let best: { p: Place; mesh: THREE.Object3D } | null = null, most = -0.02
  // A disc is a cylinder of size 1 that is stretched to its width and thickness.
  const sides = (m: THREE.Mesh): Place[] => {
    m.updateWorldMatrix(true, false)
    const [x, , z] = [0, 1, 2].map((c) => new THREE.Vector3().setComponent(c, 1).transformDirection(m.matrixWorld)), own = (v: THREE.Vector3) => new THREE.Vector3(v.dot(x), 0, v.dot(z)), up = own(new THREE.Vector3(0, 1, 0))
    const flat = up.length() < 0.2
    if (flat) up.copy(own(from.clone().setY(0).negate())) // the disc lies flat: read from the side of the first view, and written on that side of the hole
    up.normalize()
    return [1, -1].map((s) => ({ mid: up.clone().multiplyScalar(flat ? -0.31 : 0.29).setY(s * (0.5 + 0.0008 / m.scale.y)), face: new THREE.Vector3(0, s, 0), up: up.clone(), wide: 0.34 }))
  }
  const at = found.at as unknown as Record<string, [string, number]>, [name, k] = at[`${id}|${sex}`] ?? at[id] ?? []
  if (name !== undefined) {
    const v = (found.places as Record<string, number[][]>)[name][k!], mesh = name ? kit.find((x) => x.name === name)?.mesh : stage
    if (mesh) best = { mesh, p: { mid: new THREE.Vector3(...v), face: new THREE.Vector3(...v.slice(3)), up: new THREE.Vector3(...v.slice(6)), wide: v[9], tall: v[11], dark: v[10] > 0 } }
  }
  if (!best) for (const { mesh, all } of [...kit.map((k) => ({ mesh: k.mesh, all: places.get(k.asset) ?? [] })), ...discs.filter((m) => m.visible).map((m) => ({ mesh: m as THREE.Object3D, all: sides(m) }))]) {
    mesh.updateWorldMatrix(true, false)
    for (const p of all) {
      const mid = p.mid.clone().applyMatrix4(mesh.matrixWorld), out = p.face.clone().transformDirection(mesh.matrixWorld)
      const seen = out.dot(from) + 0.05 * mid.dot(out) // looks towards the reader, and is the outermost of the plates on a bar
      if (seen > most) { most = seen; best = { p, mesh } }
    }
  }
  if (!best) return
  const { p, mesh } = best, o = new THREE.Mesh(new THREE.PlaneGeometry(p.wide, p.wide * (p.tall ?? H / W)), letters(p.dark ?? false))
  o.applyMatrix4(new THREE.Matrix4().makeBasis(p.face.clone().cross(p.up), p.up, p.face).setPosition(p.mid)); o.matrixAutoUpdate = false
  o.receiveShadow = true; o.renderOrder = 6; o.name = 'name'; mesh.add(o); last = o
}
