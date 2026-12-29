import { curls, curlLook } from './curls'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { Asset, readClip, type RigHeader, type Header } from './asset'
import { Skin } from './skin'
import { knit, pores as realSkin } from './pores'
import { down, type Down } from './down'
import { fillShoulders, type Fill } from './shoulder'
import oneside from './oneside.json'
import { plates, isDisc, writeName, type Piece } from './brand'

type Look = 'anatomy' | 'realistic'
type Sex = 'male' | 'female'
interface Fault { id: string; label: string; region: string; fix: string; cap?: Partial<Record<Sex, number[]>> }
type BodyHeader = RigHeader & { groups: [string, number][]; muscles: string[]; anchors: Record<string, { L?: number[]; R?: number[] }> }
type Way = 'up' | 'down' | 'forward' | 'back' | 'towards_body' | 'away_from_body' | 'outwards' | 'inwards' | 'none'
/** The written guide of one exercise (public/guide/<language>/<id>.json). */
interface Guide { hold: string; grip: { how: string; press: string; wrist: string } | null; setup: string[]; steps: string[]; force: string; feel: string; breath: string; tempo: string; safety: string; hands_force: Way; feet_force: Way }
interface Exercise { id: string; name: string; kind: string; muscles: { name: string; share: number }[]; wrong: Fault[] }
interface Figure { skin: Skin; rig: Asset<BodyHeader>; geo: THREE.BufferGeometry; mesh: THREE.Mesh; fill: Fill }

const LATIN: Record<string, string> = { 'Side Delts': 'Lateral deltoid', 'Front Delts': 'Anterior deltoid', 'Rear Delts': 'Posterior deltoid', Biceps: 'Biceps brachii', Triceps: 'Triceps brachii', Forearms: 'Wrist and finger flexors', Chest: 'Pectoralis major', Core: 'Rectus abdominis', Obliques: 'External oblique', Glutes: 'Gluteus maximus', 'Lower Back': 'Erector spinae', Lats: 'Latissimus dorsi', 'Upper Back': 'Rhomboids, middle trapezius', Traps: 'Upper trapezius', Quads: 'Quadriceps femoris', Adductors: 'Adductor group', Hamstrings: 'Hamstring group', Calves: 'Gastrocnemius, soleus', Abductors: 'Gluteus medius', 'Hip Flexors': 'Iliopsoas', Tibialis: 'Tibialis anterior', Neck: 'Sternocleidomastoid' }
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const base = import.meta.env.BASE_URL
const canvas = $<HTMLCanvasElement>('stage')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
const scene = new THREE.Scene()
/** The clips call the side at -x "left", but a body that looks towards +z has its left hand at +x. So body and equipment stand mirrored, and every place taken from a clip goes through flip(). */
const stand = new THREE.Group()
stand.scale.x = -1
scene.add(stand)
stand.updateMatrixWorld(true)
const flip = (v: THREE.Vector3) => { v.x = -v.x; return v }
const place3 = (a: ArrayLike<number>, i = 0) => new THREE.Vector3(-a[i], a[i + 1], a[i + 2])
const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 60)
const controls = new OrbitControls(camera, canvas)
controls.enableDamping = true
controls.minDistance = 0.35
controls.maxDistance = 9
controls.maxPolarAngle = Math.PI
const pm = new THREE.PMREMGenerator(renderer)
const room = pm.fromScene(new RoomEnvironment(), 0.04).texture
/** The photo studio of Astra's pictures: light from all sides, a little more from above and from the front right. */
const studio = (() => {
  const s = new THREE.Scene(), box = (x: number, y: number, z: number, w: number, h: number, light: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(light, light, light), side: THREE.DoubleSide })); m.position.set(-x, y, z); m.lookAt(0, 0, 0); s.add(m) }
  s.background = new THREE.Color(0.62, 0.62, 0.63)
  box(0, 8, 0, 9, 9, 2.2); box(-6, 3, 6, 5, 7, 2.4); box(6.5, 2, 4, 4, 7, 1.3); box(0, 3, -8, 8, 5, 1.1); box(0, -6, 0, 14, 14, 0.42)
  return pm.fromScene(s, 0.03).texture
})()
scene.environment = room
const lamp = (x: number, y: number, z: number, shadow = false) => {
  const l = new THREE.DirectionalLight(0xffffff, 1)
  l.position.set(-x, y, z)
  if (shadow) {
    l.castShadow = true
    l.shadow.mapSize.set(3072, 3072)
    Object.assign(l.shadow.camera, { left: -2.2, right: 2.2, top: 2.6, bottom: -2, near: 0.5, far: 12 })
    l.shadow.bias = -0.0004
    l.shadow.normalBias = 0.012
    l.shadow.radius = 5
  }
  scene.add(l)
  return l
}
const key = lamp(-2.2, 4.6, 3.2, true), rimA = lamp(3, 2.6, -3.4), rimB = lamp(-3.2, 2, -2.8), fill = lamp(2.6, 1.2, 3)
const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 64), new THREE.ShadowMaterial({ opacity: 0.3 }))
floor.rotation.x = -Math.PI / 2
floor.receiveShadow = true
scene.add(floor)

const loader = new THREE.TextureLoader()
const pictures = new Map<string, THREE.Texture>()
const tex = (name: string, flip = true, color = true) => {
  const known = pictures.get(name)
  if (known) return known
  const t = loader.load(`${base}tex/${name}`)
  pictures.set(name, t)
  t.flipY = flip
  t.anisotropy = 16
  if (color) t.colorSpace = THREE.SRGBColorSpace
  return t
}
/** A picture that repeats, with plain numbers instead of colours. */
const tile = (name: string) => { const t = tex(name, false, false); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t }
const pose = { uM: { value: new Float32Array(19 * 16) }, uR: { value: new Float32Array(19 * 4) }, uD: { value: new Float32Array(19 * 4) }, uLift: { value: new THREE.Vector2() } }
/** Bends the body on the graphics chip. Arms use dual quaternions, which keeps shoulders and elbows round. */
const BEND = `#include <common>
attribute vec4 slot;attribute vec4 share;attribute float arm;attribute vec3 lift;attribute vec3 turned;uniform vec2 uLift;uniform mat4 uM[19];uniform vec4 uR[19];uniform vec4 uD[19];
vec3 turn(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
void bend(inout vec3 p,inout vec3 n){ivec4 b=ivec4(slot+.5);
 if(arm>.5){vec4 f=uR[b.x],r=f*share.x,d=uD[b.x]*share.x;float s;
  s=dot(f,uR[b.y])<0.?-share.y:share.y;r+=uR[b.y]*s;d+=uD[b.y]*s;s=dot(f,uR[b.z])<0.?-share.z:share.z;r+=uR[b.z]*s;d+=uD[b.z]*s;s=dot(f,uR[b.w])<0.?-share.w:share.w;r+=uR[b.w]*s;d+=uD[b.w]*s;
  float l=length(r);r/=l;d/=l;p=turn(r,p)+2.*(r.w*d.xyz-d.w*r.xyz+cross(r.xyz,d.xyz));n=turn(r,n);
 }else{mat4 m=uM[b.x]*share.x+uM[b.y]*share.y+uM[b.z]*share.z+uM[b.w]*share.w;p=(m*vec4(p,1.)).xyz;n=normalize(mat3(m)*n);}}`
function bent<T extends THREE.Material>(m: T) {
  const old = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    old.call(m, s, r)
    Object.assign(s.uniforms, pose)
    s.vertexShader = s.vertexShader.replace('#include <common>', BEND)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n{objectNormal=normalize(objectNormal+turned*(position.x<0.?uLift.x:uLift.y));vec3 q=position;bend(q,objectNormal);}')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n{transformed+=lift*(position.x<0.?uLift.x:uLift.y);vec3 q=vec3(0.,1.,0.);bend(transformed,q);}')
  }
  const key = m.type + (old === THREE.Material.prototype.onBeforeCompile ? '' : old.toString().length + JSON.stringify(m.userData))
  m.customProgramCacheKey = () => key
  return m
}
const depth = bent(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }))
const paints: { tint: THREE.Color; strength: { value: number }; color: number; most: number }[] = []
/** Soft red over the working muscle. The fibre drawing and the skin stay visible under it. */
function glow<T extends THREE.MeshStandardMaterial>(m: T, color: number, most: number, fibre = false, pores = false, woven = false) {
  const tint = new THREE.Color(color), strength = { value: most }
  paints.push({ tint, strength, color, most })
  const woman = sex === 'female' // fixed now, see strands()
  m.userData.glow = [fibre, pores, woven]
  m.onBeforeCompile = (s) => {
    s.uniforms.uTint = { value: tint }
    s.uniforms.uMost = strength
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float paint;attribute float cavity;attribute float beard;varying float vBeard;varying vec3 vRest;varying float vPaint;varying float vCav;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint=paint;vCav=cavity;vBeard=beard;vRest=position;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vPaint;varying float vCav;varying float vBeard;varying vec3 vRest;uniform vec3 uTint;uniform float uMost;
        float hash3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
        float grain(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);}
        float shown(float s){return 1.-smoothstep(.25,.9,length(fwidth(vRest))*s);}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${fibre ? 'float g=diffuseColor.r;diffuseColor.rgb=mix(vec3(.13,.15,.18),vec3(.86,.87,.88),pow(clamp(g,0.,1.),1.7));' : ''}
        ${fibre ? '' : (pores ? '{float l=dot(diffuseColor.rgb,vec3(.3,.5,.2));diffuseColor.rgb=mix(diffuseColor.rgb,pow(diffuseColor.rgb,vec3(.78)),smoothstep(.05,.2,l));}diffuseColor.rgb*=1.-vec3(.06,.08,.09)*smoothstep(.03,.6,vCav);' : '')}
        float k=smoothstep(.08,.7,vPaint)*min(1.,.4+vPaint)*uMost;
        diffuseColor.rgb=mix(diffuseColor.rgb,uTint*${fibre ? '(.22+.95*pow(clamp(g,0.,1.),1.5))' : '(.45+1.1*dot(diffuseColor.rgb,vec3(.33)))'},k);`)
    if (woven) knit(s, tile('cloth-knit.jpg'), tile('skin-body.jpg'))
    if (pores) realSkin(s, tile('skin-body.jpg'), tile('skin-face.jpg'), woman)
  }
  return m
}
const SHELLS = 14
/** Strands on the hair, drawn along the way it is combed. */
function strands<T extends THREE.MeshStandardMaterial>(m: T, shell = 0) {
  const high = { value: shell / SHELLS }
  m.userData.strands = shell ? 2 : 1
  m.envMapIntensity = 0.05
  const art = { value: tex(own('hairart.jpg')) }, big = { value: sex === 'female' ? 1.82 / 1.71 : 1 }
  const curl = { value: sex === 'female' ? 0 : 1 } // fixed now: the shader may be built again later, while the other body is already chosen
  m.onBeforeCompile = (s) => {
    s.uniforms.uArt = art; s.uniforms.uBig = big; s.uniforms.uHigh = high; s.uniforms.uCurl = curl
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;uniform float uHigh;uniform float uCurl;')
      // every shell lies a little higher than the one below; long and curly on top of his head, short at the sides and on hers
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=position;transformed+=normalize(objectNormal)*(uHigh*mix(.0016,mix(.0032,.0045,smoothstep(1.70,1.775,position.y)),uCurl)-.003*uCurl);')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uHigh;uniform float uCurl;varying vec3 vRest;uniform sampler2D uArt;uniform float uBig;
      vec3 tile(vec2 p,vec2 at){return texture2D(uArt,at+clamp(p,.004,.996)*.5).rgb;}
      vec3 painted(){vec3 q=vRest*uBig;vec3 d=normalize(q-vec3(0.,1.70,-.03));float v=(q.y-1.665)/.34+.5;
        vec3 w=pow(abs(d),vec3(4.));w.y=d.y>0.?w.y:0.;w/=w.x+w.y+w.z;
        vec3 fb=d.z>0.?tile(vec2(q.x/.34+.5,v),vec2(0.,.5)):tile(vec2(-q.x/.34+.5,v),vec2(0.,0.));
        vec3 sd=tile(vec2((-q.z-.03)/.34+.5,v),vec2(.5,.5)),tp=tile(vec2(q.x/.34+.5,1.-(q.z+.035+.17)/.34),vec2(.5,0.));
        return fb*w.z+sd*w.x+tp*w.y;}
      float hash3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      float grain(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);}
      float comb(){float up=smoothstep(1.70,1.78,vRest.y);vec3 w=vRest+.0012*vec3(grain(vRest*60.),grain(vRest*60.+9.),grain(vRest*60.+21.));
        float a=.6*grain(w*vec3(1100.,70.,70.))+.4*grain(w*vec3(420.,40.,40.)),b=.6*grain(vec3(w.x*900.,w.y*60.,w.z*1100.))+.4*grain(vec3(w.x*300.,w.y*30.,w.z*420.));return mix(b,a,up);}`)
      .replace('#include <map_fragment>', '#include <map_fragment>\n        float edge=diffuseColor.a,hs=comb();diffuseColor.rgb=painted()*(.85+.35*smoothstep(.25,.8,hs));\n        if(uCurl>0.){if(vRest.y<1.752+.006*grain(vRest*200.))discard;diffuseColor.a=1.;diffuseColor.rgb*=.35;}\n        if(uHigh>0.){if(edge<mix(.45,.9,uHigh))discard;float top=uCurl*smoothstep(1.69,1.765,vRest.y);\n          vec3 q=vRest;float a=6.28*grain(vRest*95.)+uHigh*3.2;q+=top*uHigh*.0075*vec3(cos(a),.5*sin(a*1.3),sin(a));\n          float lock=grain(q*vec3(170.,120.,170.)+4.),hairs=grain(q*vec3(1500.,mix(240.,1500.,top),1500.));\n          float keep=mix(hairs,.55*lock+.45*hairs,top);if(keep<mix(.30,.36,top)+uHigh*mix(.55,.38,top))discard;\n          diffuseColor.a=1.;diffuseColor.rgb*=mix(.62,1.25,uHigh);}')
      .replace('#include <opaque_fragment>', 'if(uCurl>0.)outgoingLight=vec3(.016,.0115,.0098);\n#include <opaque_fragment>')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(1.,.86,smoothstep(.45,.8,hs));')
  }
  return m
}
/** The lid shades the top of the eye, and the window light in it is part of the picture. */
function eye<T extends THREE.Material>(m: T) {
  m.userData.eye = 1
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOut=objectNormal;')
    s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvOut=normal;').replace('\nvOut=objectNormal;', '')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOut;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nvec3 eo=normalize(vOut);diffuseColor.rgb*=1.-.68*smoothstep(.02,.30,eo.y);diffuseColor.rgb*=1.-.35*smoothstep(.30,.60,abs(eo.x));')
  }
  return m
}
const cut = (map: THREE.Texture, color = 0xffffff) => new THREE.MeshStandardMaterial({ map, color, roughness: 0.75, side: THREE.DoubleSide, alphaTest: 0.35, alphaToCoverage: true })
/** The woman has her own skin, muscle drawing, brows and hair. */
const own = (name: string) => (sex === 'female' ? name.replace('.', '-female.') : name)
const cloth = (color = 0x0b0c0e, most = 0.2, map = '') => glow(new THREE.MeshStandardMaterial({ color, ...(map ? { map: tex(map), bumpMap: tex(map), bumpScale: 0.8 } : {}), roughness: 0.82, side: THREE.DoubleSide }), 0xff4a36, most, false, false, true)
const MATERIAL: Record<string, () => THREE.Material> = {
  body: () => glow(new THREE.MeshStandardMaterial({ map: tex(own('anatomy.jpg'), false), bumpMap: tex(own('anatomy.jpg'), false), bumpScale: 1.6, roughness: 0.62, side: THREE.DoubleSide }), 0xe0301e, 0.95, true),
  skin: () => glow(new THREE.MeshPhysicalMaterial({ map: tex(own('skin.jpg')), bumpMap: tex(own('skin.jpg')), bumpScale: 0.6, color: sex === 'female' ? new THREE.Color(0.97, 1.0, 1.1) : new THREE.Color(0.86, 0.86, 0.91), roughness: 0.55, specularIntensity: 0.55, sheen: 0.12, sheenRoughness: 0.5, sheenColor: 0xff9a78 }), 0xf0402c, 0.6, false, true),
  shorts: () => cloth(0xffffff, 0.35, own('shorts.jpg')), hem: () => cloth(sex === 'female' ? 0x15262c : 0x0b0c0e), top: () => cloth(0xffffff, 0.5, own('top.jpg')),
  eyes: () => eye(new THREE.MeshPhysicalMaterial({ map: tex('eye.png'), color: 0xe6dfda, roughness: 1, specularIntensity: 0, envMapIntensity: 0.05, alphaTest: 0.5 })),
  eyebrows: () => new THREE.MeshBasicMaterial({ visible: false }) /* painted on the skin */, eyelashes: () => cut(tex('lash.png')), hair: () => strands(new THREE.MeshStandardMaterial({ map: tex(own('hair.png')), color: 0x6e6660, roughness: 0.75, side: THREE.DoubleSide, alphaTest: 0.72 })),
}

let list: Exercise[] = [], now: Exercise, look: Look = 'anatomy', sex: Sex = 'male', focus = '', playing = true, speed = 1, clock = 0, ticket = 0
let fault: Fault | null = null, wrong = true, mix = 0 // the wrong form that is shown, and how much of it
let locks: [THREE.BufferGeometry, THREE.Material] | undefined // his curls, made once
const looks = new Map<string, THREE.Material[]>()
let moving: THREE.Mesh[] = [], turning: THREE.Mesh[] = [], kit: Piece[] = [], discs: THREE.Mesh[] = []
let pool_ = false
let few = new Uint32Array(), tick = 0
/** Body hair, made when the camera first comes close, once for each body. */
let coat: Down | null = null
const grown = new Map<object, Down>(), arts = new Map<Sex, { px: Uint8ClampedArray; size: number } | 'loading'>()
const eye_ = new THREE.Vector3()
function fur() {
  if (!fig || look !== 'realistic') return
  if (!coat) {
    if (camera.position.distanceTo(controls.target) > 2.4) return
    let d = grown.get(fig.rig)
    if (!d) {
      const art = arts.get(sex), size = 2048, who = sex
      if (!art) {
        arts.set(who, 'loading')
        void new THREE.ImageLoader().loadAsync(`${base}tex/${own('skin.jpg')}`).then((img) => { const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0, size, size); arts.set(who, { px: x.getImageData(0, 0, size, size).data, size }) })
      }
      if (!art || art === 'loading') return
      const H = fig.rig.header as BodyHeader
      d = down(fig.geo, fig.skin.weld, H.groups, H.joints, sex === 'female', art, BEND, pose); grown.set(fig.rig, d)
    }
    coat = d; coat.shift(fig.fill.lift, fig.fill.turn); (fig.geo.attributes.beard.array as Float32Array).set(coat.stubble); fig.geo.attributes.beard.needsUpdate = true; fig.mesh.add(coat.group)
  }
  coat.near(fig.mesh.worldToLocal(eye_.copy(camera.position)), canvas.width, canvas.height, fig.skin.mats)
}
let fig: Figure | null = null, gear: THREE.Object3D[] = [], held: [number | null, THREE.Object3D][] = [], clipCam: any = null
const bodies = new Map<string, Promise<Asset<BodyHeader>>>()
const grab = async (path: string) => { const r = await fetch(base + path); if (!r.ok) throw new Error(`${r.status} ${path}`); return r }
function pair(path: string): Promise<Asset<any>> {
  if (!bodies.has(path)) bodies.set(path, Promise.all([grab(path + '.json').then((r) => r.json()), grab(path + '.bin').then((r) => r.arrayBuffer())]).then(([h, b]) => new Asset(h, b)).catch((e) => { bodies.delete(path); throw e })) // a file that did not load is asked for again next time
  return bodies.get(path)!
}
/** The stage is a mirror, so the numbers on the weights are written mirrored too. They are the only pieces in this colour. */
const INK = 0xc9d0d4, written = new WeakSet<object>()
function turnNumbers(a: Asset<Header>) {
  const ink = a.header.colors.indexOf(INK)
  if (ink < 0 || written.has(a)) return
  written.add(a)
  const P = a.floats('positions'), N = a.floats('normals'), I = a.array('indices', Uint16Array), from = a.header.counts.slice(0, ink).reduce((x, y) => x + y, 0), to = from + a.header.counts[ink]
  // The corners that hang together are one digit.
  const top = new Map<string, string>(), key = (v: number) => [0, 1, 2].map((c) => Math.round(P[3 * v + c] * 1e5)).join()
  const root = (k: string): string => { let r = k; while (top.get(r) !== r) r = top.get(r)!; top.set(k, r); return r }
  for (let i = from; i < to; i++) { const k = key(I[i]); if (!top.has(k)) top.set(k, k) }
  for (let i = from; i < to; i += 3) for (const j of [1, 2]) top.set(root(key(I[i + j])), root(key(I[i])))
  const digits = new Map<string, { set: Set<number>; face: THREE.Vector3 }>(), at3 = (v: number) => new THREE.Vector3().fromArray(P, 3 * v)
  for (let i = from; i < to; i += 3) {
    const r = root(key(I[i])), d = digits.get(r) ?? { set: new Set(), face: new THREE.Vector3() }; digits.set(r, d)
    const [a, b, c] = [I[i], I[i + 1], I[i + 2]].map((v) => { d.set.add(v); return at3(v) }); d.face.add(b.sub(a).cross(c.sub(a))) // by area: the narrow sides of a digit cancel out
  }
  /** A direction that is almost one of the axes is that axis. */
  const snap = (v: THREE.Vector3) => { v.normalize(); for (let c = 0; c < 3; c++) if (Math.abs(v.getComponent(c)) > 0.994) return new THREE.Vector3().setComponent(c, Math.sign(v.getComponent(c))); return v }
  const whole = new THREE.Box3().setFromArray(P), heart = whole.getCenter(new THREE.Vector3())
  const words = [...digits.values()].map(({ set, face }) => {
    const box = new THREE.Box3()
    for (const v of set) box.expandByPoint(at3(v))
    return { set: [...set], row: [[...set]], face: snap(face), size: box.getSize(new THREE.Vector3()).length(), mid: [box.getCenter(new THREE.Vector3())] }
  })
  // Digits side by side on the same face are one number.
  for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) {
    const A = words[i], B = words[j]
    if (A.face.dot(B.face) < 0.5 || (A.face.dot(B.face) > 0.999 && Math.abs(A.mid[0].clone().sub(B.mid[0]).dot(A.face)) > 0.01) || !A.mid.some((x) => B.mid.some((y) => x.distanceTo(y) < 1.3 * Math.max(A.size, B.size)))) continue
    words[i] = { set: [...A.set, ...B.set], row: [...A.row, ...B.row], face: snap(A.face.clone().add(B.face)), size: Math.max(A.size, B.size), mid: [...A.mid, ...B.mid] }; words.splice(j, 1); j = i
  }
  const p = new THREE.Vector3()
  for (const w of words) {
    let line = Math.abs(w.face.x) < 0.7 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1), far = 0, least = Infinity
    for (const x of w.mid) for (const y of w.mid) if (x.distanceTo(y) > far) { far = x.distanceTo(y); line = y.clone().sub(x) }
    // Along the row of digits: the tightest frame around them, on the side nearest to the line between their middles.
    const wide = (d: THREE.Vector3) => { const q = w.set.map((v) => at3(v).dot(d)); return [Math.min(...q), Math.max(...q)] }, first = line.addScaledVector(w.face, -line.dot(w.face)).normalize().clone()
    line = snap(first.clone())
    if (Math.max(...line.toArray().map(Math.abs)) < 1) for (let k = -40; k <= 40; k++) { const d = first.clone().applyAxisAngle(w.face, THREE.MathUtils.degToRad(k)), [a0, a1] = wide(d), [b0, b1] = wide(d.clone().cross(w.face)), area = (a1 - a0) * (b1 - b0); if (area < least - 1e-9) { least = area; line = d } }
    const [lo, hi] = wide(line), own = (lo + hi) / 2, c = Math.abs(own - heart.dot(line)) < 0.005 ? heart.dot(line) : own // on a round bell: about the middle of the bell
    // On a dumbbell the digits are cut into the plate: there the whole thing turns over, it is the same on both sides.
    const deep = w.set.map((v) => at3(v).dot(w.face)), inlaid = Math.max(...deep) - Math.min(...deep) < 1e-4
    for (const v of inlaid ? Array.from({ length: P.length / 3 }, (_, v) => v) : w.set) {
      p.fromArray(P, 3 * v); p.addScaledVector(line, 2 * ((inlaid ? heart.dot(line) : c) - p.dot(line))).toArray(P, 3 * v)
      p.fromArray(N, 3 * v); p.addScaledVector(line, -2 * p.dot(line)).toArray(N, 3 * v)
    }
    if (inlaid) { for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]]; return }
  }
  for (let i = from; i < to; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]]
  plates(a, words, I.subarray(from, to))
}
function equipment(a: Asset<Header>) {
  turnNumbers(a)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(a.floats('positions'), 3))
  g.setAttribute('normal', new THREE.BufferAttribute(a.floats('normals'), 3))
  g.setIndex(new THREE.BufferAttribute(a.array('indices', Uint16Array), 1))
  let s = 0
  const dark = look === 'realistic'
  const m = a.header.colors.map((c, i) => {
    g.addGroup(s, a.header.counts[i], i)
    s += a.header.counts[i]
    const color = new THREE.Color(c), l = color.getHSL({ h: 0, s: 0, l: 0 }).l
    return new THREE.MeshStandardMaterial({ color, roughness: l > 0.6 ? 0.3 : 0.6, metalness: l > 0.6 ? 0.85 : 0.1, side: THREE.DoubleSide, envMapIntensity: dark ? 1.6 : 1 })
  })
  const mesh = new THREE.Mesh(g, m)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}
const STEEL = [0xd7dce0, 0xbdc4ca, 0xc8ced3]
/** Bands, cables, straps and simple pads: a cylinder, a box or a ball between two ends. */
function primitive([shape, width, deep, color]: number[]) {
  const g = shape === 0 ? new THREE.CylinderGeometry(0.5, 0.5, 1, 24) : shape === 1 ? new THREE.BoxGeometry() : new THREE.SphereGeometry(0.5, 24, 16)
  // Black cables disappear on the dark background: steel-grey there.
  if (look === 'realistic' && shape === 0 && width < 0.012 && color < 0x303030) color = 0xaeb6bf
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: STEEL.includes(color) ? 0.35 : 0.72 }))
  mesh.scale.set(width, 1, deep)
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}
const up = new THREE.Vector3(0, 1, 0), end0 = new THREE.Vector3(), end1 = new THREE.Vector3()
function stretch(mesh: THREE.Mesh, e: ArrayLike<number>, i: number) {
  end0.fromArray(e as number[], i); end1.fromArray(e as number[], i + 3)
  const long = end0.distanceTo(end1)
  mesh.visible = long > 0.0001
  if (!mesh.visible) return
  mesh.position.lerpVectors(end0, end1, 0.5)
  mesh.scale.y = long
  mesh.quaternion.setFromUnitVectors(up, end1.sub(end0).divideScalar(long))
}
function set(mesh: THREE.Object3D, a: ArrayLike<number>, i: number) {
  mesh.position.set(a[i], a[i + 1], a[i + 2])
  mesh.quaternion.set(a[i + 3], a[i + 4], a[i + 5], a[i + 6]).normalize()
}
/** A pool: see-through, so the body stays visible under it. */
function surface(height: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3.3), new THREE.MeshStandardMaterial({ color: 0x4aa3d8, roughness: 0.15, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }))
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = height
  mesh.renderOrder = 5
  return mesh
}
function drop(o: THREE.Object3D) {
  stand.remove(o)
  const x = o as THREE.Mesh
  x.geometry.dispose()
  for (const k of [x.material].flat()) k.dispose()
}
async function show(keepView = false) {
  const mine = ++ticket
  $('msg').textContent = say('Loading…')
  try {
    const clip = await grab(`clips/${now.id}-${sex}.bin`).then((r) => r.arrayBuffer()).then(readClip)
    const h = clip.header, rigid = h.rigid ?? [], pieces = h.pieces ?? [], names = [h.prop, h.stationary, ...pieces.map((p) => p[0]), ...rigid]
    const [rig, ...assets] = await Promise.all([pair(`bodies/${look}-${h.rig.slice(5).replace(/-male$/, '')}`), ...names.map((n) => (n ? pair(`equipment/${n}`) : null))])
    if (mine !== ticket) return
    gear.forEach(drop)
    if (fig) stand.remove(fig.mesh)
    fig?.geo.dispose()
    gear = []; held = []; moving = []
    const skin = new Skin(clip, rig), n = skin.weld.length, geo = new THREE.BufferGeometry()
    for (const [k, s] of [['position', 3], ['normal', 3], ['paint', 1], ['cavity', 1], ['beard', 1], ['share', 4], ['arm', 1], ['lift', 3], ['turned', 3]] as const) geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s))
    geo.setAttribute('uv', new THREE.BufferAttribute(rig.floats('uv'), 2))
    geo.setIndex(new THREE.BufferAttribute(skin.indices, 1))
    const cav = rig.array('cavity', Uint8Array), ca = geo.attributes.cavity.array as Float32Array
    const hairs = rig.array('beard', Uint8Array), ba = geo.attributes.beard.array as Float32Array
    skin.weld.forEach((v, i) => { ca[i] = cav[v] / 255; ba[i] = hairs[v] / 255 })
    let s = 0
    const groups = (rig.header as BodyHeader).groups
    // Soft hair ends: the same hair once more, see-through.
    groups.forEach(([g, c], i) => { geo.addGroup(s, c, i); if (g === 'hair') for (let k = 0; k <= (sex === 'female' ? 0 : SHELLS); k++) geo.addGroup(s, c, groups.length + k); s += c })
    if (!looks.has(look + sex)) looks.set(look + sex, [...groups.map(([g]) => bent(MATERIAL[g]())), ...(look === 'realistic' ? [bent(strands(new THREE.MeshStandardMaterial({ map: tex(own('hair.png')), color: 0x6e6660, roughness: 0.75, side: THREE.DoubleSide, transparent: true, depthWrite: false }))), ...Array.from({ length: SHELLS }, (_, k) => bent(strands(new THREE.MeshStandardMaterial({ map: tex(own('hair.png')), color: 0xffffff, roughness: 0.8, side: THREE.FrontSide }), k + 1)))] : [])])
    const mats = looks.get(look + sex)!
    const mesh = new THREE.Mesh(geo, mats)
    mesh.frustumCulled = false
    mesh.customDepthMaterial = depth
    const slot = new Uint8Array(n * 4)
    geo.setAttribute('slot', new THREE.BufferAttribute(slot, 4))
    const g = geo.attributes as Record<string, THREE.BufferAttribute>
    const fill = fillShoulders(skin, look === 'realistic' ? rig.header.joints : [], JOINT[sex].shoulder, JOINT[sex].elbow)
    skin.weld.forEach((v, i) => {
      for (let c = 0; c < 3; c++) { g.position.array[3 * i + c] = skin.rest[3 * v + c]; g.normal.array[3 * i + c] = skin.restNormals[3 * v + c]; g.lift.array[3 * i + c] = fill.lift[3 * v + c]; g.turned.array[3 * i + c] = fill.turn[3 * v + c] }
      for (let c = 0; c < 4; c++) { slot[4 * i + c] = skin.slots[4 * v + c]; g.share.array[4 * i + c] = skin.shares[4 * v + c] }
      g.arm.array[i] = skin.arm[v]
    })
    mesh.castShadow = mesh.receiveShadow = true
    if (look === 'realistic' && sex === 'male') {
      const at = groups.findIndex(([g]) => g === 'hair')
      if (at >= 0) {
        // the skin picture already shows where hair grows, with soft edges: the smooth cap stays hidden and real hair grows from the picture
        mats.forEach((m, i) => { if (m.userData.strands) m.visible = i === at }) // only its top stays, as the dark ground under the locks
        if (!locks) {
          const img = (await new THREE.TextureLoader().loadAsync('tex/skin.jpg')).image as HTMLImageElement, c = document.createElement('canvas'), K = 1024
          if (mine !== ticket) return
          c.width = c.height = K; const x = c.getContext('2d', { willReadFrequently: true })!; x.filter = 'blur(3px)'; x.drawImage(img, 0, 0, K, K)
          const px = x.getImageData(0, 0, K, K).data, uv = geo.attributes.uv.array, place = (v: number) => Math.min(K - 1, Math.max(0, Math.floor(v * K)))
          const dark = (i: number) => { const o = 4 * (place(1 - uv[2 * i + 1]) * K + place(uv[2 * i])); return 1 - THREE.MathUtils.smoothstep(px[o] * 0.3 + px[o + 1] * 0.5 + px[o + 2] * 0.2, 45, 105) }
          locks = [curls(geo, groups.slice(0, at).reduce((t, [, c]) => t + c, 0), groups[at][1], groups[0][1], dark), bent(curlLook())]
        }
        const top = new THREE.Mesh(...locks)
        top.frustumCulled = false; top.customDepthMaterial = depth; top.castShadow = top.receiveShadow = true
        mesh.add(top)
      }
    }
    stand.add(mesh)
    fig = { skin, rig, geo, mesh, fill }
    coat = null
    few = Uint32Array.from({ length: 1800 }, (_, i) => Math.floor((i * skin.rest.length) / 3 / 1800))
    few = Uint32Array.from([...few, ...now.muscles.flatMap((x) => Object.values((rig.header as BodyHeader).anchors[x.name] ?? {}).flat())])
    chosen.clear()
    kit = []; discs = []
    const add = (i: number, mesh: THREE.Mesh) => { kit.push({ name: names[i]!, asset: assets[i]!, mesh }); return mesh }
    if (assets[0]) {
      const m = equipment(assets[0])
      ;(skin.propJoints.length ? skin.propJoints : [null]).forEach((j, i) => { const o = i ? m.clone() : m; held.push([j, o]); gear.push(add(0, o)) })
    }
    if (assets[1]) gear.push(add(1, equipment(assets[1])))
    pieces.forEach((p, i) => { const m = add(2 + i, equipment(assets[2 + i]!)); set(m, p as unknown as number[], 1); gear.push(m) })
    turning = rigid.map((_, i) => add(2 + pieces.length + i, equipment(assets[2 + pieces.length + i]!)))
    for (const p of h.parts ?? []) { const m = primitive(p); gear.push(m); if (isDisc(p)) discs.push(m); if (p.length === 4) moving.push(m); else stretch(m, p, 4) }
    gear.push(...turning)
    if (h.water) gear.push(surface(h.water))
    pool_ = Boolean(h.water)
    if (gear.length) stand.add(...gear)
    clipCam = h.camera
    $<HTMLInputElement>('time').max = String(skin.frames - 1)
    if (!keepView) { clock = 0; focus = ''; fault = null; mix = 0 }
    clock %= skin.frames
    draw(); writeName(kit, discs, now.id, sex, stand, flip(new THREE.Vector3(...(h.camera.from as [number, number, number])))); paint(); panel(); labels()
    if (!keepView) view('reset', true)
    else if (fault) aim()
    $('msg').textContent = ''
  } catch (e) { $('msg').textContent = say('Could not load this exercise.'); throw e }
}
function draw() {
  if (!fig) return
  const { skin } = fig
  let m = mix * mix * (3 - 2 * mix)
  const cap = fault?.cap?.[sex] // the floor stops a wrong form
  if (cap) { const x = Math.min(1, Math.max(0, skin.progress(Math.floor(clock) % skin.frames))) * (cap.length - 1), i = Math.min(Math.floor(x), cap.length - 2); m *= cap[i] + (x - i) * (cap[i + 1] - cap[i]) }
  skin.pose(Math.floor(clock) % skin.frames, fault && m > 0 ? (m < 1 ? { good: 1 - m, [fault.id]: m } : { [fault.id]: 1 }) : { good: 1 })
  pose.uM.value.set(skin.mats); pose.uR.value.set(skin.real); pose.uD.value.set(skin.dual); pose.uLift.value.set(...fig.fill.amount())
  skin.locate(few)
  moving.forEach((m, i) => stretch(m, skin.ends, 6 * i))
  turning.forEach((m, i) => set(m, skin.places, 7 * i))
  for (const [j, o] of held) j === null ? o.position.copy(skin.bar) : skin.hold(j, o.position, o.quaternion)
}
/** Where a fault shows: points on the resting body, man and woman (sideways, up, forward), and how far the colour goes. */
const JOINT: Record<Sex, Record<string, number[]>> = {
  male: { knee: [0.126, 0.53, -0.045], elbow: [0.295, 1.167, -0.058], wrist: [0.386, 0.946, -0.007], shoulder: [0.185, 1.44, -0.05], hip: [0.105, 0.94, -0.015], ankle: [0.145, 0.07, -0.02], waist: [0.03, 1.08, -0.02], ribs: [0.05, 1.28, -0.03], neck: [0, 1.53, -0.05] },
  female: { knee: [0.089, 0.505, -0.038], elbow: [0.226, 1.105, -0.06], wrist: [0.315, 0.925, 0], shoulder: [0.135, 1.37, -0.065], hip: [0.095, 0.885, -0.02], ankle: [0.105, 0.066, -0.015], waist: [0.03, 1.015, -0.015], ribs: [0.04, 1.2, -0.03], neck: [0, 1.44, -0.065] },
}
const REGION: Record<string, [string[], number, number]> = { knees: [['knee'], 0.08, 0.17], elbows: [['elbow'], 0.06, 0.14], wrists: [['wrist'], 0.055, 0.14], shoulders: [['shoulder'], 0.09, 0.18], hips: [['hip'], 0.12, 0.22], feet: [['ankle'], 0.12, 0.2], arms: [['elbow', 'wrist'], 0.07, 0.17], back: [['waist', 'ribs'], 0.16, 0.25], torso: [['waist', 'ribs'], 0.16, 0.26], chest: [['ribs'], 0.15, 0.24], neck: [['neck'], 0.08, 0.15] }
const LIMB = new Set(['elbows', 'wrists', 'arms'])
function mark(region: string) {
  const { skin } = fig!, [names, near, far] = REGION[region], n = skin.rest.length / 3, w = new Float32Array(n), J = fig!.rig.header.joints
  for (let i = 0; i < n; i++) {
    const x = Math.abs(skin.rest[3 * i]), y = skin.rest[3 * i + 1], z = skin.rest[3 * i + 2]
    if (LIMB.has(region) !== /^(upper|fore|grip)/.test(J[skin.slots[4 * i]]) && region !== 'shoulders') continue
    let d = 9
    for (const k of names) { const c = JOINT[sex][k]; d = Math.min(d, Math.hypot(x - c[0], y - c[1], z - c[2])) }
    let a = 1 - THREE.MathUtils.smoothstep(d, near, far)
    if (region === 'back') a *= 1 - THREE.MathUtils.smoothstep(z, -0.05, 0.02), a *= THREE.MathUtils.smoothstep(y, JOINT[sex].hip[1], JOINT[sex].hip[1] + 0.1)
    if (region === 'chest') a *= THREE.MathUtils.smoothstep(z, 0, 0.05)
    w[i] = a
  }
  return w
}
function paint() {
  if (!fig) return
  const calm = lesson && !fault && !lit && !red // a lesson shows the working muscles only when it speaks about them
  for (const p of paints) { p.tint.set(fault ? (wrong ? 0xff2a1a : 0x18b45c) : lit ? 0x1f86ff : p.color); p.strength.value = calm ? 0 : fault || lit ? Math.max(p.most, 0.8) : p.most }
  if (fault || lit) {
    const w = mark(fault ? fault.region : lit), out = fig.geo.attributes.paint.array as Float32Array
    fig.skin.weld.forEach((v, i) => (out[i] = w[v]))
    fig.geo.attributes.paint.needsUpdate = true
    return
  }
  const { skin, rig, geo } = fig, H = rig.header as BodyHeader, masks = rig.array('masks', Uint8Array), nv = masks.length / H.muscles.length, w = new Float32Array(nv)
  for (const m of now.muscles) {
    const k = H.muscles.indexOf(m.name), a = focus ? (focus === m.name ? 1 : 0.0) : 0.3 + 0.7 * m.share
    if (k >= 0 && a) for (let i = 0; i < nv; i++) w[i] = Math.max(w[i], (masks[k * nv + i] / 255) * a)
  }
  const out = geo.attributes.paint.array as Float32Array
  skin.weld.forEach((v, i) => (out[i] = w[v]))
  geo.attributes.paint.needsUpdate = true
}
const press = (id: string, v: string) => $(id).querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)))
function panel() {
  $('muscles').replaceChildren(...now.muscles.map((m) => {
    const b = document.createElement('button')
    b.className = 'mus'
    b.dataset.v = m.name
    b.setAttribute('aria-pressed', String(focus === m.name))
    b.innerHTML = `<b>${say(m.name)}</b><span>${LATIN[m.name] ?? ''}</span><i style="--w:${Math.round(m.share * 100)}%"></i>`
    b.onclick = () => pick(m.name)
    return b
  }))
  $('faults').replaceChildren(...now.wrong.map((f) => {
    const b = document.createElement('button')
    b.className = 'bad'
    b.dataset.v = f.id
    b.setAttribute('aria-pressed', String(fault?.id === f.id))
    b.append(el('span', say(f.label)), sign('back'))
    b.onclick = () => spoil(f)
    return b
  }))
  card()
  press('look', look)
  press('sex', sex)
  $('current').textContent = now.name
  document.title = now.name
  tell()
}
// ---- the language: English is in the page, the others come from public/guide/<language>/ui.json (English text -> that language)
// The ten languages with the most speakers. The long guides exist in English and Bangla so far, the voice in English.
const LANGS = { en: 'English', zh: '中文', hi: 'हिन्दी', es: 'Español', ar: 'العربية', fr: 'Français', bn: 'বাংলা', pt: 'Português', ru: 'Русский', id: 'Bahasa Indonesia' }
type Lang = keyof typeof LANGS
const GUIDES: Lang[] = ['en', 'bn']
let lang: Lang = 'en', words: Record<string, string> = {}
const say = (s: string) => (lang === 'en' ? s : words[s] ?? s)
const rtl = () => lang === 'ar'
const fixed: [Text, string][] = []
/** The texts that stand in index.html, once, before anything else is written into it. */
function collect() {
  for (const box of document.querySelectorAll('header, footer, #panel, #picker')) {
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
    while (walk.nextNode()) { const t = walk.currentNode as Text; if (/[A-Za-z]{3}/.test(t.data) && !t.parentElement!.closest('#lang, #current, #text, #count, #teach')) fixed.push([t, t.data]) }
  }
}
async function speak(l: Lang) {
  if (l !== 'en') { try { words = await grab(`guide/${l}/ui.json`).then((r) => r.json()) } catch { return } }
  lang = l
  document.documentElement.lang = l
  document.documentElement.dir = rtl() ? 'rtl' : 'ltr'
  $('text').dir = GUIDES.includes(l) ? '' : 'ltr' // an English guide on an Arabic page
  for (const [t, s] of fixed) { const x = s.trim(); t.data = s.replace(x, say(x)) }
  find.placeholder = say('Search exercises')
  $<HTMLSelectElement>('lang').value = l
}
const sign = (name: string) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', `#i-${name}`); s.append(u); return s }
// ---- the big word behind the body: the name of the exercise, "Wrong" or "Correct", or the number of the rep
const NUMBER: Record<string, number> = Object.fromEntries([['one', 'এক'], ['two', 'দুই'], ['three', 'তিন'], ['four', 'চার'], ['five', 'পাঁচ'], ['six', 'ছয়'], ['seven', 'সাত'], ['eight', 'আট']].flatMap((w, i) => w.map((x) => [x, i + 1])))
/** The rep that is done now: the next number the voice will say in the part that is done together. */
function rep() {
  const C = lesson!.cues, go = C.findIndex((c) => /^(Now (do|hold)|এবার আমার সঙ্গে)/.test(c.text))
  if (go < 0 || line <= go || line >= C.length - 1) return 0
  for (let i = line; i < C.length - 1; i++) { const w = C[i].text.toLowerCase().replace(/[.,।!?]+$/, '').split(/[\s.,।]+/).pop()!; if (NUMBER[w]) return NUMBER[w] }
  return 0
}
let told = ''
function tell() {
  const box = $('word'), n = lesson && !fault ? rep() : 0
  const kind = fault ? (wrong ? 'wrong' : 'good') : lesson ? 'count' : 'name', text = fault ? say(wrong ? 'Wrong' : 'Correct') : lesson ? (n ? n.toLocaleString(lang) : '') : now?.name ?? ''
  const w = canvas.clientWidth * across * 0.95, h = small() && pane ? canvas.clientHeight / 2 - 100 : (canvas.clientHeight - (small() ? 264 : 186)) * (small() ? 0.8 : 0.94) // without header and footer, see #word in style.css
  const key = [kind, text, across, Math.round(w), Math.round(h)].join()
  if (key === told) return
  const fresh = !told.startsWith([kind, text].join())
  told = key
  box.dataset.v = kind
  const lines_ = text ? stack(text.toLocaleUpperCase('en'), w, h, kind !== 'name') : []
  if (!fresh && box.children.length === lines_.length) { lines_.forEach((l, i) => Object.assign((box.children[i] as HTMLElement).style, l.css)); return }
  box.replaceChildren(...lines_.map((l) => { const s = el('span', l.text); Object.assign(s.style, l.css); return s }))
}
const rule = document.createElement('span'), pen = document.createElement('canvas').getContext('2d')!
rule.style.cssText = 'position:fixed;left:0;top:-999px;visibility:hidden;white-space:nowrap;font-weight:800;font-size:100px'
rule.className = 'giant'
/** Breaks a name into the lines that let it be largest, then makes every line as wide as the box: the letters themselves become wider or narrower. */
function stack(text: string, w: number, h: number, ink = false) {
  const parts = text.split(' '), size = (t: string, wide: number) => { rule.style.fontStretch = `${wide}%`; rule.textContent = t; return rule.getBoundingClientRect().width / 100 }
  document.body.append(rule)
  const known = new Map<string, number>(), slim = (a: number, b: number) => { const k = `${a} ${b}`; if (!known.has(k)) known.set(k, size(parts.slice(a, b).join(' '), 75)); return known.get(k)! }
  // Bangla, Hindi and Arabic letters reach far above and below the line: measure them and move them to the middle.
  let row = 0.77, up = 0
  if (ink) {
    pen.font = `800 100px ${getComputedStyle(document.body).fontFamily}`
    const m = pen.measureText(text)
    row = Math.max(0.77, (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / 100)
    up = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent - m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / 200
  }
  let best = { px: 0, cut: [] as number[] }
  const tryCuts = (cut: number[]) => {
    const all = [0, ...cut, parts.length], most = Math.max(...all.slice(1).map((b, i) => slim(all[i], b))), px = Math.min(w / most, h / (row * (all.length - 1)))
    if (px > best.px * 1.02) best = { px, cut: all }
    if (cut.length < 3) for (let k = (cut.at(-1) ?? 0) + 1; k < parts.length; k++) tryCuts([...cut, k])
  }
  tryCuts([])
  const out = best.cut.slice(1).map((b, i) => {
    const t = parts.slice(best.cut[i], b).join(' '), a75 = size(t, 75) * best.px, a100 = size(t, 100) * best.px, a125 = size(t, 125) * best.px
    const wide = w >= a125 ? 125 : w >= a100 ? 100 + (25 * (w - a100)) / (a125 - a100) : 75 + (25 * Math.max(0, w - a75)) / (a100 - a75)
    return { text: t, css: { fontSize: `${best.px.toFixed(1)}px`, fontStretch: `${wide.toFixed(1)}%`, marginTop: `${(2 * up).toFixed(3)}em` } }
  })
  rule.remove()
  return out
}
void document.fonts.load('800 100px Anek').then(() => { told = ''; if (now) tell() })
// ---- the written guide
let pane: Pane = ''
let guide: Guide | null = null, close_ = false, held_ = '' // close_: the camera is at the hands
const texts = new Map<string, Promise<Guide>>()
const el = (tag: string, text: string, cls = '') => { const e = document.createElement(tag); e.textContent = text; e.className = cls; return e }
async function read() {
  const id = now.id, l = lang, key = l + id, same = () => id === now.id && l === lang
  guide = null
  const load = (l: Lang) => grab(`guide/${l}/${id}.json`).then((r) => r.json() as Promise<Guide>)
  // A guide that is not translated yet is shown in English.
  if (!texts.has(key)) texts.set(key, load(GUIDES.includes(l) ? l : 'en').catch((e) => { texts.delete(key); if (l === 'en') throw e; return load('en') }))
  try { const g = await texts.get(key)!; if (same()) guide = g } catch { texts.delete(key) }
  if (!same()) return
  write()
}
function write() {
  const hands = Boolean(guide?.grip)
  $('hands').hidden = !hands
  const g = guide, out: HTMLElement[] = []
  if (!g) { $('text').replaceChildren(el('p', say('There is no guide for this exercise yet.'))); return }
  const part = (title: string, ...x: HTMLElement[]) => { const s = document.createElement('section'); s.append(el('h3', say(title)), ...x); out.push(s) }
  const list = (tag: string, x: string[]) => { const l = document.createElement(tag); l.append(...x.map((t) => el('li', t))); return l }
  const pair_ = (name: string, text: string) => { const p = el('p', ''); p.append(el('b', say(name) + ' '), text); return p }
  if (g.grip) {
    const b = el('button', say('Show the hands'), 'look') as HTMLButtonElement
    b.onclick = hand
    part(g.hold, el('p', g.grip.how), pair_('Pressure:', g.grip.press), pair_('Wrist:', g.grip.wrist), b)
  }
  part('Get ready', list('ul', g.setup))
  part('Do the rep', list('ol', g.steps))
  part('Where to push', el('p', g.force), el('p', say('Blue arrows show the direction while it moves.'), 'hint'))
  part('Feel it here', el('p', g.feel))
  part('Breathing', el('p', g.breath))
  part('Speed', el('p', g.tempo))
  part('Stay safe', el('p', g.safety))
  $('text').replaceChildren(...out)
}
/** The direction nearest to d from which no plate or machine hides the hand at m, and that does not look through the body (out: away from it). */
const sight = new THREE.Raycaster()
function clear(m: THREE.Vector3, d: THREE.Vector3, out: THREE.Vector3, far: number) {
  let best = d, most = -1
  scene.updateMatrixWorld()
  for (const deg of [0, 25, -25, 50, -50, 75, -75, 100, -100, 130, -130]) for (const up of [0, 0.35]) {
    const t = d.clone().applyAxisAngle(UP, THREE.MathUtils.degToRad(deg)); t.y += up; t.normalize()
    if (out.lengthSq() > 0.5 && t.dot(out) < -0.2) continue
    const from = m.clone().addScaledVector(t, far), side = new THREE.Vector3().crossVectors(t, UP).normalize()
    let seen = 0
    for (const [a, b] of [[0, 0], [0.14, 0], [-0.14, 0], [0, 0.12], [0, -0.12]]) {
      const to = m.clone().addScaledVector(side, a); to.y += b
      const ray = to.sub(from), len = ray.length()
      sight.set(from, ray.normalize()); sight.near = 0; sight.far = len - 0.09 // what the hand holds is no obstacle
      if (!sight.intersectObjects(gear, true).length) seen++
    }
    if (seen > most) { most = seen; best = t }
    if (seen === 5) return t
  }
  return best
}
/** The camera goes to the hand that is easier to see, or back. */
function hand() {
  if (fault) correct()
  if (close_) { view('reset'); return }
  const [a, b] = ['gripL', 'gripR'].map((n) => joint(n)!), m = [a, b].sort((x, y) => x.distanceTo(camera.position) - y.distanceTo(camera.position))[0], d = camera.position.clone().sub(controls.target)
  const out = m.clone().sub(a.clone().add(b).multiplyScalar(0.5)); out.y = 0
  d.normalize().add(out.lengthSq() > 1e-4 ? out.normalize().multiplyScalar(0.7) : out); d.y = THREE.MathUtils.clamp(d.y, 0.1, 0.6)
  const far = camera.aspect < 0.8 ? 0.95 : 0.72
  fly(m.clone().addScaledVector(clear(m, d.normalize(), out, far), far), m)
  close_ = true
  held_ = m === a ? 'gripL' : 'gripR'
  $('hands').setAttribute('aria-pressed', 'true')
}
function joint(name: string) {
  const i = fig ? fig.rig.header.joints.indexOf(name) : -1
  if (i < 0) return null
  fig!.skin.hold(i, seen_, turn_)
  return flip(seen_.clone())
}
const seen_ = new THREE.Vector3(), turn_ = new THREE.Quaternion()
// Arrows: which way hands and feet push during the hard part.
const BLUE = new THREE.MeshBasicMaterial({ color: 0x2f8dff, depthTest: false, transparent: true, opacity: 0.92 })
const arrows = ['gripL', 'gripR', 'footL', 'footR'].map((j) => {
  const g = new THREE.Group(), shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.16, 16), BLUE), tip = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.07, 24), BLUE)
  shaft.position.y = 0.08; tip.position.y = 0.195
  shaft.renderOrder = tip.renderOrder = 9
  g.add(shaft, tip); g.visible = false; scene.add(g)
  return { j, g }
})
// How hands and feet move in the clip, one place for every second frame (the feet seen from the hips). A foot that is lifted presses on nothing.
type Four<T> = [T, T, T, T]
interface Moves { low: Four<number>; still: [boolean[], boolean[]]; at: Four<THREE.Vector3[]> }
const moves = new WeakMap<object, Moves>()
function movesOf() {
  let l = moves.get(fig!.skin)
  if (!l) {
    const at: Four<THREE.Vector3[]> = [[], [], [], []], feet: [THREE.Vector3[], THREE.Vector3[]] = [[], []]
    for (let k = 0; k < fig!.skin.frames; k += 2) {
      fig!.skin.pose(k)
      const hip = spotOf('pelvis', new THREE.Vector3(0, 0.95, 0)), f = [foot('footL'), foot('footR')]
      at[0].push(joint('gripL')!.clone()); at[1].push(joint('gripR')!.clone())
      f.forEach((p, n) => { feet[n as 0 | 1].push(p); at[n + 2].push(p.clone().sub(hip)) })
    }
    const still = (w: THREE.Vector3[]) => w.map((p, k) => p.distanceTo(w[Math.max(0, k - 1)]) < 0.012 && p.distanceTo(w[Math.min(w.length - 1, k + 1)]) < 0.012), min = (w: THREE.Vector3[]) => Math.min(...w.map((p) => p.y))
    l = { low: [min(at[0]), min(at[1]), min(feet[0]), min(feet[1])], still: [still(feet[0]), still(feet[1])], at }
    moves.set(fig!.skin, l)
    fig!.skin.pose(Math.floor(clock) % fig!.skin.frames)
  }
  return l
}
/** The way a hand or foot goes just now (metres in four frames). The clips are loops. */
function going(w: THREE.Vector3[]) {
  const n = w.length, k = Math.floor(clock / 2) % n
  return w[(k + 1) % n].clone().sub(w[(k - 1 + n) % n])
}
// Which hands and feet get an arrow (src/oneside.json).
// hands, feet: only this side works ('top': the foot that stands higher, 'front': the foot in front).
// moving: 'only' = an arrow only while the hand or foot goes that way (running, swimming), 'follow' = the arrow turns with the movement (one hand pushes, the other pulls).
// floor: hands that press on the floor, no arrow while a hand is lifted.
const ONE = oneside as { hands: Record<string, string>; feet: Record<string, string>; moving: Record<string, string>; floor: string[] }
function point() {
  const show = (lesson ? pushing : pane === 'guide') && !fault && guide && fig
  for (const a of arrows) a.g.visible = false
  if (!show) return
  const { low, still, at: ways } = movesOf(), moving = ONE.moving[now.id], floor = ONE.floor.includes(now.id), oneHand = ONE.hands[now.id], at = (n: string) => joint(n)!, L = at('gripL'), R = at('gripR'), fl = foot('footL'), fr = foot('footR'), mid = fl.clone().add(fr).multiplyScalar(0.5), chest = torso(), front = facingWay()
  const pick = ONE.feet[now.id], ahead = fl.clone().sub(fr).dot(front)
  const oneFoot = pick === 'top' ? (Math.abs(fl.y - fr.y) < 0.1 ? '' : fl.y > fr.y ? 'L' : 'R') : pick === 'front' ? (Math.abs(ahead) < 0.15 ? 'none' : ahead > 0 ? 'L' : 'R') : pick
  for (const { j, g } of arrows) {
    const isHand = j.startsWith('grip'), way = isHand ? guide!.hands_force : guide!.feet_force, p = j === 'gripL' ? L : j === 'gripR' ? R : j === 'footL' ? fl : fr
    const side = j.endsWith('L') ? 0 : 1, only = isHand ? oneHand : oneFoot
    if (way === 'none' || (only && !j.endsWith(only))) continue
    if (!isHand && way === 'down' && p.y > low[side + 2] + (only ? 0.15 : 0.12) && !(pick && still[side][Math.floor(clock / 2) % still[side].length])) continue
    if (isHand && floor && p.y > low[side] + 0.08) continue
    const d = new THREE.Vector3(), across = new THREE.Vector3().crossVectors(up, front).normalize().multiplyScalar(j.endsWith('L') ? 1 : -1)
    if (way === 'up') d.set(0, 1, 0)
    else if (way === 'down') d.set(0, -1, 0)
    else if (way === 'forward') d.copy(front)
    else if (way === 'back') d.copy(front).negate()
    else if (way === 'outwards') d.copy(across)
    else if (way === 'inwards') d.copy(across).negate()
    else { d.copy(isHand ? chest : mid).sub(p); if (way === 'away_from_body') d.negate(); if (d.lengthSq() < 1e-6) continue }
    if (moving && (isHand || way !== 'down')) {
      const v = going(ways[isHand ? side : side + 2])
      if (moving === 'follow') { if (v.length() < 0.015) continue; d.copy(v) } else if (v.dot(d.normalize()) < 0.01) continue
    }
    g.quaternion.setFromUnitVectors(up, d.normalize())
    // Down into the floor would be invisible: the arrow ends at the foot or hand instead.
    g.position.copy(p).addScaledVector(d, way === 'down' && p.y < 0.35 ? (close_ ? -0.13 : -0.25) : 0.05)
    g.scale.setScalar(close_ ? 0.45 : 1)
    g.visible = true
  }
}
const spotOf = (name: string, rest: THREE.Vector3) => { const i = fig!.rig.header.joints.indexOf(name), m = fig!.skin.mats; return flip(rest.applyMatrix4(new THREE.Matrix4().fromArray(m, 16 * i))) }
const foot = (name: string) => { const c = JOINT[sex].ankle; return spotOf(name, new THREE.Vector3(c[0] * (name.endsWith('L') ? -1 : 1), c[1] - 0.03, c[2] + 0.06)) }
const torso = () => spotOf('chest', new THREE.Vector3(...(JOINT[sex].ribs as [number, number, number])).setX(0))
/** Where the chest looks, level with the floor. For a lying body: where the head points away from. */
function facingWay() {
  const i = fig!.rig.header.joints.indexOf('chest'), m = new THREE.Matrix4().fromArray(fig!.skin.mats, 16 * i), d = new THREE.Vector3(0, 0, 1).transformDirection(m)
  if (Math.abs(d.y) > 0.8) d.set(0, d.y > 0 ? -1 : 1, 0).transformDirection(m)
  flip(d).y = 0
  return d.lengthSq() > 1e-6 ? d.normalize() : d.set(0, 0, 1)
}
function card() {
  write()
  $('fault').hidden = !fault || Boolean(lesson)
  $('every').hidden = !$('fault').hidden
  tell()
  if (!fault) return
  $('what').textContent = say(fault.label)
  $('fix').textContent = say(fault.fix)
  press('form', wrong ? 'wrong' : 'good')
}
/** Look at the part that goes wrong, from the side where it shows best. */
function aim(jump = false) {
  const g = fig?.skin.clip.header.guides?.[fault!.id]
  if (!g) return
  const target = place3(g.center), f = clipCam
  let high = g.height * 1.2
  if (!lesson && f) { // the whole movement plays: head and feet stay in the picture
    const top = Math.max(g.center[1] + g.height / 2, f.center[1] + f.height / 2), low = Math.min(g.center[1] - g.height / 2, f.center[1] - f.height / 2)
    target.y = (top + low) / 2 - (small() ? 0 : 0.03 * (top - low)); high = (top - low) * 1.14
  }
  const tall = Math.max(high / free, (g.width * 1.35) / camera.aspect / across)
  fly(target.clone().addScaledVector(place3(g.from).normalize(), tall / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))), target, jump)
}
/** Shows a wrong form. */
function spoil(f: Fault) {
  if (!lesson) open('faults')
  focus = ''; fault = f; wrong = true; mix = 0
  playing = true; icon()
  paint(); press('muscles', ''); card(); aim()
}
/** Back to the exercise as it should be. */
function correct() { fault = null; mix = 0; stale = -1; paint(); card(); view('reset') }
function pick(name: string) {
  close_ = false
  if (fault) { fault = null; mix = 0; stale = -1; card() }
  if (!lesson) open('muscles')
  focus = focus === name ? '' : name
  chosen.clear()
  paint(); press('muscles', focus)
  focus ? zoom() : view('reset')
}
// ---- camera
let move: { t: number; p0: THREE.Vector3; g0: THREE.Vector3; p1: THREE.Vector3; g1: THREE.Vector3 } | null = null
function fly(p1: THREE.Vector3, g1: THREE.Vector3, jump = false) {
  if (jump || matchMedia('(prefers-reduced-motion: reduce)').matches) { camera.position.copy(p1); controls.target.copy(g1); controls.update(); move = null } else move = { t: 0, p0: camera.position.clone(), g0: controls.target.clone(), p1, g1 }
}
const small = () => canvas.clientWidth <= 760
let touched = false // the user has chosen a view: it stays until the next exercise or Reset
const DIR: Record<string, [number, number, number]> = { front: [0, 0.06, 1], back: [0, 0.06, -1], left: [1, 0.06, 0.0], right: [-1, 0.06, 0.0], top: [0, 1, 0.02] }
function view(name: string, jump = false) {
  close_ = false
  $('hands').setAttribute('aria-pressed', 'false')
  touched = name !== 'reset'
  if (name === 'reset' && fault) return aim(jump)
  if (name === 'reset' && focus) { focus = ''; paint(); press('muscles', '') }
  const f = clipCam, target = focus ? spot(focus)!.p : place3(f.center).add(new THREE.Vector3(0, name === 'top' || free < 1 ? 0 : (small() ? -0.1 : -0.035) * f.height, 0))
  const d = (DIR[name] ? new THREE.Vector3(...DIR[name]) : place3(f.from)).normalize()
  const tall = focus ? 0.75 : Math.min(Math.max((f.height * (free < 1 ? 1.12 : small() ? 1.42 : 1.16)) / free, (f.width * (small() ? 1.14 : 1.5)) / camera.aspect / across), small() ? 8.9 : 4.49) // not further away than 9 m (phone: 18)
  fly(target.clone().addScaledVector(d, tall / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))), target, jump)
}
const chosen = new Map<string, number>()
const vert = (i: number) => ({ p: place3(fig!.skin.points, 3 * i), n: place3(fig!.skin.normals, 3 * i) })
const facing = (s: { p: THREE.Vector3; n: THREE.Vector3 }) => s.n.dot(camera.position.clone().sub(s.p).normalize())
/** The marker of a muscle. It stays on one place until that place turns away or is covered. */
function spot(name: string, search = false) {
  if (!fig) return null
  const a = (fig.rig.header as BodyHeader).anchors[name]
  if (!a) return null
  const all = Object.values(a)
  if (!chosen.has(name)) chosen.set(name, all.map((l) => l[0]).sort((x, y) => facing(vert(y)) - facing(vert(x)))[0])
  let s = vert(chosen.get(name)!)
  if (search && (facing(s) < 0.4 || hidden(s.p))) {
    const free = all.flatMap((l) => l.map((i, k) => ({ i, k, s: vert(i) }))).filter((c) => facing(c.s) > 0.5 && !hidden(c.s.p)).sort((x, y) => facing(y.s) - 0.05 * y.k - facing(x.s) + 0.05 * x.k)
    if (!free.length) return null
    chosen.set(name, free[0].i)
    s = free[0].s
  }
  return s
}
function zoom() {
  const s = spot(focus)
  if (!s) return
  const d = s.n.clone(); d.y = THREE.MathUtils.clamp(d.y, -0.15, 0.45) + 0.12
  d.normalize()
  fly(s.p.clone().addScaledVector(d, (camera.aspect < 0.8 ? 1.7 : 1.1) / free), s.p)
}
controls.addEventListener('start', () => { move = null; touched = true })
// ---- names on the body
let tags: { name: string; el: HTMLButtonElement; line: SVGLineElement; dot: SVGCircleElement; off?: boolean }[] = []
function labels() {
  const svg = document.getElementById('lines')!
  svg.replaceChildren()
  tick = 0
  tags = now.muscles.map((m) => {
    const el = document.createElement('button')
    el.className = 'lab'
    el.innerHTML = `${say(m.name)}<small>${LATIN[m.name] ?? ''}</small>`
    el.onclick = () => pick(m.name)
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line'), dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    dot.setAttribute('r', '3.5')
    svg.append(line, dot)
    return { name: m.name, el, line, dot }
  })
  $('labels').replaceChildren(...tags.map((t) => t.el))
}
/** True when an arm or another part of the body stands in front of the spot. */
function hidden(p: THREE.Vector3) {
  const v = fig!.skin.points, c = camera.position, dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z, far = Math.hypot(dx, dy, dz)
  for (let k = 0; k < 1800; k++) {
    const i = 3 * few[k], x = -v[i] - c.x, y = v[i + 1] - c.y, z = v[i + 2] - c.z, along = (x * dx + y * dy + z * dz) / far
    if (along < far - 0.06 && along > 0 && x * x + y * y + z * z - along * along < 0.0016) return true
  }
  return false
}
const seen = new THREE.Vector3()
function place() {
  const W = canvas.clientWidth, H = canvas.clientHeight, on = $<HTMLInputElement>('names').checked || pane === 'muscles' || Boolean(lesson), cover = goal.x ? $('panel').offsetWidth : 0, fromL = goal.x < 0 ? cover : 0, toR = W - (goal.x > 0 ? cover : 0), mid_ = (fromL + toR) / 2, side: Record<string, { t: (typeof tags)[0]; x: number; y: number }[]> = { l: [], r: [] }
  const mid = seen.copy(controls.target).project(camera).x
  tick++
  tags.forEach((t, i) => {
    if (!focus && (tick < 3 || tick % Math.max(4, tags.length) === i)) t.off = !spot(t.name, true)
    const s = on && !fault && !close_ && (!lesson || red) && (focus ? focus === t.name : !t.off) ? spot(t.name) : null
    const vis = Boolean(s)
    t.el.hidden = !vis
    t.line.style.display = t.dot.style.display = vis ? '' : 'none'
    if (!s) return
    const v = s.p.project(camera)
    side[v.x < mid ? 'l' : 'r'].push({ t, x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H })
  })
  const reach = Math.min((toR - fromL) * 0.3, H * 0.27)
  for (const k of ['l', 'r'] as const) {
    let last = -1e9
    for (const { t, x, y } of side[k].sort((a, b) => a.y - b.y)) {
      const w = t.el.offsetWidth, h = t.el.offsetHeight, ex = k === 'l' ? Math.max(fromL + 8 + w, Math.min(x - 40, mid_ - reach)) : Math.min(toR - 8 - w, Math.max(x + 40, mid_ + reach)), ey = Math.max(y, last + h + 4)
      last = ey
      t.el.className = 'lab ' + k
      t.el.style.transform = `translate(${k === 'l' ? ex - w : ex}px,${ey - h / 2}px)`
      for (const [a, n] of Object.entries({ x1: x, y1: y, x2: ex, y2: ey })) t.line.setAttribute(a, String(n))
      t.dot.setAttribute('cx', String(x)); t.dot.setAttribute('cy', String(y))
    }
  }
}
// ---- the spoken lesson: the voice leads, body and camera follow (public/lesson/<language>/<id>.json + .mp3, made by ../lesson)
interface Cue { t: number; text: string; shot: string; at: 'loop' | [number, number]; glow?: string; wrong?: string; right?: string; muscles?: number; arrows?: number }
interface Lesson { id: string; seconds: number; cues: Cue[] }
const voice = new Audio()
voice.preservesPitch = true
let lesson: Lesson | null = null, taught: string[] = [], line = -1, lit = '', red = false, pushing = false, aimAt: string[] = []
let bangla: string[] = []
/** The language the lesson is spoken in: Bangla on the Bangla page when that lesson exists, else English. */
const tongue = (): Lang => (lang === 'bn' && bangla.includes(now.id) ? 'bn' : 'en')
function offer() { const b = $('teach'); b.hidden = !taught.includes(now.id); $('learn').textContent = say('Teach me'); $('voice').textContent = tongue() === lang ? '' : LANGS[tongue()] } // the voice is not there in every language: then its language is on the button
async function start() {
  const id = now.id, t = tongue(), l = (await grab(`lesson/${t}/${id}.json`).then((r) => r.json())) as Lesson
  if (id !== now.id || t !== tongue()) return
  if (fault) correct()
  $('msg').textContent = ''; focus = ''; close_ = false; lesson = l; line = -1; open('')
  voice.src = `${base}lesson/${t}/${id}.mp3`
  voice.playbackRate = speed
  $('steps').replaceChildren(...l.cues.map((c, i) => { const b = el('button', '') as HTMLButtonElement; b.style.flexGrow = String((l.cues[i + 1]?.t ?? l.seconds) - c.t); b.title = c.text; b.setAttribute('aria-label', c.text); b.onclick = () => { voice.currentTime = c.t + 0.01; void voice.play() }; return b }))
  const time = $<HTMLInputElement>('time'); time.max = String(Math.round(l.seconds * 100)); time.setAttribute('aria-label', 'Lesson time')
  document.body.dataset.lesson = 'on'; $('lesson').hidden = false
  write(); lift(); teach()
  await voice.play().catch(() => {})
}
function leave() {
  if (!lesson) return
  voice.pause()
  lesson = null; lit = ''; red = pushing = false; aimAt = []; fault = null; mix = 0; stale = -1
  document.body.dataset.lesson = ''; $('lesson').hidden = true
  const time = $<HTMLInputElement>('time'); time.setAttribute('aria-label', 'Frame')
  if (fig) { time.max = String(fig.skin.frames - 1); clock %= fig.skin.frames }
  lift(); playing = true; icon(); paint(); card(); view('reset')
}
voice.onplay = voice.onpause = () => { if (lesson) { playing = !voice.paused; icon() } }
/** Panel and words cover a part of the picture: the middle of the free part becomes the middle of the scene. free, across: how much of the height and width is left. */
let free = 1, across = 1
const goal = { x: 0, y: 0 }, shift = { x: 0, y: 0 }
function lift() {
  const w = canvas.clientWidth, h = canvas.clientHeight, side = pane && !small() ? $('panel').offsetWidth : 0
  const low = lesson ? h - $('lesson').getBoundingClientRect().top + (small() ? 0 : 46) /* air above the sentence */ : pane && small() ? $('panel').offsetHeight : 0, top = low ? 74 : 0
  free = Math.max(0.35, 1 - (top + low) / h); across = 1 - side / w
  goal.x = ((rtl() ? -1 : 1) * side) / 2 / w; goal.y = (low - top) / 2 / h
}
/** The picture slides to its place; settle(1): at once. */
function settle(e: number) {
  shift.x += (goal.x - shift.x) * e; shift.y += (goal.y - shift.y) * e
  if (Math.abs(shift.x) + Math.abs(shift.y) < 1e-4 && !goal.x && !goal.y) { if (camera.view?.enabled) camera.clearViewOffset() } else camera.setViewOffset(W, H, shift.x * W, shift.y * H, W, H) // W, H: it also sets the proportions of the picture
}
/** How different two moments of the clip look: 0 = the same. */
function apart(a: number, b: number) {
  const s = fig!.skin; s.pose(a); const m = s.mats.slice(); s.pose(b); let d = 0
  m.forEach((x, i) => (d += Math.abs(x - s.mats[i]))); stale = -1
  return d
}
let from_ = 0, same_ = true, probe: number | null = null // probe: a moment that is checked instead of the voice
/** Body, colour and camera for the moment the voice has reached. */
function teach() {
  const l = lesson!, t = probe ?? voice.currentTime, F = fig!.skin.frames
  let i = l.cues.length - 1
  while (i && l.cues[i].t > t + 0.02) i--
  const c = l.cues[i], long = (l.cues[i + 1]?.t ?? l.seconds) - c.t, x = Math.max(0, t - c.t)
  if (i !== line) {
    const before = l.cues[line], next = Array.isArray(c.at) ? c.at[0] : 0
    from_ = i === line + 1 && before && Array.isArray(before.at) ? before.at[1] : Math.floor(clock) % F
    same_ = c.at === 'loop' || i !== line + 1 || from_ === next || apart(from_, next) < 0.6
    line = i
    relight()
  }
  if (c.at === 'loop') clock = (x * 30) % F
  else {
    // First to where this line starts, if the body is somewhere else, then the movement: never slower than half speed.
    const [a, b] = c.at, trip = same_ ? 0 : Math.min(0.5 * long, Math.abs(a - from_) / 50), go_ = Math.min(long - trip - 0.05, (2 * Math.abs(b - a)) / 30)
    clock = x < trip ? from_ + (a - from_) * smooth(x / trip) : a + (b - a) * (go_ > 0 ? Math.min(1, (x - trip) / go_) : 1)
  }
}
const smooth = (x: number) => x * x * (3 - 2 * x)
/** Colour, words and camera of the line that is spoken now. */
function relight() {
  if (!lesson || line < 0) return
  const c = lesson.cues[line], bad = c.wrong ?? c.right
  lit = c.glow ?? ''; red = Boolean(c.muscles); pushing = Boolean(c.arrows)
  fault = bad ? now.wrong.find((f) => f.id === bad) ?? null : null
  wrong = Boolean(c.wrong)
  if (!bad) mix = 0
  stale = -1
  $('said').textContent = c.text
  const m = $('mark'); m.textContent = bad ? say(wrong ? 'Wrong' : 'Correct') : ''; m.hidden = !bad; m.dataset.v = wrong ? 'wrong' : 'good'
  $('steps').querySelectorAll('button').forEach((b, i) => { b.className = i < line ? 'past' : i === line ? 'now' : '' })
  card(); paint()
  draw(); lift(); shoot()
}
const PART: Record<string, [string[], number]> = { hands: [['gripL', 'gripR'], 0.8], grip: [['gripL', 'gripR'], 0.5], feet: [['footL', 'footR'], 1.15], frontfoot: [['footL', 'footR'], 0.95], backknee: [['shinL', 'shinR'], 1.1], knees: [['shinL', 'shinR'], 1.3], hips: [['pelvis'], 1.4], waist: [['pelvis', 'chest'], 1.5], chest: [['chest'], 1.3], shoulders: [['upperL', 'upperR'], 1.45], elbows: [['fore0L', 'fore0R'], 1.25], head: [['head'], 1.1] }
const SIDE: Record<string, [number, number, number]> = { front: [0.25, 0.15, 1], back: [0.3, 0.25, -1], side: [1, 0.12, 0.12], diag: [0.8, 0.22, 0.75], top: [0.02, 1, 0.1], high: [0.7, 0.75, 0.55], inner: [0.5, 0.3, 1] }
/** A point on the body near the joint of that name. */
function at(name: string) {
  const J = JOINT[sex], k = name.startsWith('foot') ? 'ankle' : name.startsWith('shin') ? 'knee' : name.startsWith('upper') ? 'shoulder' : name.startsWith('fore0') ? 'elbow' : name === 'pelvis' ? 'hip' : name === 'chest' ? 'ribs' : name === 'head' ? 'neck' : ''
  if (!k) return joint(name)!
  const p = new THREE.Vector3(...(J[k] as [number, number, number])); p.x *= /L$/.test(name) ? -1 : /R$/.test(name) ? 1 : 0
  if (name === 'head') p.y += 0.12
  if (k === 'ankle') p.z += 0.07
  return spotOf(name, p)
}
/** The point a close shot stays with. */
function near() {
  if (!aimAt.length) return null
  return aimAt.map(at).reduce((a, b) => a.add(b)).divideScalar(aimAt.length)
}
function shoot(jump = false) {
  // 'gripL@side': only the left one, seen from its own side. (L is left in the clip and in the words.)
  const [all, side = 'diag'] = lesson!.cues[line].shot.split('@'), one = /^[a-z]+([LR])$/.exec(all)?.[1], what = one ? all.slice(0, -1) : all
  aimAt = []
  if (what === 'fault') return aim(jump)
  const f = clipCam, part = PART[what]
  if (!part) {
    const d = place3(what === 'full' ? f.from : SIDE[what]), c = place3(f.center)
    const seenWide = what === 'side' && f.width < 1.2 * f.height ? f.height * 0.8 : f.width, tall = Math.max((what === 'top' ? Math.max(f.height, f.width) : f.height) * 1.08 / free, (seenWide * 1.1) / camera.aspect)
    return fly(c.clone().addScaledVector(d.normalize(), tall / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))), c, jump)
  }
  const s = SIDE[side], d = place3(one ? [Math.abs(s[0]) * (one === 'L' ? -1 : 1), s[1], s[2]] : s).normalize()
  let names = part[0]
  const by = (n: string) => (what === 'frontfoot' ? -at(n).z : what === 'backknee' ? at(n).y : (side === 'inner' ? 1 : -1) * at(n).x * d.x) // inner: a hand seen from the middle, where its thumb is
  // Seen from the side one of the two is enough: the nearer one.
  if (one) names = names.filter((n) => n.endsWith(one))
  else if (names.length === 2 && /^(front|back|grip)/.test(what)) names = [[...names].sort((a, b) => by(a) - by(b))[0]]
  else if (names.length === 2 && names[0] !== 'pelvis' && (side === 'side' || side === 'diag') && what !== 'feet') names = [[...names].sort((a, b) => by(a) - by(b))[0]]
  aimAt = names
  const c = near()!, wide = names.length === 2 && names[0] !== 'pelvis' ? at(names[0]).distanceTo(at(names[1])) * (side === 'side' ? 0.4 : 1.35) : 0
  const tall = Math.max(part[1] * 0.62, wide / camera.aspect, wide * 0.55) * (0.6 / free) * (camera.aspect < 0.8 ? 1.1 : 1)
  fly(c.clone().addScaledVector(d, tall / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))), c, jump)
}
$('teach').onclick = () => { $('msg').textContent = ''; start().catch(() => { leave(); $('msg').textContent = say('The lesson did not load. Press Teach me again.') }) }
$('end').onclick = leave
const skip = (d: number) => { if (!lesson) return; voice.currentTime = lesson.cues[Math.min(lesson.cues.length - 1, Math.max(0, line + d))].t + 0.01; void voice.play() }
$('before').onclick = () => skip(-1)
$('after').onclick = () => skip(1)
$('again').onclick = () => skip(0)
// ---- look of the stage
function stage() {
  document.body.dataset.look = look
  const photo = look === 'realistic'
  scene.environment = photo ? studio : room
  scene.environmentIntensity = photo ? 1.12 : 0.5
  renderer.toneMapping = photo ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1
  key.position.set(1.6, photo ? 6 : 4.6, photo ? 2.6 : 3.2); key.shadow.radius = photo ? 9 : 5
  key.intensity = photo ? 1.3 : 2.1; fill.intensity = photo ? 0.35 : 0.5; rimA.intensity = photo ? 0.35 : 0.9; rimB.intensity = photo ? 0.3 : 0.8
  floor.material.dispose()
  floor.material = new THREE.ShadowMaterial({ opacity: photo ? 0.2 : 0.28 })
}
let slow = 16, ratio = 1, quality = new URLSearchParams(location.search).get('q') === 'auto' ? 'auto' : '4k'
/** 4K: the picture is always drawn 3840 pixels wide (or high), whatever the size of the window. */
function sharp() {
  const native = devicePixelRatio, long = Math.max(W, H), phone = matchMedia('(pointer: coarse)').matches && Math.min(W, H) < 600
  ratio = quality === '4k' ? (phone ? Math.max(3, native) : Math.max(native, Math.min(3840 / long, Math.sqrt((3840 * 2160) / (W * H))))) : Math.min(2, native)
  slow = 16
  renderer.setPixelRatio(ratio)
  renderer.setSize(W, H, false)
}
let W = 0, H = 0, last = 0, stale = -1
function fit() {
  if (canvas.clientWidth !== W || canvas.clientHeight !== H) {
    const first = !W
    W = canvas.clientWidth; H = canvas.clientHeight
    sharp()
    controls.maxDistance = small() ? 18 : 9
    camera.aspect = W / H
    camera.updateProjectionMatrix()
    lift(); settle(1); tell()
    if (clipCam && !first && !focus) { if (lesson) shoot(true); else view('reset', true) }
  }
}
const ease = matchMedia('(prefers-reduced-motion: reduce)'), UP = new THREE.Vector3(0, 1, 0)
let calm = 0, swung = 0
/** At rest the camera swings slowly to both sides, so that the body shows its depth. It stops when anything is touched. */
function sway(dt: number) {
  if (lesson || pane || focus || fault || move || close_ || touched || !playing || ease.matches || camera.position.y > 4) { calm = swung = 0; return }
  calm += dt
  const a = 0.36 * Math.sin(calm * 0.3) * Math.min(1, calm / 4), d = camera.position.clone().sub(controls.target).applyAxisAngle(UP, a - swung)
  swung = a
  camera.position.copy(controls.target).add(d)
}
/** The place on the time line. */
const mark_ = () => { const t = $<HTMLInputElement>('time'); t.value = String(Math.floor(clock)); t.style.setProperty('--p', `${(100 * Math.floor(clock)) / Math.max(1, Number(t.max))}%`) }
function frame(t: number) {
  requestAnimationFrame(frame)
  fit()
  const dt = Math.min(0.08, (t - last) / 1000)
  // Auto: on a slow device draw fewer pixels, but never fewer than the screen itself has.
  slow = t - last < 250 ? slow * 0.95 + (t - last) * 0.05 : slow
  if (quality === 'auto' && slow > 26 && ratio > devicePixelRatio) { ratio = Math.max(devicePixelRatio, ratio * 0.85); slow = 16; renderer.setPixelRatio(ratio); renderer.setSize(W, H, false) }
  last = t
  if (!fig) return
  if (lesson) teach() // first: it may choose another place to look at
  const watch = () => (lesson ? near() : close_ ? joint(held_) : focus ? spot(focus)?.p : null), before = watch()
  if (fault && mix !== Number(wrong)) { mix = THREE.MathUtils.clamp(mix + (wrong ? dt : -dt) / 0.35, 0, 1); stale = -1 }
  const rush = fault?.id === 'tempo' && fig.skin.rushes ? mix : 0
  if (!lesson && playing) clock = (clock + dt * 30 * speed * (1 + rush)) % fig.skin.frames
  if (Math.floor(clock) !== stale) { stale = Math.floor(clock); draw(); if (!lesson && !playing) mark_() }
  if (before) { // stay with the muscle while the body moves
    const d = watch()!.clone().sub(before)
    if (close_ || lesson || d.length() < 0.2) { camera.position.add(d); controls.target.add(d); if (move) { move.p0.add(d); move.g0.add(d); move.p1.add(d); move.g1.add(d) } }
  }
  if (move) {
    move.t = Math.min(1, move.t + dt / 0.7)
    const e = 1 - Math.pow(1 - move.t, 3), g = move.g0.clone().lerp(move.g1, e), a = move.p0.clone().sub(move.g0), b = move.p1.clone().sub(move.g1), r = THREE.MathUtils.lerp(a.length(), b.length(), e)
    // Go around the body, never through it.
    const sa = new THREE.Spherical().setFromVector3(a), sb = new THREE.Spherical().setFromVector3(b)
    let dth = sb.theta - sa.theta
    dth = Math.atan2(Math.sin(dth), Math.cos(dth))
    controls.target.copy(g)
    camera.position.setFromSphericalCoords(r, Math.max(0.01, sa.phi + (sb.phi - sa.phi) * e), sa.theta + dth * e).add(g)
    if (move.t === 1) move = null
  }
  sway(dt)
  settle(1 - Math.exp(-dt * 8))
  controls.update()
  const tight = camera.position.distanceTo(controls.target) < 2.6 ? 'on' : '' // then dark things may lie behind the buttons
  if (document.body.dataset.near !== tight) document.body.dataset.near = tight
  point()
  floor.visible = camera.position.y > 0 && !pool_
  fur()
  renderer.render(scene, camera)
  place()
}
const icon = () => {
  for (const id of ['play', 'hold']) { $(id).querySelector('use')!.setAttribute('href', playing ? '#i-pause' : '#i-play'); $(id).setAttribute('aria-label', say(playing ? 'Pause' : 'Play')) }
  document.body.dataset.paused = playing ? '' : 'on'
  if (!playing) mark_()
}
$('play').onclick = $('hold').onclick = () => { if (lesson) return void (voice.paused ? voice.play() : voice.pause()); playing = !playing; icon() }
$('time').oninput = (e) => { playing = false; icon(); clock = Number((e.target as HTMLInputElement).value); mark_() }
$('views').onclick = (e) => { const v = (e.target as HTMLElement).dataset.v; if (v) view(v) }
$('speed').onclick = (e) => { const v = (e.target as HTMLElement).dataset.v; if (v) { speed = Number(v); press('speed', v); voice.playbackRate = speed } }
$('look').onclick = (e) => { const v = (e.target as HTMLElement).dataset.v as Look; if (v && v !== look) { look = v; address(); stage(); void show(true).then(relight) } }
$('sex').onclick = (e) => { const v = (e.target as HTMLElement).dataset.v as Sex; if (v && v !== sex) { sex = v; address(); void show(true).then(() => lesson ? relight() : fault || view('reset')) } }
$('form').onclick = (e) => { const v = (e.target as HTMLElement).dataset.v; if (v) { wrong = v === 'wrong'; paint(); card() } }
$('done').onclick = correct
$('lang').append(...Object.entries(LANGS).map(([v, name]) => { const o = new Option(name, v); o.lang = v; return o }))
$('lang').onchange = () => {
  const was = tongue(), i = line, on = lesson && !voice.paused
  void speak($<HTMLSelectElement>('lang').value as Lang).then(async () => {
    localStorage.setItem('lang', lang); offer(); options(); panel(); labels(); icon(); lift(); void read()
    if (!lesson) return
    if (was === tongue()) return relight()
    await start(); voice.currentTime = lesson.cues[Math.max(0, i)].t + 0.01 // the same line, in the other language
    if (!on) voice.pause()
  })
}
$('hands').onclick = hand
// ---- the panel: muscles, mistakes, guide or options, one at a time
type Pane = '' | 'muscles' | 'faults' | 'guide' | 'options'
function open(p: Pane) {
  if (p === pane) return
  pane = p
  document.body.dataset.pane = p
  $('panel').inert = !p
  if (p) { $('panel').scrollTop = 0; $('panel').setAttribute('aria-label', say({ muscles: 'Muscles', faults: 'Mistakes', guide: 'Guide', options: 'Options' }[p])) }
  press('tabs', p)
  $('tune').setAttribute('aria-expanded', String(p === 'options'))
  if (p === 'guide' && !guide) void read()
  lift(); tell()
}
/** From a button: the view that belonged to the pane before ends, a view that the user has chosen stays. */
function turnTo(p: Pane) {
  const back = Boolean(fault || focus || close_)
  if (p === pane) p = ''
  if (fault) { fault = null; mix = 0; stale = -1 }
  if (focus) focus = ''
  close_ = false
  open(p); paint(); press('muscles', ''); card()
  if (!lesson && (back || !touched || small())) view('reset')
}
$('tabs').onclick = (e) => { const v = (e.target as HTMLElement).dataset.v as Pane; if (v) turnTo(v) }
$('tune').onclick = () => (lesson ? open(pane ? '' : 'options') : turnTo('options'))
$('shut').onclick = () => { if (lesson) open(''); else turnTo(''); ($('tune')).focus({ preventScroll: true }) }
document.onkeydown = (e) => {
  const on = e.target as HTMLElement
  if (picker.open || e.ctrlKey || e.metaKey || e.altKey || on.closest('input:not([type=checkbox]), select')) return
  if (e.key === 'Escape') { if (pane) $('shut').click(); else if (lesson) leave() }
  else if (e.key === ' ' && !on.closest('button, input')) { e.preventDefault(); $('play').click() }
  else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const d = e.key === 'ArrowRight' ? 1 : -1; if (lesson) skip(d); else step(d) }
  else if (e.key === '/') { e.preventDefault(); $('exercise').click() }
}
$('quality').onclick = (e) => { const v = (e.target as HTMLElement).dataset.v; if (v) { quality = v; press('quality', v); sharp() } }
press('quality', quality)
// ---- finding an exercise
const picker = $<HTMLDialogElement>('picker'), find = $<HTMLInputElement>('find'), kinds = $<HTMLSelectElement>('kind'), works = $<HTMLSelectElement>('works'), rows = $('rows')
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
const about = (e: Exercise) => e.muscles.slice(0, 3).map((x) => say(x.name)).join(lang === 'zh' ? '、' : lang === 'ar' ? '، ' : ', ')
let found: Exercise[] = []
function search() {
  const words = plain(find.value).split(' ').filter(Boolean)
  found = list.filter((e) => (!kinds.value || e.kind === kinds.value) && (!works.value || e.muscles.some((x) => x.name === works.value && x.share >= 0.5)) && words.every((w) => plain(`${e.name} ${e.kind} ${say(e.kind)} ${e.muscles.map((x) => `${x.name} ${say(x.name)}`).join(' ')} ${e.name.replace(/-/g, '')}`).includes(w)))
  const at = (e: Exercise) => { const n = plain(e.name), q = words.join(' '); return n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3 }
  if (words.length) found.sort((a, b) => at(a) - at(b))
  $('count').textContent = !found.length ? say('No exercise matches. Try fewer words or another filter.') : lang === 'en' && found.length === 1 ? '1 exercise' : say('%n exercises').replace('%n', found.length.toLocaleString(lang))
  let kind = ''
  rows.replaceChildren(...found.flatMap((e) => {
    const b = document.createElement('button'), s = document.createElement('small'), out: HTMLElement[] = []
    if (!words.length && e.kind !== kind) { const t = document.createElement('h3'); kind = e.kind; t.textContent = say(kind); out.push(t) }
    const pic = document.createElement('img')
    pic.src = `${base}thumb/${e.id}.webp`; pic.alt = ''; pic.loading = 'lazy'; pic.decoding = 'async'; pic.width = pic.height = 176
    pic.onerror = () => pic.remove()
    s.textContent = about(e)
    b.append(pic, e.name, s)
    if (e === now) b.setAttribute('aria-current', 'true')
    b.onclick = () => { picker.close(); go(e) }
    out.push(b)
    return out
  }))
}
function address() {
  const u = new URL(location.href)
  u.search = new URLSearchParams({ e: now.id, look, body: sex }).toString()
  history.replaceState(null, '', u)
}
function go(e: Exercise) {
  leave()
  open(''); touched = false
  now = e
  offer(); tell()
  void read()
  address()
  playing = true; icon()
  void show()
}
const step = (d: number) => { const a = found.includes(now) ? found : list; go(a[(a.indexOf(now) + d + a.length) % a.length]) }
$('exercise').onclick = () => { search(); picker.showModal(); find.select(); rows.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' }) }
$('close').onclick = () => picker.close()
picker.onclick = (e) => { if (e.target === picker) picker.close() }
find.oninput = kinds.onchange = works.onchange = () => { search(); rows.scrollTop = 0 }
find.onkeydown = (e) => { if (e.key === 'Enter' && found[0]) { e.preventDefault(); picker.close(); go(found[0]) } }
fit(); icon(); press('speed', '1'); stage()
list = await (await grab('exercises.json')).json()
// Each type stands together: legs, chest and shoulders, back, arms, the rest.
const TYPES = ['Squats', 'Deadlifts and hinges', 'Lunges and split squats', 'Glutes and hips', 'Leg machines and calves', 'Bench press', 'Push-ups and dips', 'Presses and flyes', 'Shoulder raises', 'Pull-ups and pulldowns', 'Rows', 'Arms', 'Core', 'Olympic lifts and power', 'Suspension trainer', 'Cardio', 'Mobility']
list.sort((a, b) => TYPES.indexOf(a.kind) - TYPES.indexOf(b.kind))
/** The two lists above the pictures, in the language of the page. */
function options() {
  const fill = (s: HTMLSelectElement, all: string[]) => { const v = s.value; s.replaceChildren(s.options[0], ...all.map((k) => new Option(say(k), k)).sort((a, b) => (s === works ? a.text.localeCompare(b.text, lang) : 0))); s.value = v }
  fill(kinds, [...new Set(list.map((e) => e.kind))]); fill(works, [...new Set(list.flatMap((e) => e.muscles.map((x) => x.name)))])
}
found = list
const q = new URLSearchParams(location.search)
now = list.find((e) => e.id === q.get('e')) ?? list[0]
if (q.get('body') === 'female') sex = 'female'
if (q.get('look') === 'realistic') { look = 'realistic'; stage() }
collect()
const wish = q.get('lang') ?? localStorage.getItem('lang') ?? ''
await speak(wish in LANGS ? (wish as Lang) : 'en')
options()
if (q.has('guide')) open('guide')
void read()
;[taught, bangla] = await Promise.all(['en', 'bn'].map((l) => grab(`lesson/${l}/index.json`).then((r) => r.json() as Promise<string[]>).catch(() => [])))
offer()
await show()
if (q.has('teach') && taught.includes(now.id)) { await start(); if (q.get('teach')) voice.currentTime = Number(q.get('teach')) }
if (q.has('f')) { playing = false; clock = Number(q.get('f')); draw(); icon() }
if (q.has('v')) view(q.get('v')!, true)
if (q.has('m')) pick(q.get('m')!)
if (q.has('hands')) { draw(); hand() }
const x = now.wrong.find((f) => f.id === q.get('wrong'))
if (x) { spoil(x); if (q.has('f')) { playing = false; icon() } }
/** For checks: many exercises on one sheet, each at the frame furthest from its start. */
async function sheet(from: number, count: number, cols: number, w: number, h: number, v = 'reset', at = 1) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, names = $<HTMLInputElement>('names')
  c.width = cols * w; c.height = Math.ceil(count / cols) * h; c.id = 'sheet'; c.style.cssText = 'position:fixed;inset:0;z-index:99;width:100%;height:100%;object-fit:contain;background:#c9cdd0'
  document.getElementById('sheet')?.remove(); playing = false; names.checked = false
  const [oldW, oldH, bad] = [W, H, [] as string[]]
  renderer.setPixelRatio(1); renderer.setSize(w * 2, h * 2, false); camera.aspect = w / h; camera.updateProjectionMatrix()
  for (let i = 0; i < count && list[from + i]; i++) {
    now = list[from + i]
    try {
      await show()
      const s = fig!.skin
      s.pose(0)
      const first = s.mats.slice()
      let far = 0, most = 0
      for (let k = 0; k < s.frames; k += 3) { s.pose(k); let q = 0; first.forEach((x, n) => (q += Math.abs(x - s.mats[n]))); if (q > most) { most = q; far = k } }
      clock = Math.round(far * at); draw(); view(v, true); renderer.setPixelRatio(1); renderer.setSize(w * 2, h * 2, false); floor.visible = !pool_; renderer.render(scene, camera)
      g.drawImage(canvas, (i % cols) * w, Math.floor(i / cols) * h, w, h)
    } catch (e) { bad.push(now.id + ': ' + (e as Error).message) }
    g.fillStyle = look === 'realistic' ? '#fff' : '#000'; g.font = '11px sans-serif'; g.fillText(`${from + i} ${now.name}`.slice(0, 34), (i % cols) * w + 4, Math.floor(i / cols) * h + 12)
  }
  W = oldW; H = oldH; document.body.append(c)
  return bad
}
/** The pictures of the list of exercises: each at the frame furthest from its start, sent to a small receiver on this computer (see tools/thumbs.py). */
let made = 0
async function thumbs(from: number, to: number, px = 352, port = 8109) {
  leave(); playing = false; open('')
  const bad: string[] = [], c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = px; made = from
  const S = 200, small_ = document.createElement('canvas'), q_ = small_.getContext('2d', { willReadFrequently: true })!; small_.width = small_.height = S
  for (let i = from; i < to && list[i]; i++) {
    now = list[i]
    try {
      await show()
      const s = fig!.skin; s.pose(0)
      const first = s.mats.slice(); let far = 0, most = 0
      for (let k = 0; k < s.frames; k += 3) { s.pose(k); let q = 0; first.forEach((x, n) => (q += Math.abs(x - s.mats[n]))); if (q > most) { most = q; far = k } }
      renderer.setPixelRatio(1); renderer.setSize(px * 4, px * 4, false); camera.clearViewOffset(); camera.aspect = 1; camera.updateProjectionMatrix()
      clock = far; draw(); view('reset', true); floor.visible = false; renderer.render(scene, camera)
      // Cut to the figure and what it holds.
      q_.clearRect(0, 0, S, S); q_.drawImage(canvas, 0, 0, S, S)
      const d = q_.getImageData(0, 0, S, S).data; let [x0, y0, x1, y1] = [S, S, 0, 0]
      for (let n = 0; n < S * S; n++) if (d[n * 4 + 3] > 20) { const x = n % S, y = (n / S) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
      const side = (Math.max(x1 - x0, y1 - y0) + 3) * 1.04, k_ = canvas.width / S
      g.clearRect(0, 0, px, px); g.imageSmoothingQuality = 'high'
      g.drawImage(canvas, ((x0 + x1 + 1) / 2 - side / 2) * k_, ((y0 + y1 + 1) / 2 - side / 2) * k_, side * k_, side * k_, 0, 0, px, px)
      const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/webp', 0.86))
      await fetch(`http://127.0.0.1:${port}/${now.id}`, { method: 'POST', body: await b!.arrayBuffer() })
    } catch (e) { bad.push(now.id + ': ' + (e as Error).message) }
    made = i + 1
  }
  W = H = 0
  return bad
}
/** For checks: chosen exercises at the first frame and at the frame furthest from it, side by side. */
async function ends(ids: string[], b: Sex, cols = 12, w = 212, h = 212, v = 'side') {
  leave(); const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = cols * w; c.height = Math.ceil((ids.length * 2) / cols) * h; c.id = 'sheet'; c.style.cssText = 'position:fixed;inset:0;z-index:99;width:100%;height:100%;object-fit:contain;background:#c9cdd0'
  document.getElementById('sheet')?.remove(); playing = false; sex = b; let n = 0
  for (const id of ids) {
    now = list.find((e) => e.id === id)!; await show(); const s = fig!.skin; s.pose(0); const first = s.mats.slice(); let far = 0, most = 0
    for (let k = 0; k < s.frames; k += 2) { s.pose(k); let q = 0; first.forEach((x, j) => (q += Math.abs(x - s.mats[j]))); if (q > most) { most = q; far = k } }
    renderer.setPixelRatio(1); renderer.setSize(w * 2, h * 2, false); camera.aspect = w / h; camera.updateProjectionMatrix()
    for (const f of [0, far]) {
      clock = f; draw(); view(v); if (move) { camera.position.copy(move.p1); controls.target.copy(move.g1); move = null } camera.lookAt(controls.target); renderer.render(scene, camera)
      g.drawImage(canvas, (n % cols) * w, Math.floor(n / cols) * h, w, h); g.fillStyle = '#f33'; g.font = '13px sans-serif'; g.fillText(id.slice(0, 30), (n % cols) * w + 3, Math.floor(n / cols) * h + 12); n++
    }
  }
  H = 0; document.body.append(c)
}
/** For checks: how much of the coloured part each camera side really shows (things in front of it count as hidden). [line, shot, seen now, best side, seen there] where another side is clearly better. */
async function sees(id: string, w = 256, h = 150) {
  leave(); now = list.find((e) => e.id === id)!; sex = 'male'; look = 'realistic'; stage(); await show(); offer()
  const l = (await grab(`lesson/${tongue()}/${id}.json`).then((r) => r.json())) as Lesson, out: unknown[] = [], c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!; c.width = w; c.height = h
  lesson = l; line = -1; playing = false; free = 0.6
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix()
  const snap = () => { renderer.render(scene, camera); g.drawImage(canvas, 0, 0, w, h); return g.getImageData(0, 0, w, h).data }
  const done = new Set<string>()
  for (const [i, q] of l.cues.entries()) {
    const [what, side] = q.shot.split('@'), whole = !side && ['side', 'front', 'back', 'diag', 'top', 'high'].includes(what), key = q.shot + q.at + q.glow
    if (!(side && q.glow) && !whole || done.has(key)) continue
    done.add(key); line = i; fault = null; mix = 0; clock = Array.isArray(q.at) ? (whole ? (q.at[0] + q.at[1]) >> 1 : q.at[1]) : 0; const seen: [string, number][] = [], keep = q.shot
    for (const d of whole ? [what, 'full'] : [side, ...['front', 'diag', 'side', 'back', 'high', 'top'].filter((x) => x !== side)]) {
      q.shot = whole ? d : `${what}@${d}`; lit = whole ? '' : q.glow!; red = whole; stale = -1; paint(); draw(); shoot(true); camera.lookAt(controls.target); floor.visible = camera.position.y > 0
      const A = snap().slice(); lit = ''; red = false; stale = -1; paint(); draw(); const B = snap(); let n = 0
      for (let k = 0; k < A.length; k += 4) if (Math.abs(A[k] - B[k]) + Math.abs(A[k + 1] - B[k + 1]) + Math.abs(A[k + 2] - B[k + 2]) > 45) n++
      seen.push([q.shot, n])
      if (d === side && n > 0.12 * w * h) break
    }
    q.shot = keep; const best = [...seen].sort((x, y) => y[1] - x[1])[0]
    if (seen[0][1] < (whole ? 0.2 : 0.4) * best[1] || (!whole && best[1] < 60)) out.push([i, keep, seen[0][1], best[0], best[1]])
  }
  lesson = null; line = -1; lit = ''; red = false; stale = -1; H = 0
  return out
}
/** For checks: one body from several sides, [exercise, frame, look], close on the trunk or whole. */
async function turn(b: Sex, what: [string, number, Look][] = [['hip-hinge-drill', 0, 'realistic']], dirs: [number, number, number][] = [[0.1, 0.05, 1], [0.75, 0.05, 0.7], [1, 0.05, 0], [-0.7, 0.05, -0.75], [0, 0.05, -1]], tall = 1.95, mid = 0.88, w = 380, h = 700) {
  leave(); const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = dirs.length * w; c.height = what.length * h; c.id = 'sheet'; c.style.cssText = 'position:fixed;inset:0;z-index:99;width:100%;height:100%;object-fit:contain;background:#c9cdd0'
  document.getElementById('sheet')?.remove(); playing = false; sex = b
  for (const [r, [id, f, l]] of what.entries()) {
    now = list.find((e) => e.id === id)!; look = l; stage(); await show(); clock = f; lit = ''; stale = -1; draw(); await new Promise((r) => setTimeout(r, 900))
    renderer.setPixelRatio(1); renderer.setSize(w * 2, h * 2, false); camera.aspect = w / h; camera.updateProjectionMatrix()
    dirs.forEach((d, k) => { const p = new THREE.Vector3(joint('pelvis')!.x, mid, joint('pelvis')!.z); fly(p.clone().addScaledVector(new THREE.Vector3(...d).normalize(), tall / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))), p, true); camera.lookAt(p); renderer.render(scene, camera); g.drawImage(canvas, k * w, r * h, w, h) })
  }
  H = 0; document.body.append(c)
}
/** For checks: the numbers on the weights, each seen straight on. */
async function marks(ids: string[], cols = 6, size = 220, near = 0.3) {
  leave(); playing = false; document.getElementById('sheet')?.remove(); const shots: ImageBitmap[] = [], names: string[] = []
  for (const id of ids) {
    now = list.find((e) => e.id === id)!; await show(); clock = 0; lit = ''; stale = -1; draw(); scene.updateMatrixWorld(true)
    renderer.setPixelRatio(1); renderer.setSize(size, size, false); camera.aspect = 1; camera.updateProjectionMatrix(); const seen: THREE.Vector3[] = []
    for (const o of gear) if (o instanceof THREE.Mesh && Array.isArray(o.material)) for (const [k, q] of o.geometry.groups.entries()) {
      if (o.material[k].color.getHex() !== INK) continue
      const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, I = o.geometry.index!
      for (let i = q.start; i < q.start + q.count; i += 3) {
        const v = new THREE.Vector3().fromBufferAttribute(P, I.getX(i)).applyMatrix4(o.matrixWorld), n = new THREE.Vector3().fromBufferAttribute(N, I.getX(i)).transformDirection(o.matrixWorld), flat = [0, 1, 2].some((c) => Math.abs(new THREE.Vector3().fromBufferAttribute(N, I.getX(i)).getComponent(c)) > 0.98)
        if (!flat && now.id.search('kettlebell|goblet') < 0 || seen.some((x) => x.distanceTo(v) < 0.07) || seen.length > 5) continue
        seen.push(v); const by = Math.abs(n.y) > 0.9 ? new THREE.Vector3(0, 0, -1) : up; camera.up.copy(by); camera.position.copy(v).addScaledVector(n, near); camera.lookAt(v); renderer.render(scene, camera); shots.push(await createImageBitmap(canvas)); names.push(id)
      }
    }
    camera.up.copy(up)
  }
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = cols * size; c.height = Math.ceil(shots.length / cols) * size; c.id = 'sheet'
  shots.forEach((b, i) => { g.drawImage(b, (i % cols) * size, Math.floor(i / cols) * size); g.fillStyle = '#c00'; g.font = '11px sans-serif'; g.fillText(names[i], (i % cols) * size + 3, Math.floor(i / cols) * size + 11) })
  H = 0; document.body.append(c); return shots.length
}
/** For checks: chosen lines of many lessons, [exercise, body, look, line]. */
async function lines(what: [string, Sex, Look, number][], cols = 4, w = 400, h = 235) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = cols * w; c.height = Math.ceil(what.length / cols) * h; c.id = 'sheet'; c.style.cssText = 'position:fixed;inset:0;z-index:99;width:100%;height:100%;object-fit:contain;background:#c9cdd0'
  document.getElementById('sheet')?.remove()
  for (const [n, [id, b, l, i]] of what.entries()) {
    if (now.id !== id || sex !== b || look !== l || !lesson) { leave(); now = list.find((e) => e.id === id)!; sex = b; look = l; stage(); await show(); offer(); await start(); settle(1); voice.pause(); await new Promise((r) => setTimeout(r, 500)) }
    renderer.setPixelRatio(1); renderer.setSize(w * 2, h * 2, false); camera.aspect = w / h; camera.updateProjectionMatrix()
    probe = (lesson!.cues[i + 1]?.t ?? lesson!.seconds) - 0.06; teach(); mix = fault ? Number(wrong) : 0; draw(); shoot(true); camera.lookAt(controls.target); floor.visible = camera.position.y > 0; point(); renderer.render(scene, camera)
    g.drawImage(canvas, (n % cols) * w, Math.floor(n / cols) * h, w, h); g.fillStyle = '#f33'; g.font = '14px sans-serif'; g.fillText(`${id} ${b} ${lesson!.cues[i].text}`.slice(0, 60), (n % cols) * w + 4, Math.floor(n / cols) * h + 14)
  }
  probe = null; H = 0; document.body.append(c)
}
/** For checks: how far (mm) each fist is from the nearest piece of equipment, nearest and farthest over the movement. */
async function holds(from: number, count: number, times = [0, 0.25, 0.5, 0.75]) {
  leave(); playing = false
  const out: Record<string, number[]> = {}, tri = new THREE.Triangle(), q = new THREE.Vector3(), box = new THREE.Box3()
  for (const e of list.slice(from, from + count)) {
    now = e; await show()
    const all = { L: [] as number[], R: [] as number[] }
    for (const t of times) {
      clock = t * (fig!.skin.frames - 1); draw(); gear.forEach((g) => g.updateMatrixWorld(true))
      for (const S of ['L', 'R'] as const) {
        const p = joint('grip' + S)!; let best = 0.15 // farther than this: free
        gear.forEach((g) => g.traverse((o) => {
          const m = o as THREE.Mesh; if (!m.isMesh) return
          if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); if (box.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld).distanceToPoint(p) >= best) return
          const v = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : v.count, at = (k: number, to: THREE.Vector3) => to.fromBufferAttribute(v, ix ? ix.getX(k) : k).applyMatrix4(m.matrixWorld)
          for (let k = 0; k < n; k += 3) { at(k, tri.a); at(k + 1, tri.b); at(k + 2, tri.c); tri.closestPointToPoint(p, q); const d = q.distanceTo(p); if (d < best) best = d }
        }))
        all[S].push(Math.round(best * 1000))
      }
    }
    out[e.id] = [Math.min(...all.L), Math.max(...all.L), Math.min(...all.R), Math.max(...all.R)]
  }
  return out
}
/** For checks: hands on the bar (or another joint, such as footL), very close, from several sides. */
async function grips(what: [string, Sex, Look, number][], dirs: [number, number, number][] = [[0.2, 0.1, 1], [0.3, 0.1, -1], [1, 0.1, 0.05], [0.1, -1, 0.3]], w = 400, h = 230, at = 'gripL', far = 0.62) {
  leave(); const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = dirs.length * w; c.height = what.length * h; c.id = 'sheet'; c.style.cssText = 'position:fixed;inset:0;z-index:99;width:100%;height:100%;object-fit:contain;background:#c9cdd0'
  document.getElementById('sheet')?.remove(); playing = false
  for (const [r, [id, b, l, f]] of what.entries()) {
    now = list.find((e) => e.id === id)!; sex = b; look = l; stage(); await show(); clock = f; draw(); await new Promise((r) => setTimeout(r, 700))
    renderer.setPixelRatio(1); renderer.setSize(w * 2, h * 2, false); camera.aspect = w / h; camera.updateProjectionMatrix()
    dirs.forEach((d, k) => { const p = joint(at)!; fly(p.clone().addScaledVector(new THREE.Vector3(...d).normalize(), far), p, true); floor.visible = camera.position.y > 0; renderer.render(scene, camera); g.drawImage(canvas, k * w, r * h, w, h); g.fillStyle = '#f33'; g.font = '14px sans-serif'; g.fillText(`${id} ${b} ${l} f${f}`, k * w + 4, r * h + 14) })
  }
  H = 0; document.body.append(c)
}
/** For checks: one lesson on one sheet, every line at two moments. */
async function board(id: string, body: Sex, cols = 6, w = 320, h = 230, most: number | number[] = 99) {
  leave(); now = list.find((e) => e.id === id)!; sex = body; await show(); await read(); offer(); await start(); voice.pause()
  settle(1)
  const L_ = lesson!, c = document.createElement('canvas'), g = c.getContext('2d')!, cells = L_.cues.flatMap((q, i) => { const end = L_.cues[i + 1]?.t ?? L_.seconds; return Array.isArray(q.at) && q.at[0] !== q.at[1] ? [[i, q.t + 0.45 * (end - q.t)], [i, end - 0.06]] : [[i, end - 0.06]] }).filter(([i], n) => (Array.isArray(most) ? most.includes(i) : n < most))
  c.width = cols * w; c.height = Math.ceil(cells.length / cols) * h; c.id = 'sheet'; c.style.cssText = 'position:fixed;inset:0;z-index:99;width:100%;height:100%;object-fit:contain;background:#c9cdd0'
  document.getElementById('sheet')?.remove()
  const old = [W, H]; renderer.setPixelRatio(1); renderer.setSize(w * 2, h * 2, false); camera.aspect = w / h; camera.updateProjectionMatrix()
  cells.forEach(([i, t], n) => {
    probe = t; teach(); mix = fault ? Number(wrong) : 0; draw()
    for (let k = 0; k < 2; k++) { if (move) { camera.position.copy(move.p1); controls.target.copy(move.g1); move = null } const p = near(); if (p) { const c0 = p.clone(); if (k === 0) { shoot(true) } void c0 } }
    camera.lookAt(controls.target); point(); renderer.render(scene, camera)
    g.drawImage(canvas, (n % cols) * w, Math.floor(n / cols) * h, w, h)
    g.fillStyle = '#c00'; g.font = '12px sans-serif'; g.fillText(`${i} ${L_.cues[i].shot} f${Math.round(clock)} ${L_.cues[i].text}`.slice(0, 58), (n % cols) * w + 4, Math.floor(n / cols) * h + 12)
  })
  probe = null; W = old[0]; H = 0; document.body.append(c)
  return cells.length
}
if (import.meta.env.DEV) Object.assign(window, { viewer: { sheet, thumbs, made: () => made, stack, marks, holds, board, sees, turn, grips, lines, ends, camera, controls, skin: () => fig?.skin, hairs: () => coat, mesh: () => fig?.mesh, joint, voice, line: () => line, lesson: () => lesson, start, teach, frame: () => { move && (move.t = 1); stale = -1 }, state: () => ({ touched, pane, across, free, aspect: camera.aspect, wide: clipCam?.width, tall: clipCam?.height, move: move?.t, d: camera.position.distanceTo(controls.target), clock, focus, frames: renderer.info.render.frame, buffer: [canvas.width, canvas.height] }), cost: () => { const g = renderer.getContext(), px = new Uint8Array(4), o = [0, 0, 0]; for (let i = 0; i < 25; i++) { clock = i; const a = performance.now(); draw(); const b = performance.now(); renderer.render(scene, camera); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); const c = performance.now(); place(); o[0] += (b - a) / 25; o[1] += (c - b) / 25; o[2] += (performance.now() - c) / 25 } const x = g.getExtension('WEBGL_debug_renderer_info'); return { skin: o[0], render: o[1], labels: o[2], gpu: x && g.getParameter(x.UNMASKED_RENDERER_WEBGL), px: [g.drawingBufferWidth, g.drawingBufferHeight] } } } })
requestAnimationFrame(frame)
