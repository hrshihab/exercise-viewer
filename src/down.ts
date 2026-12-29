import * as THREE from 'three'

/**
 * Body hair, stubble, brows and the pale down of the skin: single hairs that grow from the skin and bend with it.
 * Each hair is one instance of a thin strip that always turns its flat side to the camera. A hair that would be thinner than a point of
 * the screen is drawn one point wide and more see-through, so it fades out softly with the distance instead of flickering.
 */
export interface Down { group: THREE.Group; /** how thick the beard is at every corner of the body */ stubble: Float32Array; shift: (lift: ArrayLike<number>, turn: ArrayLike<number>) => void; near: (from: THREE.Vector3, w: number, h: number, mats: Float32Array) => void }
type V = THREE.Vector3
const ZONES: Record<string, string[]> = { head: ['head'], trunk: ['chest', 'pelvis'], armL: ['upperL', 'fore0L', 'fore1L', 'fore2L'], armR: ['upperR', 'fore0R', 'fore1R', 'fore2R'], legL: ['thighL', 'shinL'], legR: ['thighR', 'shinR'] }
interface Hair { way: V; long: number; wide: number; curl: number; rise: number; tone: [number, number, number, number] }

export function down(geo: THREE.BufferGeometry, weld: ArrayLike<number>, groups: [string, number][], joints: string[], woman: boolean, art: { px: Uint8ClampedArray; size: number }, bend: string, pose: Record<string, THREE.IUniform>): Down {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, U = geo.attributes.uv.array, S = geo.attributes.slot.array, H = geo.attributes.share.array, A = geo.attributes.arm.array, index = geo.index!.array
  const step = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp, tall = woman ? 1.82 / 1.71 : 1
  let seed = 11
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  // cloth hides the skin from the hem up
  let hem = 9, from = 0
  for (const [g, n] of groups) { if (g === 'shorts') for (let i = from; i < from + n; i++) hem = Math.min(hem, P[3 * index[i] + 1]); from += n }
  /** How dark the skin picture is at a place: 0 = skin, 1 = black hair. */
  const dark = (u: number, v: number) => { const c = (x: number) => Math.min(art.size - 1, Math.max(0, Math.floor(x * art.size))), o = 4 * (c(1 - v) * art.size + c(u)); return 1 - step(art.px[o] * 0.3 + art.px[o + 1] * 0.5 + art.px[o + 2] * 0.2, 48, 128) }
  /** Mean and unrest of a small patch, about 5 mm wide: a beard is dark or full of short strokes. */
  const shade = (u: number, v: number) => { let t = 0, tt = 0; const R = art.size / 170, x0 = u * art.size, y0 = (1 - v) * art.size, c = (x: number) => Math.min(art.size - 1, Math.max(0, Math.floor(x)))
    for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) { const o = 4 * (c(y0 + (i * R) / 2) * art.size + c(x0 + (j * R) / 2)); const l = art.px[o] * 0.3 + art.px[o + 1] * 0.5 + art.px[o + 2] * 0.2; t += l; tt += l * l } return [t / 25, Math.sqrt(Math.max(0, tt / 25 - (t / 25) ** 2))] }
  /** How thick the beard is at a place (man only): moustache by its shape, the rest where the skin picture shows a beard, below a line from the sideburn to the corner of the mouth. */
  const bearded = (p: V, up: number, u: number, v: number) => {
    const y = p.y * tall, ax = Math.abs(p.x)
    if (woman || p.z < -0.022 || y < 1.535 || y > 1.668) return 0
    if (p.z > 0.05 && ax < 0.048 && y > 1.612) {
      const lip = 1.6265 - 6 * ax * ax * (ax > 0.012 ? 1 : 0.4), nose = ax < 0.02 ? 1.6395 : 1.6395 - 0.36 * (ax - 0.02)
      return step(y, lip - 0.001, lip + 0.0015) * step(-y, -nose, -nose + 0.003) * step(up, -0.62, -0.4) * (ax < 0.004 ? 0.6 : 0.95) * step(-ax, -0.048, -0.036)
    }
    const [mean, wild] = shade(u, v), top = mix(1.668, 1.612, step(p.z, 0.004, 0.05))
    return Math.min(1, 1 - step(mean, 90, 138) + 0.85 * step(wild, 5, 13)) * step(-y, -top, -top + 0.007) * step(p.z, -0.022, -0.006) * step(y, 1.535, 1.56)
  }
  const brown = (k: number, a: number): Hair['tone'] => [mix(0.018, 0.075, k), mix(0.011, 0.045, k), mix(0.008, 0.028, k), a], pale = (a: number): Hair['tone'] => [0.62, 0.47, 0.34, a]
  const jitter = (v: V, much: number) => v.add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(2 * much))
  /** Which hairs grow at a place: [how many on a square centimetre, how each of them looks]. */
  const grow = (zone: string, joint: string, p: V, n: V, u: number, v: number, beard: number): [number, () => Hair][] => {
    const y = p.y * tall, s = Math.sign(p.x) || 1, ax = Math.abs(p.x), out: [number, () => Hair][] = []
    if (zone === 'head') {
      const lip = p.z > 0.06 && ((p.x / 0.041) ** 2 + ((y - 1.6135) / 0.0125) ** 2) < 1, brow = p.z > 0.03 && y > 1.681 && y < 1.716 && ax > 0.006 && ax < 0.075
      const d = brow ? dark(u, v) * step(y, ax < 0.036 ? 1.6885 : 1.685, ax < 0.036 ? 1.6935 : 1.690) : 0
      if (brow && d > 0.5) out.push([(woman ? 95 : 130) * step(d, 0.5, 0.92), () => {
        const far = step(ax, 0.012, 0.045); return { way: jitter(new THREE.Vector3(s * mix(0.35, 1, far), mix(0.95, -0.12, far) + (y < 1.696 ? 0.3 : -0.15) * far, -0.45 * far), 0.13), long: mix(0.0045, 0.0085, rnd()) * (woman ? 0.8 : 1), wide: 0.00008, curl: 0.25 * (rnd() - 0.5), rise: 0.10, tone: brown(0.25 * rnd(), 0.9) } }])
      if (!woman && beard > 0.04 && !lip) {
        const moustache = y > 1.622 && ax < 0.05 && p.z > 0.05
        out.push([70 * beard + 75 * beard ** 3, () => ({ way: jitter(moustache ? new THREE.Vector3(s * 0.75, -1, 0) : y < 1.585 ? new THREE.Vector3(s * 0.15, -0.6, 0.5) : new THREE.Vector3(-s * 0.05, -1, 0.35), 0.3), long: mix(0.0011, moustache ? 0.0046 : 0.0030, rnd()) * mix(0.6, 1, beard), wide: mix(0.00005, 0.000085, rnd()), curl: 0.6 * (rnd() - 0.5), rise: 0.34, tone: brown(0.2 + rnd(), 0.82) })])
      }
      if (!(p.z > 0.05 && (p.x / 0.046) ** 2 + ((y - 1.6135) / 0.0185) ** 2 < 1) && !brow && y < 1.735 && (p.z > -0.03 || y < 1.62) && shade(u, v)[0] > 105) out.push([16, () => ({ way: jitter(new THREE.Vector3(s * 0.35, -1, -0.2), 0.35), long: mix(0.0010, 0.0026, rnd()), wide: 0.000028, curl: 0.7 * (rnd() - 0.5), rise: 0.5, tone: pale(0.55) })])
      return out
    }
    if (zone.startsWith('arm')) {
      const fore = joint.startsWith('fore'), way = () => new THREE.Vector3(s * 0.35, -1, fore ? -0.42 : -0.1), back = step(n.x * s * 0.8 - n.z * 0.55, -0.35, 0.55)
      if (woman) out.push([fore ? 2 + 5 * back : 2, () => ({ way: jitter(way(), 0.2), long: mix(0.002, 0.005, rnd()), wide: 0.00003, curl: 0.6 * (rnd() - 0.5), rise: 0.35, tone: pale(0.5) })])
      else out.push([fore ? 1.2 + 11 * back : 0.5 + 2 * back * step(p.y, 1.36, 1.2), () => ({ way: jitter(way(), 0.22), long: mix(0.005, 0.0135, rnd()) * (fore ? 1 : 0.7), wide: mix(0.00004, 0.000065, rnd()), curl: 0.9 * (rnd() - 0.5), rise: 0.17, tone: brown(0.4 + 0.6 * rnd(), 0.75) })])
      return out
    }
    if (zone.startsWith('leg')) {
      if (p.y > hem - 0.012 || woman) return out
      const shin = joint.startsWith('shin'), knee = 1 - 0.85 * step(1 - Math.abs(p.y - 0.52) / 0.07, 0, 0.7) * step(n.z, 0.1, 0.6), calf = 0.55 + 0.45 * step(n.z, -0.6, 0.3)
      out.push([(shin ? 6 * calf : 3.2) * knee * step(p.y, 0.09, 0.14), () => ({ way: jitter(new THREE.Vector3(s * 0.18, -1, -0.28 * Math.sign(n.z || 1)), 0.25), long: mix(0.007, 0.019, rnd()), wide: mix(0.00004, 0.00006, rnd()), curl: 1.1 * (rnd() - 0.5), rise: 0.2, tone: brown(0.3 + 0.7 * rnd(), 0.78) })])
      return out
    }
    if (woman) return out
    if (n.z > 0.05 && p.z > 0) {
      const chest = step(y, 1.27, 1.33) * step(-y, -1.475, -1.40) * step(-ax, -0.135, -0.035), belly = step(-ax, -0.042, -0.008) * step(-y, -1.33, -1.25) * step(y, hem, hem + 0.02)
      if (chest > 0) out.push([5.5 * chest, () => ({ way: jitter(new THREE.Vector3(s * 0.9 * step(ax, 0, 0.03), 0.35, 0), 0.28), long: mix(0.007, 0.018, rnd()), wide: mix(0.000045, 0.00007, rnd()), curl: 1.3 * (rnd() - 0.5), rise: 0.16, tone: brown(0.3 + 0.7 * rnd(), 0.72) })])
      if (belly > 0) out.push([10 * belly, () => ({ way: jitter(new THREE.Vector3(-s * 0.5 * step(ax, 0, 0.02), -1, 0), 0.3), long: mix(0.006, 0.014, rnd()), wide: 0.00006, curl: 1.1 * (rnd() - 0.5), rise: 0.16, tone: brown(0.3 + 0.7 * rnd(), 0.75) })])
    }
    if (y > 1.38) out.push([2.5, () => ({ way: jitter(new THREE.Vector3(s, -0.6, -0.2), 0.4), long: mix(0.0015, 0.004, rnd()), wide: 0.00003, curl: 0.7 * (rnd() - 0.5), rise: 0.4, tone: pale(0.5) })])
    return out
  }

  const stubble = new Float32Array(P.length / 3), spot_ = new THREE.Vector3()
  for (let i = 0; i < groups[0][1]; i++) { const v = index[i]; if (!stubble[v] && P[3 * v + 1] > 1.45) stubble[v] = bearded(spot_.fromArray(P, 3 * v), N[3 * v + 1], U[2 * v], U[2 * v + 1]) }

  const zoneOf = new Map(Object.entries(ZONES).flatMap(([z, js]) => js.map((j) => [joints.indexOf(j), [z, j]] as const)))
  type Bag = { root: number[]; way: number[]; nor: number[]; form: number[]; tone: number[]; slot: number[]; share: number[]; arm: number[]; at: number[] }
  const bags: Record<string, Bag> = {}
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3()
  for (let i = 0; i < groups[0][1]; i += 3) {
    const q = [index[i], index[i + 1], index[i + 2]], k = 4 * q[0]
    let top = 0
    for (let j = 1; j < 4; j++) if (H[k + j] > H[k + top]) top = j
    const place = zoneOf.get(S[k + top])
    if (!place) continue
    a.fromArray(P, 3 * q[0]); b.fromArray(P, 3 * q[1]); c.fromArray(P, 3 * q[2])
    const size = b.clone().sub(a).cross(c.clone().sub(a)).length() * 5000 // square centimetres
    if (!size) continue
    p.copy(a).add(b).add(c).divideScalar(3); n.set(0, 0, 0); q.forEach((v) => { n.x += N[3 * v]; n.y += N[3 * v + 1]; n.z += N[3 * v + 2] }); n.normalize()
    const mean = (arr: ArrayLike<number>, w: number, o: number) => (arr[w * q[0] + o] + arr[w * q[1] + o] + arr[w * q[2] + o]) / 3
    for (const [many, make] of grow(place[0], place[1], p, n, mean(U, 2, 0), mean(U, 2, 1), mean(stubble, 1, 0))) {
      for (let left = many * size; left > 0 && rnd() < left; left--) {
        const r1 = Math.sqrt(rnd()), r2 = rnd(), w = [1 - r1, r1 * (1 - r2), r1 * r2], near = q[w.indexOf(Math.max(...w))], h = make()
        const root = a.clone().multiplyScalar(w[0]).addScaledVector(b, w[1]).addScaledVector(c, w[2]), up = new THREE.Vector3()
        q.forEach((v, j) => { up.x += w[j] * N[3 * v]; up.y += w[j] * N[3 * v + 1]; up.z += w[j] * N[3 * v + 2] }); up.normalize()
        h.way.addScaledVector(up, -h.way.dot(up)).normalize()
        const o = (bags[place[0]] ??= { root: [], way: [], nor: [], form: [], tone: [], slot: [], share: [], arm: [], at: [] })
        o.root.push(root.x, root.y, root.z); o.way.push(h.way.x, h.way.y, h.way.z); o.nor.push(up.x, up.y, up.z); o.form.push(h.long, h.wide, h.curl, h.rise); o.tone.push(...h.tone)
        for (let j = 0; j < 4; j++) { o.slot.push(S[4 * near + j]); o.share.push(H[4 * near + j]) }
        o.arm.push(A[near]); o.at.push(weld[near])
      }
    }
  }

  const look = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...pose, uView: { value: new THREE.Vector2(1, 1) }, uKey: { value: new THREE.Vector3(1.6, 6, 2.6).normalize() } },
    vertexShader: `${bend}
      attribute vec3 root,way,nor;attribute vec4 form,tone;uniform vec2 uView;uniform vec3 uKey;varying vec4 vTone;
      vec3 spot(float t){return root+way*form.x*t*(1.-.12*t)+nor*(.00005+form.w*form.x*sin(t*2.1))+cross(nor,way)*form.x*form.z*t*t;}
      void main(){
        float t=position.y,k=root.x<0.?uLift.x:uLift.y,e=t>.5?-.12:.12;
        vec3 p=spot(t)+lift*k,q=spot(t+e)+lift*k,n=normalize(nor+turned*k),z=vec3(0.,1.,0.);bend(p,n);bend(q,z);
        vec4 a=projectionMatrix*modelViewMatrix*vec4(p,1.),b=projectionMatrix*modelViewMatrix*vec4(q,1.);
        vec2 d=(b.xy/b.w-a.xy/a.w)*uView*sign(e);d=length(d)>1e-5?normalize(d):vec2(0.,1.);
        float w=form.y*(1.-.8*t*t)*projectionMatrix[1][1]*uView.y*.5/a.w,shown=max(w,1.15);
        vec3 T=normalize(mat3(modelMatrix)*(q-p)),N=normalize(mat3(modelMatrix)*n),P=(modelMatrix*vec4(p,1.)).xyz,E=normalize(cameraPosition-P),M=normalize(uKey+E);
        float light=.62+.55*max(dot(N,uKey),0.),band=dot(T,M),shine=pow(max(0.,1.-band*band),24.)*max(0.,dot(N,uKey)+.35),rim=pow(1.-abs(dot(N,E)),3.);
        float fair=step(.3,tone.r);vTone.rgb=tone.rgb*light*(1.+mix(.4,1.6,fair)*rim)+vec3(.13,.10,.075)*shine*(.35+tone.r);
        vTone.a=tone.a*min(1.,w/shown*mix(1.-.35*rim,1.+.8*rim,fair))*smoothstep(1.02,.7,t);
        a.xy+=vec2(-d.y,d.x)*position.x*shown/uView*a.w;a.z-=.00025*a.w*projectionMatrix[1][1]/max(a.w,.05)*.1;
        gl_Position=a;}`,
    fragmentShader: `#include <common>
      varying vec4 vTone;void main(){gl_FragColor=vTone;
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  })
  const SEG = 4, strip = new THREE.BufferAttribute(new Float32Array(Array.from({ length: SEG + 1 }, (_, g) => [-1, g / SEG, 0, 1, g / SEG, 0]).flat()), 3), faces = Array.from({ length: SEG }, (_, g) => [2 * g, 2 * g + 1, 2 * g + 2, 2 * g + 1, 2 * g + 3, 2 * g + 2]).flat()
  const turn = new THREE.Matrix4(), group = new THREE.Group(), parts: [string, THREE.Mesh, number[]][] = []
  for (const [zone, o] of Object.entries(bags)) {
    const g = new THREE.InstancedBufferGeometry(), many = o.arm.length, put = (name: string, d: number[], k: number) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(d), k))
    g.setAttribute('position', strip); g.setIndex(faces); g.instanceCount = many
    put('root', o.root, 3); put('way', o.way, 3); put('nor', o.nor, 3); put('form', o.form, 4); put('tone', o.tone, 4); put('share', o.share, 4); put('arm', o.arm, 1)
    g.setAttribute('slot', new THREE.InstancedBufferAttribute(new Uint8Array(o.slot), 4)); g.setAttribute('lift', new THREE.InstancedBufferAttribute(new Float32Array(3 * many), 3)); g.setAttribute('turned', new THREE.InstancedBufferAttribute(new Float32Array(3 * many), 3))
    const m = new THREE.Mesh(g, look); m.frustumCulled = false; m.renderOrder = 2; m.name = zone; group.add(m); parts.push([zone, m, o.at])
  }
  return {
    group, stubble,
    /** The shoulders are filled differently in every exercise. */
    shift: (lift, turn) => parts.forEach(([, m, at]) => { const l = m.geometry.attributes.lift, t = m.geometry.attributes.turned; at.forEach((v, i) => { for (let j = 0; j < 3; j++) { l.array[3 * i + j] = lift[3 * v + j]; t.array[3 * i + j] = turn[3 * v + j] } }); l.needsUpdate = t.needsUpdate = true }),
    /** Only the parts close to the camera are drawn. */
    near: (eye, w, h, mats) => {
      look.uniforms.uView.value.set(w, h)
      for (const [, m, at] of parts) {
        const R = m.geometry.attributes.root.array, S = m.geometry.attributes.slot.array
        m.visible = false
        for (let k = 0; k < 12 && !m.visible; k++) { // a dozen hairs of the part, where the pose has brought them
          const i = Math.floor(((k + 0.5) / 12) * at.length)
          m.visible = a.fromArray(R, 3 * i).applyMatrix4(turn.fromArray(mats, 16 * S[4 * i])).distanceToSquared(eye) < 3.2
        }
      }
    },
  }
}
