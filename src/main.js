// Power Reactor 3D: solve the on-screen sum, fly to the matching booster, then open the boss portal.
import { Plane, Raycaster, Vector2, Vector3 } from 'three';
import { createWorld, TAU, rnd, rint } from './world.js';
import { SECTORS } from './sector-visuals.js';
import { createActors, ORB_COLORS, colIdx, SHIELD_RADIUS } from './actors.js';
import { reactorBlue, reactorGold } from './visual-surfaces.js';
import { Audio } from './audio.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = rint(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const params = new URLSearchParams(location.search), DEBUG = params.has('debug');

/* ---------------------------------------------------------------- settings */
const AX = 10, Z_MIN = -16, Z_MAX = 8, HOVER_Y = -1, ROUNDS = SECTORS.length, FAR = -64;
const BOSS = { x: 0, y: 7.3, z: -42 }, HOME = { x:0, y:HOVER_Y, z:0 };
const AGES = {
  '5-6': { targets: [5, 6, 7, 8, 9], last: 10, step: 1, speed: 5.5, dots: true, parts: [2, 2, 2, 2, 2] },
  '7-8': { targets: [8, 10, 12, 15, 16], last: 18, step: 2, speed: 6.5, dots: false, parts: [2, 2, 2, 2, 2] },
  '9-10': { targets: [14, 20, 27, 35, 42], last: 48, step: 4, speed: 7.5, dots: false, parts: [2, 2, 3, 3, 3] },
};

/* ---------------------------------------------------------------- state */
const app = $('app'), canvas = $('gl');
let W3, A;
const game = { phase: 'menu', age: '5-6', cfg: AGES['5-6'], level: 0, round: 0, layer: 0, answer: 5, addends: [2, 3], picked: null, orbs: [], bullets: [], mistakes: 0, made: [], paused: false };
const ship = { ...HOME, tx: 0, tz: 0, vx: 0, vz: 0, yaw: 0, turn: 0, scale: 1 };
const boss = { alive: true, z: BOSS.z, wobble: 0, shield: true, ripple: 9 };
const portal = { z: FAR, on: false };
const input = { drag: null, keys: new Set() };
let time = 0, shake = 0, phaseT = 0, speedNow = 8, warp = 0, fovKick = 0, arenaView = 1, timers = [];
const later = (s, fn) => timers.push({ t: s, fn });
const setPhase = (p) => { game.phase = p; phaseT = 0; Audio.scene(p); };
const inArena = () => game.phase === 'play' || game.phase === 'retry';
const moving = () => !inMenu();

/* ---------------------------------------------------------------- numbers */
function makeAddends(total, count) {
  if (!game.round && !game.level && game.age === '5-6') return [2,3];
  const parts = []; let left = total;
  for (let i = count; i > 1; i--) {
    const share = left / i;
    const part = rint(Math.max(1, Math.floor(share * .52)), Math.min(left - i + 1, Math.ceil(share * 1.52)));
    parts.push(part); left -= part;
  }
  parts.push(left); return shuffle(parts);
}
function spawnBoosters() {
  const answer = game.answer, d = game.age === '5-6' ? 1 : rint(1, Math.min(4, Math.ceil(answer / 6)));
  const distractor = answer + (answer > d + 1 && (answer+d > 99 || Math.random() < .5) ? -d : d);
  const values = shuffle([answer, distractor]);
  const side = Math.random() < .5 ? -1 : 1;
  const intro = !game.round && !game.level;
  // Introduce forward and reverse on round one. Later rounds fan out at any angle,
  // with enough angular separation to keep the two choices distinct on screen.
  const a = rnd(0,TAU), b = a+rnd(2.05,4.23);
  const positions = intro ? [[side*rnd(4.6,7.2),rnd(-12.8,-8.2)],[-side*rnd(4.4,6.8),rnd(2.4,4.6)]] :
    [a,b].map(angle => [Math.cos(angle)*rnd(6.1,7.6),-3.7+Math.sin(angle)*rnd(7.7,9.0)]);
  game.orbs = values.map((value, i) => {
    const [x, z] = positions[i], v = A.orb(value, game.cfg.dots);
    return { value, x, y:HOVER_Y, z, phase:rnd(0,TAU), age:0, focus:0, blocked:false, v };
  });
}
function clearOrbs() {
  for (const o of game.orbs) o.v.dispose();
  game.orbs = [];
}
function clearField() {
  clearOrbs(); game.bullets.forEach((b) => b.v.dispose());
  game.picked = null; game.bullets = []; timers = []; document.querySelectorAll('.chip').forEach((e) => e.remove());
}

/* ---------------------------------------------------------------- rounds */
function setShield(answer) {
  game.addends = makeAddends(answer, game.cfg.parts[game.round]);
  game.answer = game.addends.reduce((a,b) => a+b, 0); game.picked = null;
  Object.assign(boss, { shield: true, wobble: 0.6 });
}
function resetShip() {
  Object.assign(ship, HOME, { tx:0, tz:0, vx:0, vz:0, yaw:0, turn:0, scale:1 });
}
function buildRound(r) {
  clearField(); resetShip(); arenaView = 1;
  const cfg = game.cfg; Object.assign(game, { round: r, layer: 0 });
  Object.assign(boss, { alive:true, y:2.2, z:-25 }); portal.on = false; portal.z = FAR; warp = 0;
  setShield(Math.min(cfg.targets[r] + game.level * cfg.step, game.age === '5-6' ? 18 : 99)); setPhase('play');
  W3.setSector(r); spawnBoosters();
  renderEq(); setGoalHint(); showZone(r); Audio.shield();
}

/* ---------------------------------------------------------------- HUD */
const hud = { eqrow: $('eqrow'), eq: $('eq'), counter: $('counter'), planet: $('planet'), stars: [...document.querySelectorAll('.star')], toast: $('toast'), hint: $('hint'), flash: $('flash'), zone: $('zonepill'), fire: $('fire') };
function toast(html, kind, ms) { hud.toast.innerHTML = html; hud.toast.className = 'show ' + kind; clearTimeout(toast.t); toast.t = setTimeout(() => hud.toast.classList.remove('show'), ms); }
function setHint(t) { hud.hint.textContent = t; hud.hint.classList.toggle('show', !!t); }
function setGoalHint() {
  const p = game.phase;
  if (p === 'charged') return setHint('⚡ POWER ரெடி! ஒரே shot — அழுத்துங்கள்!');
  if (p === 'finish') return setHint('கவசம் உடைந்தது! இப்போது ஒரு தடவை சுடு!');
  if (p === 'portal') return setHint('Portal-க்குள் பறங்கள்!');
  if (p === 'play') return setHint('இழுத்து விடை உள்ள booster-க்குப் பறங்கள்');
  setHint('');
}
function renderEq() {
  const done = game.picked !== null;
  hud.eqrow.innerHTML = game.addends.map(n => `<span class="given">${n}</span>`).join('<span>+</span>') + `<span>=</span><b id="result" class="${done ? 'right' : 'blank'}">${done ? game.picked : '?'}</b>`;
  hud.eq.className = done ? 'ok' : game.phase === 'retry' ? 'no' : '';
  const power = game.phase === 'charged', fin = game.phase === 'finish';
  hud.fire.disabled = !power && !fin;
  hud.fire.className = 'btn' + (power ? ' power' : fin ? ' ready' : '');
  hud.fire.innerHTML = power ? '<b>⚡</b>POWER<br>சுடு' : '<b>✦</b>சுடு';
}
function setProgress(done) { hud.counter.textContent = `${Math.min(done + 1, ROUNDS)}/${ROUNDS}`; hud.stars.forEach((s, i) => s.classList.toggle('on', done >= [1, 3, 5][i])); }
function showZone(i) { const z = SECTORS[i]; hud.planet.textContent = z.n; hud.zone.innerHTML = `${z.n}<small>${z.ta}</small>`; hud.zone.classList.add('show'); setTimeout(() => hud.zone.classList.remove('show'), 1500); }

const proj = new Vector3();
const frac = (x, y, z) => { proj.set(x, y, z).project(W3.camera); return { fx: (proj.x + 1) / 2, fy: (1 - proj.y) / 2 }; };
// the collected number flies from the orb into its box in the equation
function flyChip(o) {
  const f = frac(o.x, o.y, o.z), e = document.createElement('div'); e.className = 'chip'; e.textContent = o.value; e.style.setProperty('--c', ORB_COLORS[colIdx(o.value)]); e.style.left = f.fx * 100 + '%'; e.style.top = f.fy * 100 + '%'; $('hud').appendChild(e);
  const slot = $('result'), a = app.getBoundingClientRect(), b = slot.getBoundingClientRect();
  requestAnimationFrame(() => requestAnimationFrame(() => { e.style.left = ((b.left + b.width / 2 - a.left) / a.width) * 100 + '%'; e.style.top = ((b.top + b.height / 2 - a.top) / a.height) * 100 + '%'; }));
  setTimeout(() => e.remove(), 440);
}

/* ---------------------------------------------------------------- collecting and charging */
function collect(o) {
  if (o.value !== game.answer) {
    o.blocked = true; o.focus = 0; game.mistakes++; Audio.reject();
    setPhase('retry'); renderEq(); setHint('இந்த விடை பொருந்தவில்லை · மீண்டும் முயற்சியுங்கள்');
    later(.9, () => { setPhase('play'); renderEq(); setGoalHint(); });
    return;
  }
  Audio.capture(0); Audio.mergeHit();
  W3.emit(o.x, o.y, o.z, o.v.color, 23, 5.5, .4, .55);
  W3.flash(ship.x, ship.y, ship.z, 3.6, o.v.color, W3.T.ring, .37);
  game.picked = o.value;
  game.made.push(`${game.addends.join(' + ')} = ${o.value}`);
  setPhase('align'); renderEq(); flyChip(o); clearOrbs();
  setHint('சரி! Power சார்ஜ் ஆகிறது');
}

/* ---------------------------------------------------------------- shooting */
const nose = () => ({ x: ship.x - 2.2*Math.sin(ship.yaw), y: ship.y, z: ship.z - 2.2*Math.cos(ship.yaw) });
function powerShot() { setPhase('beam'); Audio.mergeStart(); setHint(''); hud.fire.disabled = true; hud.fire.className = 'btn'; hud.toast.classList.remove('show'); }
function finalShot() {
  setPhase('final'); setHint(''); hud.fire.disabled = true; hud.fire.className = 'btn'; Audio.laser();
  const from = nose(), to = { x: BOSS.x, y: BOSS.y, z: boss.z }, d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z), v = 90;
  const b = { ...from, vx: ((to.x - from.x) / d) * v, vy: ((to.y - from.y) / d) * v, vz: ((to.z - from.z) / d) * v, life: (d - 4) / v, v: A.bolt() };
  b.v.m.lookAt(b.vx, b.vy, b.vz); game.bullets.push(b);
}
function breakShield() {
  boss.shield = false; boss.wobble = .8; shake = .48; fovKick = 5; Audio.shieldDown(); Audio.shatter();
  for (let i = 0; i < 58; i++) {
    const a = rnd(0, TAU), u = rnd(-1, 1), r = Math.sqrt(1 - u * u), nx = Math.cos(a) * r, ny = u, nz = Math.abs(Math.sin(a) * r);
    W3.shards.add(BOSS.x + nx * SHIELD_RADIUS, BOSS.y + ny * SHIELD_RADIUS, boss.z + nz * SHIELD_RADIUS, nx * rnd(6, 16), ny * rnd(6, 16), nz * rnd(8, 21), rnd(.38, 1.22), rnd(.7, 1.45));
  }
  W3.flash(BOSS.x, BOSS.y, boss.z + SHIELD_RADIUS, 19, 0xaef4ff, W3.T.ring, .68); W3.emit(BOSS.x, BOSS.y, boss.z + SHIELD_RADIUS, 0xaef4ff, 55, 19, .8, 1.2);
}
function destroyBoss() {
  boss.alive = false; setPhase('boom'); shake = 1.2; fovKick = 6; Audio.explode(); hud.flash.style.opacity = 0.60; later(0.1, () => (hud.flash.style.opacity = 0));
  const { x, y } = BOSS, z = boss.z;
  W3.burst(x, y, z + 4, 5); for (let i = 0; i < 9; i++) later(i * 0.09, () => { W3.burst(x + rnd(-6, 6), y + rnd(-5, 5), z + rnd(0, 6), rnd(1.5, 3)); if (i % 3 === 0) Audio.boom(); });
  for (let i = 0; i < 40; i++) W3.chunks.add(x + rnd(-4, 4), y + rnd(-4, 4), z + rnd(-2, 4), rnd(-16, 16), rnd(-8, 18), rnd(-4, 22), rnd(0.5, 1.7), rnd(1.2, 2.2));
  for (let i = 0; i < 160; i++) W3.confetti.add(x + rnd(-3, 3), y + rnd(-2, 3), z + 8, rnd(-18, 18), rnd(2, 20), rnd(4, 22), rnd(0.8, 1.6), rnd(2, 3.4), ORB_COLORS[i % ORB_COLORS.length]);
  later(0.45, () => { Audio.cheer(); Audio.confetti(); toast('சூப்பர்!<small>பாறை அழிந்தது</small>', 'good', 1400); });
  later(1.7, () => { setPhase('portal'); portal.on = true; portal.z = FAR; Audio.gateOpen(); setGoalHint(); });
}
function nextShield() {
  game.layer = 1; resetShip(); setShield(Math.min(99,game.cfg.last + game.level * game.cfg.step)); setPhase('play');
  spawnBoosters(); renderEq(); setGoalHint(); Audio.shield(); toast('இன்னொரு கவசம்!', 'good', 950);
}

/* ---------------------------------------------------------------- update */
const angleDiff = (target, current) => Math.atan2(Math.sin(target-current),Math.cos(target-current));
function updateShip(dt) {
  const k = input.keys;
  if (inArena()) {
    const kx = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0);
    const kz = (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0) - (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0);
    if (kx || kz) {
      // Keep keyboard movement responsive without accumulating a distant destination.
      const inv = 1 / Math.hypot(kx,kz); ship.tx = ship.x+kx*1.95*inv; ship.tz = ship.z+kz*1.95*inv;
    }
    ship.tx = clamp(ship.tx,-AX,AX); ship.tz = clamp(ship.tz,Z_MIN,Z_MAX);
    const dx = ship.tx-ship.x, dz = ship.tz-ship.z, distance = Math.hypot(dx,dz);
    const f = Math.min(1,dt*11,15.5*dt/Math.max(.001,distance));
    ship.x += dx*f; ship.z += dz*f;
    ship.vx = dx*f/dt; ship.vz = dz*f/dt;
    if (distance > .12) {
      const turn = angleDiff(Math.atan2(-dx,-dz),ship.yaw);
      ship.yaw += turn*(1-Math.exp(-dt*10)); ship.turn = lerp(ship.turn,turn,Math.min(1,dt*9));
    } else ship.turn *= Math.exp(-dt*9);
  } else if (game.phase === 'align') {
    const f = 1-Math.exp(-dt*5.5);
    ship.x *= 1-f; ship.z *= 1-f; ship.yaw += angleDiff(0,ship.yaw)*f;
    ship.vx = 0; ship.vz = 0; ship.turn *= 1-f;
  }
}
function updateOrbs(dt) {
  if (!inArena()) return;
  for (const o of game.orbs) {
    o.age += dt;
    const near = Math.hypot(ship.x-o.x,ship.z-o.z);
    if (near > 2.6) o.blocked = false;
    const aimed = Math.hypot(ship.tx-o.x,ship.tz-o.z) < 1.9;
    const ready = game.phase === 'play' && o.age > .25 && !o.blocked && near < 1.6 && aimed;
    o.focus = ready ? o.focus+dt : 0;
    if (o.focus >= .15) { collect(o); break; }
  }
}
function updateBullets(dt) {
  for (let i = game.bullets.length - 1; i >= 0; i--) {
    const b = game.bullets[i];
    if ((b.life -= dt) <= 0) { b.v.dispose(); game.bullets.splice(i, 1); destroyBoss(); continue; }
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    b.v.m.position.set(b.x, b.y, b.z); b.v.g.position.set(b.x, b.y, b.z);
    W3.emit(b.x, b.y, b.z, 0xffd040, 4, 5, .36, 1.25);
  }
}
function updateFlow(dt) {
  phaseT += dt;
  const p = game.phase;
  const arena = inArena(), blend = 1-Math.exp(-dt*5.0);
  speedNow = lerp(speedNow, arena || p === 'align' ? 0 : p === 'warp' ? 90 : p === 'portal' ? 24 : 9, Math.min(1, dt*2.5));
  if (p === 'align') {
    const t = clamp(phaseT/.98,0,1); arenaView = 1-t*t*(3-2*t);
    if (t === 1) { resetShip(); setPhase('charged'); renderEq(); setGoalHint(); Audio.cheer(); }
  } else arenaView = lerp(arenaView,arena?1:0,blend);
  boss.y = lerp(boss.y, lerp(BOSS.y,2.2,arenaView),1-Math.exp(-dt*7.6));
  boss.z = lerp(boss.z, lerp(BOSS.z,-25,arenaView),1-Math.exp(-dt*7.6));
  if (p === 'beam') updateBeam();
  if (p === 'portal' && portal.on) {
    portal.z += speedNow * dt * 0.9;
    // the gate is wide and pulls the ship in as it arrives
    if (portal.z > -12) ship.y = lerp(ship.y, -.4, dt*1.8);
    if (portal.z >= -1.5) { setPhase('warp'); Audio.warp(); setHint(''); }
  }
  if (p === 'warp') updateWarp(dt);
}
function updateBeam() {
  const t = phaseT, m = nose(), dist = Math.hypot(BOSS.x - m.x, BOSS.y - m.y, boss.z + SHIELD_RADIUS - m.z);
  A.muzzle.position.set(m.x, m.y, m.z);
  if (t < 0.7) { // gather energy
    const k = t / 0.7; A.muzzle.material.opacity = k; A.muzzle.scale.setScalar(1 + k * 5);
    for (let i = 0; i < 4; i++) { const a = rnd(0, TAU), r = rnd(3, 5) * (1 - k * 0.6); W3.emit(m.x + Math.cos(a) * r, m.y + Math.sin(a) * r, m.z, 0xffd860, 1, 0.2, 0.3, 0.9, -Math.cos(a) * r * 3, -Math.sin(a) * r * 3, 0); }
    shake = Math.max(shake, k * 0.25); return;
  }
  if (!A.beam.visible) { A.beam.visible = true; Audio.beam(); fovKick = 7; }
  const grow = clamp((t - 0.7) / 0.18, 0, 1), fade = clamp((2.0 - t) / 0.3, 0, 1), wobble = 1 + Math.sin(time * 40) * 0.08;
  A.beam.position.set(m.x, m.y, m.z); A.beam.lookAt(2 * m.x - BOSS.x, 2 * m.y - BOSS.y, 2 * m.z - (boss.z + SHIELD_RADIUS)); A.beam.scale.set(fade * wobble, fade * wobble, dist * grow);
  A.muzzle.material.opacity = fade; A.muzzle.scale.setScalar(5 * wobble);
  A.pulses.forEach((s, i) => { const u = (t * 2.2 + i / 4) % 1; s.position.set(lerp(m.x, BOSS.x, u), lerp(m.y, BOSS.y, u), lerp(m.z, boss.z + SHIELD_RADIUS, u)); s.scale.setScalar(4 + u * 2); s.material.opacity = grow * fade * 0.85; }); shake = Math.max(shake, 0.35 * fade);
  if (grow >= 1 && boss.shield && t > 1.05) breakShield();
  if (grow >= 1) W3.emit(BOSS.x + rnd(-1, 1), BOSS.y + rnd(-1, 1), boss.z + 8, 0xffc040, 4, 18, 0.6, 1.6);
  if (t < 2.1) return;
  A.beam.visible = false; A.muzzle.material.opacity = 0; A.pulses.forEach((s) => (s.material.opacity = 0));
  if (game.round === ROUNDS - 1 && game.layer === 0) return nextShield();
  setPhase('finish'); renderEq(); setGoalHint();
}
function updateWarp(dt) {
  warp = Math.min(1, phaseT / 1.3); const k = Math.min(1, dt * 5);
  ship.x = lerp(ship.x, 0, k); ship.y = lerp(ship.y, -0.4, k); ship.tx = ship.x; ship.tz = ship.z; ship.z -= dt * 26 * warp; ship.scale = 1 - warp * 0.75;
  portal.z = lerp(portal.z, -16, k);
  for (let i = 0; i < 6; i++) { const a = rnd(0, TAU); W3.emit(Math.cos(a) * 9, Math.sin(a) * 6, -26, 0x9ff4ff, 1, 1, 0.45, 1.4, -Math.cos(a) * 6, -Math.sin(a) * 4, 60); }
  hud.flash.style.opacity = clamp((warp - 0.7) / 0.3, 0, 1);
  if (warp < 1) return;
  const next = game.round + 1; setProgress(next); Audio.star();
  if (next >= ROUNDS) { hud.flash.style.opacity = 0; return finish(); }
  buildRound(next); hud.flash.style.transition = 'opacity .7s'; hud.flash.style.opacity = 0; setTimeout(() => { hud.flash.style.transition = ''; }, 750);
}

/* ---------------------------------------------------------------- draw */
const inMenu = () => game.phase === 'menu' || game.phase === 'results';
function drawOrb(o) {
  const v = o.v, entry = Math.min(1,o.age/.32), size = (1.20+Math.max(0,-o.z)*.037)*(.55+.45*entry), bob = Math.sin(time*2+o.phase)*.17;
  v.draw(time,o.x,o.y+bob,o.z,size,entry,clamp(o.focus/.15,0,1),o.blocked);
}
function draw(dt) {
  const menu = inMenu(), beaming = game.phase === 'beam';
  const bob = Math.sin(time * 2.2) * 0.12;
  if (menu) { A.ship.position.set(0, -.85 + bob, 0); A.ship.rotation.set(.07 + Math.sin(time * .9) * .035, 2.31 + Math.sin(time * .43) * .16, Math.sin(time * 1.3) * .045); A.ship.scale.setScalar(1.27); }
  else {
    A.ship.position.set(ship.x, ship.y + bob, ship.z); A.ship.scale.setScalar(Math.max(.01,ship.scale*lerp(1.10,1.28,arenaView)));
    const roll = game.phase === 'warp' ? phaseT*phaseT*5 : clamp(-ship.turn*.21,-.45,.45);
    A.ship.rotation.set(inArena() ? -.13*Math.min(1,Math.hypot(ship.vx,ship.vz)/15.5) : 0,ship.yaw,roll);
  }
  const boost = game.phase === 'charged' || beaming || game.phase === 'warp';
  A.flameMat.uniforms.t.value = time; A.flameMat.uniforms.c.value.setHex(boost ? 0xffcc55 : 0xff7028);
  const thrust = inArena() ? Math.hypot(ship.vx,ship.vz) : speedNow;
  for (const { f, g } of A.flames) { const len = .7 + Math.min(thrust/13,1.45) + (boost ? .68 : 0); f.scale.set(1, 1, len * (.92 + Math.random() * .16)); g.material.color.setHex(boost ? 0xffc64f : 0xff7a32); g.scale.setScalar(1.35 + Math.random() * .2); }
  if (!menu && Math.random() < .66) W3.emit(ship.x+Math.sin(ship.yaw)*1.9,ship.y+bob,ship.z+Math.cos(ship.yaw)*1.9,boost?0xffcf53:0xff8840,1,.4,.30,.44,Math.sin(ship.yaw)*8,0,Math.cos(ship.yaw)*8);
  A.aura.material.opacity = !menu && boost ? .25 + Math.sin(time * 9) * .08 : 0;
  A.exhaust(dt,time,thrust,boost,!menu,inArena());
  W3.engineLight.position.copy(A.ship.position);
  W3.engineLight.position.y -= .26;
  W3.engineLight.position.x += menu ? 0 : Math.sin(ship.yaw)*1.72;
  W3.engineLight.position.z += menu ? .12 : Math.cos(ship.yaw)*1.72;
  W3.engineLight.color.setHex(boost ? 0xffbc51 : 0xff7a38);
  W3.engineLight.intensity = (boost ? 33 : 22) * (.96 + .04*Math.sin(time*22));
  W3.deckLighting(A.ship.position.x,A.ship.position.z,boost,game.phase !== 'warp' || warp < .68,menu?0:ship.yaw);
  // Light sources follow the action instead of washing the entire frame with glow.
  const light = W3.eventLight, phase = game.phase;
  const sceneIntensity = phase === 'beam' ? .72 : phase === 'charged' ? .84 : .96;
  W3.scene.backgroundIntensity = lerp(W3.scene.backgroundIntensity, sceneIntensity, Math.min(1, dt * 5));
  light.intensity = 0;
  if (phase === 'beam') {
    light.color.copy(reactorGold);
    if (phaseT < .88) { light.position.set(ship.x,ship.y+.6,-2.8); light.intensity = Math.min(phaseT*42,28); }
    else { light.position.set(BOSS.x-2,BOSS.y+2,boss.z+7); light.intensity = 120 * Math.max(0,1.8-phaseT); }
  } else if (phase === 'boom') {
    light.color.copy(reactorGold);
    light.position.set(BOSS.x,BOSS.y,boss.z+6);
    light.intensity = 130 * Math.max(0,1-phaseT);
  } else if (portal.on) {
    light.color.copy(reactorBlue); light.position.set(0,.5,portal.z+3);
    light.intensity = Math.min(35, Math.max(0,portal.z-FAR)*2);
  }
  if (game.phase === 'charged') { const a = time * 7; W3.emit(ship.x + Math.cos(a) * 2.2, ship.y + Math.sin(a) * 1.4, -0.4, 0xffd040, 2, 0.5, 0.45, 0.8); }
  // the monkey turns round and cheers when the boss goes down
  const cheer = game.phase === 'boom' || menu;
  A.pilot.head.rotation.y = lerp(A.pilot.head.rotation.y, game.phase === 'boom' ? Math.PI : menu ? Math.sin(time * 1.1) * 0.3 : clamp(-ship.vx * 0.05, -0.6, 0.6), Math.min(1, dt * 8));
  for (const [arm, s] of [[A.pilot.armL, 1], [A.pilot.armR, -1]]) { const wave = cheer && (!menu || s < 0); arm.rotation.x = lerp(arm.rotation.x, wave ? 2 + Math.sin(time * 9) * 0.3 : 0, Math.min(1, dt * 9)); arm.rotation.z = lerp(arm.rotation.z, wave ? s * 0.5 : 0, Math.min(1, dt * 9)); }

  for (const o of game.orbs) drawOrb(o);
  A.collector.forEach(m => {
    const lit = !menu && game.picked !== null;
    m.material.color.set(lit ? ORB_COLORS[colIdx(game.picked)] : 0x233342);
    m.material.emissive.copy(m.material.color); m.material.emissiveIntensity = lit ? 1.25 : .06;
  });

  /* boss */
  const up = !menu && boss.alive; A.boss.visible = up;
  if (up) {
    boss.wobble = Math.max(0, boss.wobble - dt); boss.ripple += dt * 2;
    const j = boss.wobble * 0.5, x = BOSS.x + Math.sin(time * 45) * j, y = boss.y + Math.sin(time * 1.1) * 0.5 + Math.cos(time * 38) * j;
    A.boss.position.set(x, y, boss.z); A.bossBody.rotation.set(Math.sin(time * 0.7) * 0.05, Math.sin(time * 0.5) * 0.14 + (ship.x - BOSS.x) * 0.012, Math.sin(time * 0.9) * 0.04);
    const scared = !boss.shield;
    for (const e of A.eyes) { e.pupil.position.x = e.x + clamp(ship.x / 22, -0.35, 0.35) + (scared ? Math.sin(time * 30) * 0.08 : 0); e.pupil.scale.setScalar(scared ? 0.65 : 1); e.brow.rotation.z = Math.PI / 2 + e.sx * (scared ? -0.35 : 0.4); e.brow.position.y = scared ? 3.0 : 2.75; }
    A.mouth.scale.set(scared ? 0.55 : 1, scared ? 0.9 + Math.abs(Math.sin(time * 9)) * 0.5 : 1, 1);
    A.shield.visible = boss.shield; A.shieldMat.uniforms.t.value = time; A.shieldMat.uniforms.hit.value = boss.ripple;
  }
  /* portal */
  A.gate.visible = !menu && portal.on;
  if (A.gate.visible) {
    const open = clamp((portal.z - FAR) / 14, 0, 1); A.gate.position.set(0, 0.2, portal.z); A.gate.scale.setScalar(Math.max(0.01, open * 1.9)); A.gm.rotation.z = time * 0.6;
    A.swirlMat.uniforms.t.value = time; A.swirlMat.uniforms.o.value = open;
    A.gateArcs.forEach((arc,i) => { arc.rotation.z = time * (i ? -1.15 : 1.35) + i*2; });
    for (let i = 0; i < 3; i++) { const a = rnd(0, TAU); W3.emit(Math.cos(a) * 6 * open, 0.2 + Math.sin(a) * 6 * open, portal.z + 0.5, 0x7aeaff, 1, 1.5, 0.6, 1.1); }
  }
}

/* ---------------------------------------------------------------- camera: behind and above the ship */
const view = { w: 800, h: 450 };
function updateCamera(dt) {
  const cam = W3.camera; shake = Math.max(0, shake - dt * 1.6); fovKick = Math.max(0, fovKick - dt * 14);
  let fov = 55 + fovKick + warp * (game.phase === 'warp' ? 38 : 0);
  if (inMenu()) {
    fov = 45; cam.position.set(Math.sin(time * .25) * .37, 1.65, 9.55); cam.lookAt(0, -.69, -1.65);
    cam.setViewOffset(view.w, view.h, -view.w * 0.23, 0, view.w, view.h);
  } else {
    cam.clearViewOffset();
    // A stable oblique view keeps the whole answer arena visible even on a U-turn.
    const narrow = Math.max(0,1.55-cam.aspect)*4.0;
    cam.position.set(lerp(ship.x*.32,0,arenaView),lerp(2.1,12.3+narrow*.7,arenaView),lerp(12.9,20.5+narrow,arenaView));
    cam.lookAt(lerp(ship.x*.20,0,arenaView),lerp(.25,HOVER_Y,arenaView),lerp(-14,-9.8,arenaView));
  }
  cam.fov = fov;
  cam.position.x += (Math.random() - 0.5) * shake * 0.9; cam.position.y += (Math.random() - 0.5) * shake * 0.9;
  cam.updateProjectionMatrix();
  W3.fitBackdrop(cam.aspect,inMenu()?Math.sin(time*.25)*.3:-ship.x/AX,inMenu()?0:-ship.y/4,inMenu()?0:arenaView);
  W3.pMat.uniforms.uPx.value = (view.h * dpr) / (2 * Math.tan((cam.fov * Math.PI) / 360));
}

/* ---------------------------------------------------------------- flow */
function finish() {
  setPhase('results'); app.classList.add('menu'); const m = game.mistakes, stars = m <= 1 ? 3 : m <= 4 ? 2 : 1;
  clearField(); Audio.win(); Audio.confetti(); $('resultstars').innerHTML = [1, 2, 3].map((i) => `<span class="${i <= stars ? '' : 'off'}">⭐</span>`).join('');
  $('resulttext').innerHTML = 'நீங்கள் செய்த கணக்குகள்<span>' + game.made.map((e) => `<b>${e}</b>`).join('') + '</span>'; setHint(''); portal.on = false; warp = 0; speedNow = 8; $('results').classList.add('show');
}
function resetInput() { input.drag = null; input.keys.clear(); hud.fire.classList.remove('down'); }
function stopAll() { clearField(); setHint(''); resetInput(); hud.toast.classList.remove('show'); hud.zone.classList.remove('show'); hud.flash.style.opacity = 0; A.beam.visible = false; A.muzzle.material.opacity = 0; A.pulses.forEach((s) => (s.material.opacity = 0)); portal.on = false; warp = 0; game.paused = false; shake = 0; for (const id of ['start', 'results', 'pausemenu']) $(id).classList.remove('show'); }
function startMission(age, level = 0) {
  stopAll(); Object.assign(game, { age, cfg: AGES[age], level, mistakes: 0, made: [] }); app.classList.remove('menu'); setProgress(0); buildRound(0); Audio.resume();
}
function toMenu() { stopAll(); setPhase('menu'); speedNow = 8; W3.setSector(0); app.classList.add('menu'); $('start').classList.add('show'); }

/* ---------------------------------------------------------------- input: drag anywhere to move the ship, button to shoot */
const ray = new Raycaster(), screenPoint = new Vector2(), hoverPlane = new Plane(new Vector3(0,1,0),-HOVER_Y);
const fromPointer = new Vector3(), toPointer = new Vector3();
function projectPointer(x,y,target) {
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  screenPoint.set(clamp((x-r.left)/r.width,-.1,1.1)*2-1,1-clamp((y-r.top)/r.height,.29,.97)*2);
  ray.setFromCamera(screenPoint,W3.camera);
  return ray.ray.intersectPlane(hoverPlane,target);
}
canvas.addEventListener('pointerdown', (e) => {
  Audio.resume();
  if (!inArena() || input.drag || game.paused) return;
  input.drag = { id:e.pointerId,x:e.clientX,y:e.clientY }; canvas.setPointerCapture?.(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  const d = input.drag; if (!d || e.pointerId !== d.id || !inArena()) return;
  if (projectPointer(d.x,d.y,fromPointer) && projectPointer(e.clientX,e.clientY,toPointer)) {
    ship.tx = clamp(ship.tx+toPointer.x-fromPointer.x,-AX,AX);
    ship.tz = clamp(ship.tz+toPointer.z-fromPointer.z,Z_MIN,Z_MAX);
  }
  d.x=e.clientX; d.y=e.clientY;
});
const endDrag = (e) => { if (input.drag?.id === e.pointerId) input.drag = null; };
for (const ev of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(ev,endDrag);
// a full charge turns the button into the power shot
function press() {
  Audio.resume(); if (game.paused) return;
  if (game.phase === 'charged') powerShot(); else if (game.phase === 'finish') finalShot();
}
hud.fire.addEventListener('click', press);
window.addEventListener('keydown', (e) => { input.keys.add(e.code); if (e.code === 'Space' && !inMenu()) { e.preventDefault(); if (!e.repeat) press(); } });
window.addEventListener('keyup', (e) => { input.keys.delete(e.code); });
window.addEventListener('contextmenu', (e) => e.preventDefault());

document.querySelectorAll('.age').forEach((b) => b.addEventListener('click', () => { Audio.resume(); Audio.click(); startMission(b.dataset.age, 0); }));
$('again').addEventListener('click', () => { Audio.click(); startMission(game.age, game.level + 1); });
$('tomenu').addEventListener('click', () => { Audio.click(); toMenu(); }); $('restart').addEventListener('click', () => { Audio.click(); toMenu(); });
const pause = () => { if (inMenu()) return; game.paused = true; resetInput(); Audio.scene('paused'); $('pausemenu').classList.add('show'); };
$('pause').addEventListener('click', () => { pause(); Audio.click(); });
$('resume').addEventListener('click', () => { game.paused = false; $('pausemenu').classList.remove('show'); Audio.scene(game.phase); Audio.click(); });
$('mute').addEventListener('click', () => { Audio.setMuted(!Audio.muted); $('mute').textContent = `SOUND: ${Audio.muted ? 'OFF' : 'ON'}`; });
$('music').addEventListener('click', () => { Audio.setMusic(!Audio.musicOn); $('music').textContent = `MUSIC: ${Audio.musicOn ? 'ON' : 'OFF'}`; });
document.addEventListener('visibilitychange', () => { if (document.hidden && !game.paused) pause(); });
window.addEventListener('blur', resetInput);
/* ---------------------------------------------------------------- loop */
const high = params.get('quality') === 'high';
const low = params.get('quality') === 'low' || matchMedia('(pointer: coarse)').matches;
let dpr = 1, sizeKey = '', needsResize = true, portrait = false, contextLost = false;
const status = (message = '') => { const el = $('loading'); el.textContent = message; el.hidden = !message; };
const resizeNextFrame = () => { needsResize = true; };
function resize() {
  needsResize = false;
  const w = Math.max(1, app.clientWidth), h = Math.max(1, app.clientHeight);
  portrait = h > w; document.body.classList.toggle('portrait', portrait);
  if (portrait) { pause(); return; }
  const pixelRatio = Math.min(window.devicePixelRatio || 1, W3.composer ? 1.5 : low ? 1 : 1.25);
  const key = `${w}:${h}:${pixelRatio}`;
  if (key === sizeKey) return;
  sizeKey = key; view.w = w; view.h = h; dpr = pixelRatio;
  W3.setSize(w, h, dpr);
  updateCamera(0);
}
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault(); contextLost = true; pause();
  status('3D காட்சி தடைப்பட்டது. மீளக் காத்திருக்கவும் அல்லது பக்கத்தை Refresh செய்யுங்கள்.');
});
canvas.addEventListener('webglcontextrestored', () => {
  contextLost = false; sizeKey = ''; resizeNextFrame(); if (W3) status();
});
let last = performance.now(), ema = 1 / 60, frames = 0;
function step(dt) {
  time += dt;
  for (const t of [...timers]) if ((t.t -= dt) <= 0) { const i = timers.indexOf(t); if (i >= 0) { timers.splice(i, 1); t.fn(); } }
  if (moving()) {
    updateShip(dt); updateFlow(dt);
    if (moving()) { updateOrbs(dt); updateBullets(dt); Audio.engineLevel((inArena()?Math.hypot(ship.vx,ship.vz):speedNow)/24,Math.min(1,Math.abs(ship.turn))); }
  }
  draw(dt); updateCamera(dt); W3.updateEffects(dt); W3.updateScenery(dt,inMenu()?5:inArena()?0:speedNow);
}
function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.max(.001, (now - last) / 1000); last = now;
  if (contextLost || document.hidden) return;
  if (needsResize) resize();
  if (portrait) return;
  ema = lerp(ema, elapsed, .05);
  if (DEBUG && ++frames % 30 === 0) $('fps').textContent = `${(1 / ema).toFixed(0)} fps · ${W3.composer ? 'bloom' : 'direct'}`;
  if (!game.paused) step(Math.min(elapsed, .05));
  if (W3.composer) W3.composer.render(); else W3.renderer.render(W3.scene, W3.camera);
}

(async function boot() {
  W3 = await createWorld(canvas, { enableBloom: high, mobile: low }); A = createActors(W3);
  W3.setSector(0); renderEq(); window.addEventListener('resize', resizeNextFrame); setProgress(0);
  if (DEBUG) $('fps').style.display = 'block';
  if (!contextLost) status();
  app.classList.add('menu'); $('start').classList.add('show'); requestAnimationFrame(frame);
  // read-only hook for automated tests
  const at = o => ({x:+o.x.toFixed(2),y:+o.y.toFixed(2),z:+o.z.toFixed(2)});
  window.__fly = { state: () => ({phase:game.phase,round:game.round,layer:game.layer,question:game.addends.slice(),picked:game.picked,mistakes:game.mistakes,made:game.made.slice(),
    ship:{...at(ship),yaw:+ship.yaw.toFixed(2),screen:frac(ship.x,ship.y,ship.z)},fps:1/ema,quality:W3.composer?2:low?0:1,
    orbs:game.orbs.map(o=>({v:o.value,...at(o),screen:frac(o.x,o.y,o.z)}))}) };
})().catch((error) => {
  console.error(error);
  status('3D Game தொடங்கவில்லை. பக்கத்தை Refresh செய்யுங்கள் அல்லது வேறு browser-ல் திறக்கவும்.');
});
