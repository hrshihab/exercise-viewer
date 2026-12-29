import * as THREE from 'three'

type V = THREE.Vector3
/** His hair: wavy locks on top and short combed hair at the sides, all moving with the skull. `dark` tells how much hair the skin picture shows at a corner of the body. */
export function curls(from: THREE.BufferGeometry, start: number, count: number, skin: number, dark: (corner: number) => number) {
  const P = from.attributes.position.array, N = from.attributes.normal.array, index = from.index!.array
  const S = from.attributes.slot.array, H = from.attributes.share.array
  let seed = 7
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const step = THREE.MathUtils.smoothstep, mix = THREE.MathUtils.lerp
  const vec = (i: number, A: ArrayLike<number> = P) => new THREE.Vector3(A[3 * i], A[3 * i + 1], A[3 * i + 2])
  const mid = new THREE.Vector3(0, 1.7, -0.035), crown = new THREE.Vector3(0.012, 1.795, -0.105)

  // how far the head reaches from its middle in every direction, so that the locks lie on it
  const W = 128, T = 64, low = new Float32Array(W * T), high = new Float32Array(W * T)
  const cell = (d: V) => [((Math.atan2(d.x, d.z) / (2 * Math.PI) + 1) % 1) * W, (Math.acos(THREE.MathUtils.clamp(d.y, -1, 1)) / Math.PI) * T]
  const cover = (far: Float32Array, s: number, n: number) => {
    for (let i = s; i < s + n; i += 3) {
      const a = vec(index[i]), b = vec(index[i + 1]), c = vec(index[i + 2])
      if (a.y < 1.62 || a.distanceToSquared(mid) > 0.03) continue
      for (let u = 0; u <= 6; u++) for (let v = 0; v <= 6 - u; v++) {
        const d = a.clone().multiplyScalar(u / 6).addScaledVector(b, v / 6).addScaledVector(c, 1 - (u + v) / 6).sub(mid), r = d.length(), [x, y] = cell(d.divideScalar(r)), k = Math.min(T - 1, y | 0) * W + ((x | 0) % W)
        far[k] = Math.max(far[k], r)
      }
    }
  }
  cover(low, 0, skin); cover(high, start, count)
  for (const far of [low, high]) for (let k = 0; k < 3; k++) { // even out the steps between cells
    const o = far.slice()
    for (let y = 0; y < T; y++) for (let x = 0; x < W; x++) {
      let t = 0, n = 0
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = o[THREE.MathUtils.clamp(y + j, 0, T - 1) * W + ((x + i + W) % W)]; if (q) { t += q; n++ } }
      if (n) far[y * W + x] = t / n
    }
  }
  const reach = (d: V) => {
    const [x, y] = cell(d), i = Math.floor(x - 0.5), j = Math.floor(y - 0.5), u = x - 0.5 - i, v = y - 0.5 - j
    const at = (far: Float32Array) => {
      const g = (a: number, b: number) => far[THREE.MathUtils.clamp(b, 0, T - 1) * W + ((a + W) % W)]
      return mix(mix(g(i, j), g(i + 1, j), u), mix(g(i, j + 1), g(i + 1, j + 1), u), v)
    }
    // full on top, close to the skin where the locks end
    const skinned = at(low) + 0.0035, full = Math.max(skinned, at(high)), y1 = mid.y + d.y * full
    return mix(skinned, full, step(y1, 1.728, 1.785))
  }

  const pos: number[] = [], nor: number[] = [], tan: number[] = [], lock: number[] = [], slot: number[] = [], share: number[] = [], tri: number[] = []
  /** One ribbon along a line of points. */
  const ribbon = (line: V[], near: number, half: (t: number) => number, across: number, tone: number, fine: number) => {
    const first = pos.length / 3, id = rnd(), last = line.length - 1
    line.forEach((q, g) => {
      const t = g / last, d = line[Math.min(last, g + 1)].clone().sub(line[Math.max(0, g - 1)]).normalize()
      const up = q.clone().sub(mid).normalize(), x = new THREE.Vector3().crossVectors(d, up).normalize(), face = new THREE.Vector3().crossVectors(x, d).normalize()
      for (let e = 0; e < across; e++) {
        const u = e / (across - 1), z = 2 * u - 1, w = half(t)
        const o = q.clone().addScaledVector(x, z * w).addScaledVector(face, (1 - z * z) * w * 0.5), m = face.clone().multiplyScalar(0.7).addScaledVector(up, 0.5).addScaledVector(x, z * 0.6).normalize()
        pos.push(o.x, o.y, o.z); nor.push(m.x, m.y, m.z); tan.push(d.x, d.y, d.z); lock.push(u, t, id * 0.999 + fine, tone)
        for (let j = 0; j < 4; j++) { slot.push(S[4 * near + j]); share.push(H[4 * near + j]) }
        if (g < last && e < across - 1) { const k = first + g * across + e; tri.push(k, k + 1, k + across, k + 1, k + across + 1, k + across) }
      }
    })
  }
  /** Spots spread evenly over some triangles, as many in each as `weight` says. */
  const spread = (s: number, n: number, many: number, weight: (i: number, m: V, out: number) => number, grow: (p: V, n: V, near: number) => void) => {
    const spots: [number, number][] = []
    let sum = 0
    for (let i = s; i < s + n; i += 3) {
      const a = vec(index[i]), b = vec(index[i + 1]), c = vec(index[i + 2]), m = a.clone().add(b).add(c).divideScalar(3)
      if (m.y < 1.58 || m.distanceToSquared(mid) > 0.04) continue
      const o = b.sub(a).cross(c.sub(a)), size = o.length() / 2, w = size && weight(i, m, m.clone().sub(mid).normalize().dot(o.normalize()))
      if (w > 0) { sum += size * w; spots.push([sum, i]) }
    }
    for (let k = 0; k < many; k++) {
      const want = ((k + rnd()) / many) * sum
      let lo = 0, hi = spots.length - 1
      while (lo < hi) { const m = (lo + hi) >> 1; if (spots[m][0] < want) lo = m + 1; else hi = m }
      const i = spots[lo][1], r1 = Math.sqrt(rnd()), r2 = rnd(), w = [1 - r1, r1 * (1 - r2), r1 * r2], p = new THREE.Vector3(), q = new THREE.Vector3()
      for (let j = 0; j < 3; j++) { p.addScaledVector(vec(index[i + j]), w[j]); q.addScaledVector(vec(index[i + j], N), w[j]) }
      grow(p, q.normalize(), index[i])
    }
  }
  const wave = (x: number, y: number, z: number) => Math.sin(x * 61 + 1.3 * Math.sin(z * 47)) + Math.sin(z * 53 + 1.7 * Math.sin(y * 59 + x * 31))
  /** The way the hair is combed: away from the crown, forward on top, down at the sides. */
  const combed = (d: V, p: V, side: number) => {
    const f = p.clone().sub(crown).normalize().add(new THREE.Vector3(0, -0.9 * side, -0.25 * side))
    return f.addScaledVector(d, -f.dot(d)).normalize()
  }

  // the sides and the neck: short straight hair wherever the picture shows hair
  spread(0, skin, 8200, (i, m, out) => {
    if (m.y > 1.775 || m.z > 0.07 || out < 0.1 || (m.y < 1.69 && m.z > -0.05 && m.z < -0.004) || (m.y < 1.65 && m.z > -0.05)) return 0
    return step((dark(index[i]) + dark(index[i + 1]) + dark(index[i + 2])) / 3, 0.35, 0.95)
  }, (p, n, near) => {
    const f = combed(n, p, 1), s = new THREE.Vector3().crossVectors(n, f), high = step(p.y, 1.63, 1.74), long = (0.006 + 0.005 * rnd()) * (0.7 + 0.9 * high + 0.7 * step(p.y, 1.72, 1.75)), lift = (0.0008 + 0.0022 * rnd()) * (0.35 + 1.5 * high), bend = 0.35 * wave(p.x, p.y, p.z) + 0.5 * (rnd() - 0.5)
    const line = Array.from({ length: 5 }, (_, g) => { const t = g / 4; return p.clone().addScaledVector(f, long * t).addScaledVector(s, long * bend * t * t).addScaledVector(n, 0.0002 + lift * Math.sin(t * 2.2)) })
    ribbon(line, near, (t) => 0.00085 * (1.05 - 0.75 * t), 2, rnd(), 1)
  })

  // the top: locks of about eight ribbons that wave together and run to one tip
  spread(start, count, 460, (_, m, out) => (out < 0.3 ? 0 : step(m.y, 1.718 + 0.03 * step(m.z, -0.02, 0.03), 1.758)), (p, _, near) => {
    const d0 = p.clone().sub(mid).normalize(), top = step(p.y, 1.735, 1.785), front = step(p.z, 0.0, 0.055) * top
    const f0 = combed(d0, p, 1 - top).add(new THREE.Vector3(front * 0.7 * Math.sign(wave(p.x, 0.3, 0.1)), 0.25 * front, 0)).normalize(), swing = 0.45 * wave(p.x * 0.7, p.y * 0.7, p.z * 0.7)
    const long = mix(0.024, 0.046, top) * (0.8 + 0.4 * rnd()) * (1 - 0.5 * front) * (1 - 0.45 * step(p.z, 0.0, 0.04) * (1 - step(p.y, 1.75, 1.78))), turns = 0.8 + 0.5 * rnd(), phase = 1.6 * wave(p.x * 0.5, p.y * 0.5, p.z * 0.5), bow = mix(0.8, 1.25, rnd()), crest = mix(0.0025, 0.0085, rnd()) * mix(0.55, 1, top) + 0.004 * front
    const tone = rnd(), spreadOut = mix(0.0032, 0.0048, rnd())
    f0.applyAxisAngle(d0, swing)
    for (let k = 0; k < 8; k++) {
      const a = 2 * Math.PI * rnd(), r = spreadOut * Math.sqrt(rnd()), stray = k === 7 ? 1 : 0, loose = (0.35 + 1.6 * stray) * (rnd() - 0.5), size = 0.8 + 0.35 * rnd(), rise = rnd() + 1.6 * stray * rnd()
      const line: V[] = [], q = p.clone(), f = f0.clone(), SEG = 14
      for (let g = 0; g <= SEG; g++) {
        const t = g / SEG, d = q.clone().sub(mid).normalize()
        f.addScaledVector(d, -f.dot(d)).normalize()
        const s = new THREE.Vector3().crossVectors(d, f), pull = r * (1 - 0.6 * step(t, 0.1, 0.9))
        const o = q.clone().addScaledVector(s, Math.cos(a) * pull).addScaledVector(f, Math.sin(a) * pull * (1 - t)), e = o.sub(mid).normalize()
        const h = 0.0004 + crest * Math.sin(Math.PI * Math.min(1, 0.12 + 0.8 * t)) + 0.0022 * rise * Math.sin(Math.PI * t) + 0.0016 * top * (1 + Math.sin(phase + 2 * Math.PI * turns * t + 1.2)) * step(t, 0, 0.25)
        line.push(e.clone().multiplyScalar(reach(e) + h).add(mid))
        // each step turns a little, left and then right: a soft wave
        const turn = bow * Math.cos(phase + loose + 2 * Math.PI * turns * t) * 0.42 + 0.10 * front * t
        f.applyAxisAngle(d, turn); q.addScaledVector(f, (long * size) / SEG)
      }
      ribbon(line, near, (t) => (0.0019 - 0.0012 * stray) * Math.pow(Math.sin(Math.PI * Math.min(0.97, 0.25 + 0.72 * t)), 0.6) * (1 - 0.25 * front), 3, 0.7 * tone + 0.3 * rnd(), 0)
    }
  })
  const geo = new THREE.BufferGeometry(), put = (n: string, a: number[], k: number) => geo.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k))
  put('position', pos, 3); put('normal', nor, 3); put('along', tan, 3); put('lock', lock, 4); put('share', share, 4)
  geo.setAttribute('slot', new THREE.BufferAttribute(new Uint8Array(slot), 4)); geo.setAttribute('arm', new THREE.BufferAttribute(new Float32Array(pos.length / 3), 1))
  geo.setIndex(tri)
  return geo
}

/** Dark brown hair, single strands cut out of each ribbon, with the soft band of light that hair has. */
export function curlLook() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.05 })
  m.userData.curls = 1
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 lock;varying vec4 vLock;varying float vAcross;attribute vec3 along;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLock=lock;vAcross=1.-abs(dot(normalize(along),normalize(vec3(.15,.75,.65))));')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vLock;varying float vAcross;
      float h1(float x){return fract(sin(x*91.7)*4375.5);}
      float line(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h1(i),h1(i+1.),f);}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float fine=step(1.,vLock.z),u=vLock.x+.05*sin(vLock.y*9.+vLock.z*20.),st=.5*line(u*mix(19.,4.,fine)+vLock.z*310.)+.5*line(u*mix(47.,9.,fine)+vLock.z*170.);
        float rim=abs(vLock.x*2.-1.);if(st<.20+.45*smoothstep(.3,1.,rim)+.45*smoothstep(.6,1.,vLock.y))discard;
        float shine=pow(vAcross,3.);
        vec3 deep=mix(vec3(.010,.0068,.0058),mix(vec3(.064,.042,.034),vec3(.085,.057,.046),fine),st*(.4+.6*vLock.w))*mix(mix(.4,.8,fine),1.,smoothstep(0.,.45,vLock.y))*(1.-.35*rim);
        diffuseColor.rgb=deep+vec3(.235,.166,.137)*shine*smoothstep(.3,.9,st)*smoothstep(.1,.45,vLock.y)*mix(1.,.75,fine);`)
    // no cold sky light in the hair
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight=min(outgoingLight,vec3(dot(outgoingLight,vec3(.3,.5,.2)))*vec3(1.24,.89,.80));\n#include <opaque_fragment>')
  }
  return m
}
