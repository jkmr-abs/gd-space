// Ship + monkey, number orbs, rocks, the boss with its shield, power beam and portal.
import { Group, Mesh, BoxGeometry, SphereGeometry, CylinderGeometry, CircleGeometry, TorusGeometry, ConeGeometry, IcosahedronGeometry, MeshBasicMaterial, MeshStandardMaterial, ShaderMaterial, Color, AdditiveBlending, DoubleSide } from 'three';
import { TAU } from './world.js';
import { crystalFinish, finishShip, stoneFinish } from './visual-surfaces.js';
import { createExhaust } from './flight-scenery.js';

export const ORB_COLORS = ['#19b4ff', '#9a4dff', '#f2a900', '#ff7a18', '#ff4757', '#ff35b8', '#14c98a'];
export const colIdx = (v) => (v * 5 + 2) % ORB_COLORS.length;

const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
export const SHIELD_RADIUS = 6.65;
const VIEW_VERT = 'varying vec3 n; varying vec3 v; varying vec3 q; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-p.xyz); q=position; gl_Position=projectionMatrix*p; }';
const UV_VERT = 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';

export function createActors(world) {
  const { scene, M, rockMeshes, T, sprite, canvasTex, kill } = world;

  /* ---------------- ship */
  const ship = new Group(), model = M.ship; model.scale.setScalar(1.05); ship.add(model); ship.rotation.order = 'YXZ'; scene.add(ship);
  finishShip(model);
  model.traverse(m => { if (m.isMesh && !m.material.transparent) { m.castShadow = true; m.receiveShadow = true; } });
  const flameMat = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { c: { value: new Color(0xff6b26) }, t: { value: 0 } },
    vertexShader: 'varying float k; varying vec3 q; void main(){ k=uv.y; q=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 c; uniform float t; varying float k; varying vec3 q; void main(){ float f=.8+.2*sin(q.z*18.-t*40.); gl_FragColor=vec4(mix(c,vec3(1.),pow(k,3.)), pow(k,1.5)*f);${OUT}}` });
  const cone = new CylinderGeometry(0.29, 0.02, 1, 18, 1, true); cone.translate(0, -0.5, 0); cone.rotateX(-Math.PI / 2); // base at origin, tail towards +Z
  const flames = [-1, 1].map((sx) => { const f = new Mesh(cone, flameMat); f.position.set(sx * 1.02, -.116, 1.93); ship.add(f); const g = sprite(T.glow, 1.3, { add: true, color: 0xff7531, parent: ship }); g.position.copy(f.position); return { f, g }; });
  const exhaust = createExhaust(scene, ship, flames);
  const aura = sprite(T.glow, 5.6, { add: true, color: 0xffc030, op: 0, parent: ship });
  const part = (n) => model.getObjectByName(n);
  const pilot = { head: part('head'), armL: part('arm_l'), armR: part('arm_r') };

  const window = new BoxGeometry(.183,.072,.033);
  const collector = [-.224,0,.224].map(x => {
    const m = new Mesh(window, new MeshStandardMaterial({color:0x233342,roughness:.3,metalness:.30,emissive:0x233342,emissiveIntensity:.06}));
    m.position.set(x,.256,1.827); model.add(m); return m;
  });

  /* ---------------- energy boosters: copper-shell cores, glass fresnel and a quiet halo */
  const labels = new Map();
  const label = (v, dots) => {
    const key = `${v}|${dots}`; if (labels.has(key)) return labels.get(key);
    const t = canvasTex(256, 256, (g) => {
      const d = dots && v <= 10, fs = d ? 148 : v > 9 ? 150 : 180, y = d ? 108 : 136;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.font = `900 ${fs}px "Trebuchet MS", Arial, sans-serif`; g.strokeStyle = 'rgba(30,10,70,.95)'; g.lineWidth = 30; g.strokeText(v, 128, y); g.fillStyle = '#fff'; g.fillText(v, 128, y);
      if (d) (v > 5 ? [5, v - 5] : [v]).forEach((n, row, rows) => { for (let i = 0; i < n; i++) { g.beginPath(); g.arc(128 + (i - (n - 1) / 2) * 30, (rows.length > 1 ? 194 : 208) + row * 32, 11, 0, TAU); g.lineWidth = 9; g.stroke(); g.fill(); } });
    }); labels.set(key, t); return t;
  };
  const coreGeo = new SphereGeometry(.98,24,16);
  const collarGeo = new TorusGeometry(1.10,.073,6,38);
  const arcGeo = new TorusGeometry(1.23,.036,5,29,Math.PI*.69);
  function orb(v, dots) {
    const col = new Color(ORB_COLORS[colIdx(v)]), group = new Group(); scene.add(group);
    const material = new ShaderMaterial({vertexShader:VIEW_VERT,uniforms:{tint:{value:col},clock:{value:0}}, fragmentShader:`
      uniform vec3 tint; uniform float clock; varying vec3 n; varying vec3 v; varying vec3 q;
      void main(){vec3 N=normalize(n), V=normalize(v), L=normalize(vec3(-.6,.72,.65));
        float incidence=max(0.,dot(N,V)), edge=pow(1.-incidence,2.9);
        float streak=.53+.47*sin(q.y*13.+q.x*8.+sin(q.z*5.+clock*.85)*1.3);
        float lacquer=pow(max(0.,dot(N,normalize(L+V))),36.);
        vec3 color=tint*(.46+streak*.13+max(0.,dot(N,L))*.39);
        color+=mix(tint,vec3(.78,.93,1.),.61)*(edge*.86+lacquer*.65);
        gl_FragColor=vec4(color,1.);${OUT}}`});
    group.add(new Mesh(coreGeo,material));
    const ring = new Group(); group.add(ring);
    const metal = new MeshStandardMaterial({color:0x5b6872,metalness:.74,roughness:.31,emissive:col,emissiveIntensity:.22,fog:false});
    ring.add(new Mesh(collarGeo,metal));
    const energized = new MeshBasicMaterial({color:col.clone().lerp(new Color(0xfffaf3),.54),fog:false});
    for(let i=0;i<2;i++) { const a = new Mesh(arcGeo,energized); a.rotation.z = Math.PI*i; ring.add(a); }
    const halo = sprite(T.glow,4.7,{add:true,color:col.getHex(),op:.52,parent:group});
    const num = sprite(label(v,dots),2.35,{order:9,depth:false});
    const lock = sprite(T.lock,3,{color:0xd3f4f6,op:0,order:8,depth:false});
    return { color:col.getHex(),
      draw(t,x,y,z,size,entry,focus,blocked) {
        group.position.set(x,y,z); group.scale.setScalar(size*(1+focus*.09));
        ring.rotation.set(1.02,Math.sin(t*.63+v)*.46,t*.80+v);
        material.uniforms.clock.value=t+v*.47;
        halo.material.opacity=entry*(blocked?.20:.65+focus*.16);
        num.position.set(x,y+.20,z); num.material.opacity=entry*(blocked?.71:1); num.scale.setScalar(size*2.46);
        lock.position.copy(num.position); lock.scale.setScalar(size*2.8); lock.material.opacity=focus*.82;
      },
      dispose() { group.removeFromParent(); material.dispose(); metal.dispose(); energized.dispose(); kill(halo); kill(num); kill(lock); } };
  }

  /* ---------------- finishing shot */
  const boltGeo = new CylinderGeometry(.13,.10,2.6,10); boltGeo.rotateX(Math.PI/2);
  const boltMat = new MeshBasicMaterial({ color: 0xffecd0, fog:false });
  function bolt() {
    const m = new Mesh(boltGeo, boltMat); m.scale.set(2.5,2.5,1.45); scene.add(m);
    const g = sprite(T.glow,3.8,{add:true,color:0xffbc56});
    return { m, g, dispose() { m.removeFromParent(); kill(g); } };
  }

  /* ---------------- boss: a grumpy crystal asteroid behind a hex shield */
  const boss = new Group(), bossBody = new Group(); scene.add(boss); boss.add(bossBody);
  const bodyMat = stoneFinish(new MeshStandardMaterial({ color: 0x6c6059, emissive: 0x151627, roughness: .78, metalness: .12, flatShading: true, fog: false }), 'ore');
  const rockBody = new Mesh(rockMeshes[1].geometry, bodyMat); rockBody.scale.setScalar(4.85); bossBody.add(rockBody);
  const hornMat = crystalFinish(0x987d67, 0x9a593d);
  const horn = new CylinderGeometry(.19,.90,2.72,6,1); horn.translate(0, .42, 0);
  for (const [x, y, z, rz, s] of [[-3.5,3.6,1.55,.47,1.15], [3.6,3.7,1.1,-.47,1.24], [-.4,4.7,1,.11,1.08], [-4.45,.56,1.55,1.3,.72], [4.2,1.02,1.4,-1.33,.72], [3.1,-2.8,2.8,-2.22,.35], [-3.35,-2.65,2.4,2.05,.45]]) {
    const socket = new Mesh(rockMeshes[2].geometry, bodyMat); socket.position.set(x*.93,y*.94,z); socket.scale.set(s*1.5,s*1.1,s*.93); bossBody.add(socket);
    const m = new Mesh(horn, hornMat); m.position.set(x,y,z+.5); m.rotation.set(.15,x*.37,rz); m.scale.setScalar(s); bossBody.add(m);
  }
  const flat = (color) => new MeshBasicMaterial({ color, fog: false });
  const enamel = new MeshStandardMaterial({ color: 0xfff4e5, roughness: .31, emissive: 0x85756b, emissiveIntensity: .6 });
  const ball = (r, mat, x, y, z, parent = bossBody) => { const m = new Mesh(new SphereGeometry(r, 20, 14), mat); m.position.set(x, y, z); parent.add(m); return m; };
  const eyes = [-1, 1].map((sx) => {
    ball(1.35, flat(0x301445), sx * 1.75, 1.2, 4.25);
    ball(1.24, enamel, sx * 1.75, 1.19, 4.42);
    const pupil = new Group(); pupil.position.set(sx * 1.75,1.1,5.4); bossBody.add(pupil);
    ball(.60, flat(0x482465),0,0,.04,pupil); ball(.44,flat(0x190b2f),0,0,.26,pupil);
    ball(.16,flat(0xffffff),-.18,.2,.60,pupil);
    const brow = new Mesh(new CylinderGeometry(0.27, 0.27, 2.9, 10), flat(0x1a0b33)); brow.position.set(sx * 1.9, 2.75, 5); brow.rotation.z = Math.PI / 2 + sx * 0.4; bossBody.add(brow);
    return { pupil, brow, sx, x: sx * 1.75 };
  });
  const mouth = new Mesh(new TorusGeometry(1.55, 0.3, 10, 30, Math.PI), flat(0x2a0a3a)); mouth.position.set(0, -2.6, 4.7); bossBody.add(mouth);
  for (const x of [-0.7, 0.7]) { const tooth = new Mesh(new ConeGeometry(0.28, 0.7, 6), flat(0xffffff)); tooth.position.set(x, -1.6, 4.9); tooth.rotation.z = Math.PI; bossBody.add(tooth); }
  const shieldMat = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { c: { value: new Color(0x35c8ff) }, t: { value: 0 }, o: { value: 1 }, hit: { value: 9 } }, vertexShader: VIEW_VERT,
    fragmentShader: `uniform vec3 c; uniform float t; uniform float o; uniform float hit; varying vec3 n; varying vec3 v; varying vec3 q;
      float hexEdge(vec2 p){ vec2 s=vec2(1.,1.732); vec2 a=mod(p,s)-s*.5, b=mod(p-s*.5,s)-s*.5; vec2 g=dot(a,a)<dot(b,b)?a:b; g=abs(g); return smoothstep(.4,.5,max(dot(g,normalize(s)),g.x)); }
      void main(){ float f=pow(1.-abs(dot(normalize(n),normalize(v))),2.25);
        float band=.5+.5*sin(q.y*.9+q.x*.2-t*2.6);
        float h=hexEdge(q.xy*.62)*(.12+.24*band)*smoothstep(.12,.76,f+.25);
        float wave=exp(-pow((length(q.xy)-hit*16.)*.8,2.))*step(hit,1.);
        vec3 tint=mix(c,vec3(.39,.80,1.),band*.55+f*.32);
        gl_FragColor=vec4(tint*(.5+f*.58+wave), o*clamp(f*.66+h*.82+wave,0.,1.));${OUT}}` });
  const shield = new Mesh(new SphereGeometry(SHIELD_RADIUS, 40, 26), shieldMat); shield.renderOrder = 3; boss.add(shield);

  /* ---------------- power beam: unit length along -Z, stretched to reach the boss */
  const beamMat = (color, strength) => new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { c: { value: new Color(color) }, t: { value: 0 }, o: { value: strength } }, vertexShader: UV_VERT,
    fragmentShader: `uniform vec3 c; uniform float t; uniform float o; varying vec2 u; void main(){ float s=.65+.35*sin(u.y*70.-t*45.+sin(u.x*25.)*2.); gl_FragColor=vec4(c*s*o, o*s);${OUT}}` });
  const beamGeo = new CylinderGeometry(1, 1, 1, 24, 1, true); beamGeo.rotateX(-Math.PI / 2); beamGeo.translate(0, 0, -0.5);
  const beam = new Group(), outerMat = beamMat(0xff9a20, 0.75), coreMat = beamMat(0xfff6c0, 1);
  const outer = new Mesh(beamGeo, outerMat), inner = new Mesh(beamGeo, coreMat); outer.scale.set(1.15, 1.15, 1); inner.scale.set(0.45, 0.45, 1); beam.add(outer, inner); beam.visible = false; scene.add(beam);
  const muzzle = sprite(T.glow, 1, { add: true, color: 0xffd860, op: 0, order: 8 });
  const pulses = [0, 1, 2, 3].map(() => sprite(T.ring, 4, { add: true, color: 0xffe27a, op: 0, order: 8 }));

  /* ---------------- portal */
  const gate = new Group(), gm = M.gate; gate.add(gm); scene.add(gate);
  for (let i = 0; i < 6; i++) gm.getObjectByName('iris' + i).visible = false;
  gm.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.material.fog = false; } });
  const swirlMat = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms: { t: { value: 0 }, o: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float t; uniform float o; varying vec2 u;
      void main(){ float r=max(.015,length(u)), a=atan(u.y,u.x);
        float spiral=a*4.-log(r)*8.+t*3.4;
        float arms=pow(.5+.5*cos(spiral+sin(a*3.+r*8.)*.54),4.);
        float strands=pow(.5+.5*cos(spiral*2.+r*9.),11.);
        float edge=exp(-pow((r-.88)*13.,2.));
        float core=exp(-r*8.);
        vec3 c=mix(vec3(.015,.018,.15),vec3(.09,.17,.76),smoothstep(.05,.94,r));
        c += vec3(.10,.82,.94)*(arms*.60+strands*.16+edge*.77) + vec3(.64,.92,1.)*core*1.85;
        gl_FragColor=vec4(c,o*(1.-smoothstep(.92,1.,r)));${OUT}}` });
  const swirl = new Mesh(new CircleGeometry(2.85, 56), swirlMat); gate.add(swirl);
  const gateGlow = sprite(T.glow, 10, { add: true, color: 0x36c8ff, op: 0.22, parent: gate }); gateGlow.position.z = -.6;
  const gateArcMat = new MeshBasicMaterial({ color: 0x9beaff, fog: false, transparent: true, opacity: .65, blending: AdditiveBlending, depthWrite: false });
  const gateArcs = [3.95,4.28].map((r,i) => {
    const m = new Mesh(new TorusGeometry(r, .032, 5, 40, Math.PI*(i ? 1.2 : .72)), gateArcMat);
    m.rotation.set(i ? .42 : -.27,i ? -.27 : .34,0); gate.add(m); return m;
  });
  gate.visible = false;

  return { ship, flames, flameMat, exhaust, aura, pilot, collector, orb, bolt, boss, bossBody, eyes, mouth, shield, shieldMat, beam, outerMat, coreMat, muzzle, pulses, gate, gateArcs, swirlMat, gm };
}
