import * as THREE from 'three'

type Shader = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }
const LAY = `/** slope of a tile in the resting pose (xyz) and its height (w) */
    vec4 lay(sampler2D t,float per){vec3 w=pow(abs(normalize(vWay)),vec3(9.));w/=w.x+w.y+w.z;vec3 p=vRest*per,dx=dFdx(p),dy=dFdy(p);vec4 r=vec4(0.);vec3 c;
      if(w.x>.06){c=textureGrad(t,p.zy,dx.zy,dy.zy).rgb;r+=w.x*vec4(0.,c.g*2.-1.,c.r*2.-1.,c.b);}
      if(w.y>.06){c=textureGrad(t,p.xz+.37,dx.xz,dy.xz).rgb;r+=w.y*vec4(c.r*2.-1.,0.,c.g*2.-1.,c.b);}
      if(w.z>.06){c=textureGrad(t,p.xy+.71,dx.xy,dy.xy).rgb;r+=w.z*vec4(c.r*2.-1.,c.g*2.-1.,0.,c.b);}
      return r;}`
const END = 'float shown(float s){return 1.-smoothstep(.25,.9,length(fwidth(vRest))*s);}' // the end of what glow() declares
const BUMP = (slope: string) => `{vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),a=cross(sy,normal),b=cross(normal,sx);float det=dot(sx,a);normal=normalize(abs(det)*normal-sign(det)*(dot(${slope},dFdx(vRest))*a+dot(${slope},dFdy(vRest))*b));}`
const WAY = (s: Shader) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWay;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWay=normal;') }
const putter = (s: Shader) => (from: string, to: string) => { if (!s.fragmentShader.includes(from)) throw new Error('skin: ' + from); s.fragmentShader = s.fragmentShader.replace(from, to) }

/** The clothes show their knit up close. A little further off the knit is gone (regular lines would flicker) and an uneven, melange-like shade stays. */
export function knit(s: Shader, tile: THREE.Texture, uneven: THREE.Texture) {
  s.uniforms.uKnit = { value: tile }; s.uniforms.uUneven = { value: uneven }
  WAY(s); const put = putter(s)
  put(END, `varying vec3 vWay;uniform sampler2D uKnit;uniform sampler2D uUneven;vec4 thread=vec4(0.,0.,0.,.54);
    ${LAY}`)
  put('#include <map_fragment>', `#include <map_fragment>
    {float px=length(fwidth(vRest))*700.,near_=1.-smoothstep(.07,.19,px),mid=1.-smoothstep(.4,1.3,px);
     if(mid>0.){vec4 m=lay(uUneven,11.);diffuseColor.rgb*=1.+mid*(m.w-.6)*.3;thread.xyz=m.xyz*mid*.25;}
     if(near_>0.){vec4 k=lay(uKnit,16.);thread.xyz+=k.xyz*near_*.75;diffuseColor.rgb*=1.+near_*(k.w-.54)*.55;}}`)
  put('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    ${BUMP('thread.xyz')}`)
}

/**
 * Real skin up close: the fine net of lines on the body, pores on the face, lines on the lips, an oily shine that breaks on them,
 * and light that enters the skin and comes out red a little further on. The relief comes from two tiles (blender/skin_fine.py) laid on
 * from three sides in the resting pose, so there is no seam and it moves with the body. Far away nothing of it is computed.
 */
export function pores(s: Shader, body: THREE.Texture, face: THREE.Texture, woman: boolean) {
  s.uniforms.uNet = { value: body }; s.uniforms.uPore = { value: face }
  s.uniforms.uSoft = { value: new THREE.Vector4(woman ? 1.82 / 1.71 : 1, woman ? 0.6 : 1, 0, 0) } // height against the man's, strength of the relief
  WAY(s); const put = putter(s)
  const noise = s.fragmentShader.match(/float hash3[^\n]*\n[^\n]*float grain[^\n]*/)
  if (!noise) throw new Error('skin: noise')
  // worked out at the corners of the body, not at every point of the screen
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vBlood;\n${noise[0]}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlood=vec2(grain(position*70.)+.6*grain(position*150.+7.)-.8,grain(position*28.+3.));')
  put(END, `
    varying vec3 vWay;varying vec2 vBlood;uniform sampler2D uNet;uniform sampler2D uPore;uniform vec4 uSoft;
    vec3 inside;vec3 slope=vec3(0.);float relief=.55,faced=0.,lips=0.,fine=0.;
${LAY}`)
  put('#include <map_fragment>', `#include <map_fragment>
    {vec3 q=vRest*uSoft.x;float px=length(fwidth(vRest))*700.; // millimetres that one point of the screen covers
     fine=1.-smoothstep(.5,1.3,px);
     faced=smoothstep(1.575,1.605,q.y)*smoothstep(.0,.035,q.z);
     float red=(diffuseColor.r-diffuseColor.g)/max(diffuseColor.r,.02);
     lips=smoothstep(1.,.7,length((q-vec3(0.,1.6145,.083))/vec3(.043,.0165,.03)))*smoothstep(.42,.60,red);
     // blood and pigment are never even
     diffuseColor.rgb*=1.-max(vBlood.x,0.)*vec3(.0,.075,.08)*(1.-lips)-vBlood.y*vec3(.012,.02,.028);
     // stubble in the picture is soft: up close it is only the shade under the real hairs
     {float b=smoothstep(.05,.45,vBeard)*fine;if(b>0.)diffuseColor.rgb=mix(diffuseColor.rgb,textureLod(map,vMapUv,3.).rgb*.98,b*.45);}
     if(fine>0.){
       vec4 n=vec4(0.),f=vec4(0.);
       if(faced<1.)n=lay(uNet,25.);
       if(faced>0.)f=lay(uPore,25.);
       float cheek=smoothstep(.075,.02,abs(q.x))*smoothstep(1.735,1.70,q.y); // largest pores on nose and cheeks
       vec4 r=mix(n*vec4(vec3(1.15),1.),f*vec4(vec3(mix(.75,1.35,cheek)),1.),faced);
       // lips: soft upright lines
       if(lips>0.){float a=q.x*1500.+2.5*grain(q*400.),l=grain(vec3(a,q.y*170.,3.))*.7+grain(vec3(a*2.3,q.y*260.,9.))*.3;r=mix(r,vec4(0.,0.,0.,l),lips);}
       relief=mix(.55,r.w,fine);slope=r.xyz*fine*uSoft.y;
       float low=1.-relief;
       diffuseColor.rgb*=1.-fine*uSoft.y*mix(vec3(.07,.12,.14)*smoothstep(.35,1.,low)*1.6,vec3(.07,.13,.14)*smoothstep(.5,1.,low)*1.5,faced)*(1.-.6*lips);
     }}`)
  // greasy on forehead, nose and lips, drier in the lines
  put('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
    {vec3 q=vRest*uSoft.x;float oil=faced*max(smoothstep(.03,.0,abs(q.x))*smoothstep(1.62,1.64,q.y),smoothstep(1.70,1.73,q.y)*.8);
     roughnessFactor=mix(roughnessFactor-.03+.16*(1.-relief)*fine,.47,oil*.7);roughnessFactor=mix(roughnessFactor,.36+.25*(1.-relief),lips);}`)
  put('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    inside=nonPerturbedNormal;
    if(fine>0.){vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),a=cross(sy,normal),b=cross(normal,sx);float det=dot(sx,a);
      if(lips>0.){float h=relief*.00035*lips;slope*=1.-lips;vec2 d=vec2(dFdx(h),dFdy(h));normal=normalize(abs(det)*normal-sign(det)*(d.x*a+d.y*b));}
      ${BUMP('slope')}}`)
  // light inside the skin: red travels furthest, so it goes round the edge of the shadow and fills the small lines
  const direct = THREE.ShaderChunk.lights_physical_pars_fragment, was = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF'
  if (!direct.includes(was)) throw new Error('skin: light')
  put('#include <lights_physical_pars_fragment>', direct.replace(was, `float soft=dot(inside,directLight.direction),hard=dot(geometryNormal,directLight.direction);
    vec3 turn_=vec3(mix(hard,soft,.75),mix(hard,soft,.35),mix(hard,soft,.15)),reach_=vec3(.30,.10,.05),deep=clamp((turn_+reach_)/(1.+reach_),0.,1.);
    deep=mix(deep,deep*deep*(3.-2.*deep),.25);
    // the thin film of oil: a second, narrower shine (three's own clearcoat does the same at a third of the frame time)
    {vec3 h_=normalize(directLight.direction+geometryViewDir);float nh=max(dot(geometryNormal,h_),0.),k_=nh*nh*(.0134-1.)+1.;
     reflectedLight.directSpecular+=max(hard,0.)*directLight.color*.07*(.04+.96*pow(1.-max(dot(geometryViewDir,h_),0.),5.))*.0134/(3.1416*k_*k_);}
    reflectedLight.directDiffuse += deep*directLight.color * diffuseBRDF`))
  put('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('irradiance += getIBLIrradiance( geometryNormal );', 'irradiance += getIBLIrradiance(normalize(mix(geometryNormal,inside,.45)))*vec3(1.012,1.,.99);'))
}
