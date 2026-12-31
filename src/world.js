// World lights, spaceport, effects and render paths. The ship flies along -Z.
import {
  WebGLRenderer, WebGLRenderTarget, HalfFloatType, Scene, Fog, PerspectiveCamera, Sprite, SpriteMaterial, InstancedMesh, Object3D,
  MeshBasicMaterial, ShaderMaterial, CanvasTexture, PlaneGeometry, BufferGeometry, BufferAttribute, Points, LineSegments, LineBasicMaterial,
  HemisphereLight, DirectionalLight, PointLight, PMREMGenerator, Color, Vector2, Vector3, AdditiveBlending, DoubleSide, SRGBColorSpace, NeutralToneMapping, PCFShadowMap,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { buildSpaceport } from './spaceport.js';
import { buildDestinations, SECTORS } from './sector-visuals.js';
import { stoneFinish, reactorBlue } from './visual-surfaces.js';
import modelsGlb from './assets/models.glb';


export const TAU = Math.PI * 2;
export const rnd = (a, b) => a + Math.random() * (b - a);
export const rint = (a, b) => Math.floor(rnd(a, b + 1));

export async function createWorld(canvas, { enableBloom = false, mobile = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: !mobile || enableBloom, stencil: false, powerPreference: enableBloom ? 'high-performance' : 'default' });
  renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = !mobile || enableBloom; renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene(); scene.fog = new Fog(0x253c56,35,153);
  const camera = new PerspectiveCamera(55, 1.8, 0.5, 600);
  const pm = new PMREMGenerator(renderer), room = new RoomEnvironment();
  scene.environment = pm.fromScene(room, .12).texture; scene.environmentIntensity = .51; scene.backgroundIntensity = .88;
  room.dispose(); pm.dispose();
  const skyLight = new HemisphereLight(0xc8f0de, 0x653d20, 1.10); scene.add(skyLight);
  const sun = new DirectionalLight(0xffd998, 2.1); sun.position.set(-13, 26, 14); sun.target.position.set(0, -4, -13);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(enableBloom ? 1024 : 512);
  Object.assign(sun.shadow.camera,{left:-32,right:32,top:32,bottom:-32,near:1,far:92});
  sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -.0001; sun.shadow.normalBias = .08;
  scene.add(sun,sun.target);
  const rim = new DirectionalLight(0xbbe8c3, 1.8); rim.position.set(4, 3, -10); scene.add(rim);
  const engineLight = new PointLight(0xff9644, 12, 13), eventLight = new PointLight(reactorBlue, 0, 29);
  scene.add(engineLight, eventLight);
  const T = {};
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(modelsGlb.buffer.slice(modelsGlb.byteOffset, modelsGlb.byteOffset + modelsGlb.byteLength), '', res, rej));
  const M = {}; for (const n of ['ship', 'rock0', 'rock1', 'rock2', 'gate']) M[n] = gltf.scene.getObjectByName(n);
  const rockMeshes = [M.rock0, M.rock1, M.rock2].map((o) => (o.isMesh ? o : o.children[0]));
  stoneFinish(rockMeshes[0].material, 'debris');

  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t; };
  T.glow = canvasTex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,255,255,.5)'); r.addColorStop(0.65, 'rgba(255,255,255,.12)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  T.ring = canvasTex(256, 256, (g) => { const r = g.createRadialGradient(128, 128, 84, 128, 128, 126); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(0.55, 'rgba(255,255,255,.95)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); });
  T.lock = canvasTex(256, 256, (g) => { g.strokeStyle = '#fff'; g.lineWidth = 16; g.lineCap = 'round'; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(128, 128, 112, i * Math.PI / 2 + 0.3, i * Math.PI / 2 + 1.27); g.stroke(); } });
  T.star = canvasTex(128, 128, (g) => { g.translate(64, 64); g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 9 : 62; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); });

  const sprite = (tex, size, { add = false, color = 0xffffff, op = 1, depth = true, order = 0, fog = false, parent = scene } = {}) => {
    const m = new SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: depth, color, opacity: op, fog }); if (add) m.blending = AdditiveBlending;
    const s = new Sprite(m); s.scale.set(size, size, 1); s.renderOrder = order; parent.add(s); return s;
  };
  const kill = (o) => { if (!o) return; o.removeFromParent(); if (o.isSprite) o.material.dispose(); };
  const dummy = new Object3D();

  const scenery = buildSpaceport(scene, sprite, T.glow);
  const destinations = buildDestinations(scene, sprite, T.glow);

  /* ---- star streaks */
  const ND = 78, dPos = new Float32Array(ND * 6), dust = Array.from({ length: ND }, () => new Vector3(rnd(-36, 36), rnd(-4, 21), rnd(-110, 14)));
  const dGeo = new BufferGeometry(); dGeo.setAttribute('position', new BufferAttribute(dPos, 3));
  const dustMat = new LineBasicMaterial({ color: 0xffd289, transparent: true, opacity: .30, blending: AdditiveBlending, depthWrite: false });
  const dustLines = new LineSegments(dGeo, dustMat); dustLines.frustumCulled = false; scene.add(dustLines);

  const updateScenery = (dt, speed) => {
    for (let i = 0; i < ND; i++) {
      const p = dust[i]; p.z += speed * 1.6 * dt; if (p.z > 14) { p.z -= 124; p.x = rnd(-36, 36); p.y = rnd(-4, 21); }
      dPos.set([p.x, p.y, p.z, p.x, p.y, p.z - Math.min(speed * 0.07, 9)], i * 6);
    }
    dGeo.attributes.position.needsUpdate = true;
    scenery.update(dt, speed); destinations.update(dt, speed);
  };

  const setSector = (i) => {
    const s = SECTORS[i];
    rim.color.set(s.rim); rim.intensity = i === 0 ? 1.8 : i === 4 ? 2.2 : 1.12;
    sun.color.set(s.key); sun.intensity = i === 3 ? 2.65 : 2.05;
    sun.position.set(i === 2 || i === 4 ? -23 : i === 0 ? -13 : 17, i === 3 ? 12 : 26, 14);
    skyLight.color.set(s.rim); skyLight.groundColor.set(s.fog); skyLight.intensity = i === 3 ? .79 : 1.10;
    dustMat.color.set(s.dust); dustMat.opacity = i === 4 ? .42 : .30;
    scenery.setVisible(i === 0); destinations.set(i);
  };

  /* ---- particles */
  const NP = 900, pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP * 3), pSize = new Float32Array(NP), pAlpha = new Float32Array(NP), parts = Array.from({ length: NP }, () => ({ life: 0 }));
  let pNext = 0;
  const pGeo = new BufferGeometry(); pGeo.setAttribute('position', new BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new BufferAttribute(pCol, 3)); pGeo.setAttribute('size', new BufferAttribute(pSize, 1)); pGeo.setAttribute('alpha', new BufferAttribute(pAlpha, 1));
  const pMat = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uPx: { value: 600 } },
    vertexShader: 'attribute vec3 color; attribute float size; attribute float alpha; uniform float uPx; varying vec3 vC; varying float vA; void main(){ vC=color; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=min(size*uPx/-mv.z, 80.); gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,0.,d); gl_FragColor=vec4(vC, a*a*vA); }' });
  const points = new Points(pGeo, pMat); points.frustumCulled = false; points.renderOrder = 6; scene.add(points);
  const tint = new Color();
  const emit = (x, y, z, color, n, speed, life, size = 0.5, vx = 0, vy = 0, vz = 0) => {
    tint.set(color);
    for (let k = 0; k < n; k++) {
      const i = pNext = (pNext + 1) % NP, a = rnd(0, TAU), u = rnd(-1, 1), r = Math.sqrt(1 - u * u), s = rnd(0.25, 1) * speed;
      Object.assign(parts[i], { x, y, z, vx: Math.cos(a) * r * s + vx, vy: u * s + vy, vz: Math.sin(a) * r * s + vz, life: life * rnd(0.6, 1), max: life, size: size * rnd(0.6, 1.4) }); pCol.set([tint.r, tint.g, tint.b], i * 3);
    }
  };

  /* ---- chunks (rock), shards (shield glass) and confetti share one tumbling-piece system */
  const pieces = (geo, mat, n, gravity, drag) => {
    const list = Array.from({ length: n }, () => ({ life: -2, p: new Vector3(), v: new Vector3(), s: 0, r: 0, w: 1 })), mesh = new InstancedMesh(geo, mat, n);
    mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh); let next = 0, live = 0;
    dummy.scale.setScalar(0); dummy.updateMatrix(); for (let i = 0; i < n; i++) mesh.setMatrixAt(i, dummy.matrix);
    return {
      mesh,
      add(x, y, z, vx, vy, vz, s, life, color) { const i = next = (next + 1) % n, c = list[i]; if (c.life < 0) live++; c.p.set(x, y, z); c.v.set(vx, vy, vz); c.s = s; c.life = life; c.r = rnd(0, TAU); c.w = rnd(-9, 9); if (color !== undefined) { mesh.setColorAt(i, tint.set(color)); mesh.instanceColor.needsUpdate = true; } },
      update(dt) {
        if (!live) return;
        for (let i = 0; i < n; i++) {
          const c = list[i]; if (c.life <= -1) continue;
          c.life -= dt; if (c.life > 0) { c.v.y -= gravity * dt; c.v.multiplyScalar(1 - drag * dt); c.p.addScaledVector(c.v, dt); c.r += c.w * dt; }
          dummy.position.copy(c.p); dummy.rotation.set(c.r, c.r * 0.7, c.r * 0.3); dummy.scale.setScalar(c.life > 0 ? c.s * Math.min(1, c.life * 2.5) : 0); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
          if (c.life <= 0) { c.life = -2; live--; }
        }
        mesh.visible = live > 0;
        mesh.instanceMatrix.needsUpdate = true;
      },
    };
  };
  const chunks = pieces(rockMeshes[0].geometry, rockMeshes[0].material, 90, 3, 0.4);
  const tri = new BufferGeometry(); tri.setAttribute('position', new BufferAttribute(new Float32Array([0, 1, 0, -0.85, -0.6, 0, 0.9, -0.5, 0]), 3));
  const shards = pieces(tri, new MeshBasicMaterial({ color: 0xbdf4ff, transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }), 110, 4, 0.9);
  const confetti = pieces(new PlaneGeometry(0.7, 0.4), new MeshBasicMaterial({ side: DoubleSide, fog: false }), 160, 7, 1.2);

  const flashes = [];
  const flash = (x, y, z, size, color, tex = T.glow, dur = 0.45) => { const s = sprite(tex, 0.1, { add: true, color, order: 7 }); s.position.set(x, y, z); flashes.push({ s, t: 0, size, dur }); };
  const burst = (x, y, z, r) => {
    flash(x, y, z, r * 3.6, 0xffb050); flash(x, y, z, r * 5, 0xfff0c0, T.ring, 0.55);
    for (let i = 0; i < 8; i++) { const a = rnd(0, TAU); chunks.add(x, y, z, Math.cos(a) * rnd(3, 10) , rnd(-3, 9), Math.sin(a) * rnd(3, 10), r * rnd(0.18, 0.4), rnd(0.5, 1)); }
    emit(x, y, z, 0xffa648, 26, 10 * Math.sqrt(r), 0.7, 0.6 * Math.sqrt(r));
  };
  const updateEffects = (dt) => {
    for (let i = 0; i < NP; i++) { const p = parts[i]; if (p.life <= 0) { pSize[i] = 0; pAlpha[i] = 0; continue; } p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const d = 1 - dt * 2; p.vx *= d; p.vy *= d; p.vz *= d; const k = Math.max(p.life / p.max, 0); pPos.set([p.x, p.y, p.z], i * 3); pSize[i] = p.size * (0.4 + k * 0.6); pAlpha[i] = k; }
    for (const n of ['position', 'color', 'size', 'alpha']) pGeo.attributes[n].needsUpdate = true;
    chunks.update(dt); shards.update(dt); confetti.update(dt);
    for (let i = flashes.length - 1; i >= 0; i--) { const f = flashes[i]; f.t += dt / f.dur; const sc = f.size * (0.25 + 0.75 * (1 - (1 - Math.min(f.t, 1)) ** 3)); f.s.scale.set(sc, sc, 1); f.s.material.opacity = Math.max(0, 1 - f.t); if (f.t >= 1) { kill(f.s); flashes.splice(i, 1); } }
  };

  // The shared build renders directly. Only explicit high mode allocates HDR bloom targets.
  let composer, bloom;
  if (enableBloom && renderer.extensions.has('EXT_color_buffer_float')) {
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
    composer = new EffectComposer(renderer, target);
    bloom = new UnrealBloomPass(new Vector2(256, 256), .34, .4, .92);
    composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());
  }
  const setSize = (w, h, dpr) => {
    const ratioChanged = renderer.getPixelRatio() !== dpr;
    if (ratioChanged) renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    if (composer) {
      if (ratioChanged) composer.setPixelRatio(dpr);
      composer.setSize(w, h); bloom.setSize((w * dpr) / 2, (h * dpr) / 2);
    }
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };

  return { renderer, composer, scene, camera, T, M, rockMeshes, engineLight, eventLight, sprite, kill, canvasTex, setSector, fitBackdrop: destinations.fit, deckLighting: scenery.frameShip, updateScenery, updateEffects, emit, flash, burst, shards, confetti, chunks, pMat, setSize, dustMat };
}
