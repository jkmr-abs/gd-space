/* ================================================================== audio (WebAudio synth: sfx + engine + music, no files) */
export const Audio = (() => {
  let ctx = null, master, sfxBus, musBus, wet, engGain, engFilt, started = false, muted = false, musicOn = true, nextBeat = 0, beat = 0, timer = 0, section = 'menu';
  const ducks = { merge: .61, beam: .32, final: .41, boom: .30, warp: .67, paused: .32 };
  const musicLevel = () => musicOn ? .34 * (ducks[section] ?? 1) : 0;
  const mix = () => { if (ctx) musBus.gain.setTargetAtTime(musicLevel(), ctx.currentTime, .14); };
  const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
  function init() {
    if (ctx) return; try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -17; comp.ratio.value = 4; master = ctx.createGain(); master.gain.value = muted ? 0 : .84; master.connect(comp); comp.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = .83; sfxBus.connect(master); musBus = ctx.createGain(); musBus.gain.value = musicLevel(); musBus.connect(master);
    const len = ctx.sampleRate * 2.4, ir = ctx.createBuffer(2, len, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    const conv = ctx.createConvolver(); conv.buffer = ir; wet = ctx.createGain(); wet.gain.value = 0.3; conv.connect(wet); wet.connect(master); sfxBus._conv = conv;
    const sendMusic = ctx.createGain(); sendMusic.gain.value = .44; musBus.connect(sendMusic); sendMusic.connect(conv);
  }
  const resume = () => { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); if (ctx && !started) { started = true; engine(); music(); } };
  function send(node, bus, rev = 0.25) { node.connect(bus); if (rev && bus._conv) { const g = ctx.createGain(); g.gain.value = rev; node.connect(g); g.connect(bus._conv); } }
  function tone(f, dur, { type = 'sine', vol = 0.2, to = null, at = 0, att = 0.008, bus = null, rev = 0.25, det = 0, lp = 0 } = {}) {
    if (!ctx || muted) return; const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (det) o.detune.value = det; if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); let n = o; if (lp) { const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = lp; o.connect(f2); n = f2; } n.connect(g); send(g, bus || sfxBus, rev); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, { type = 'bandpass', f0 = 800, f1 = 800, q = 1, vol = 0.2, at = 0, att = 0.01, rev = 0.15, bus = null } = {}) {
    if (!ctx || muted) return; const t = ctx.currentTime + at, n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = buf; const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); send(g, bus || sfxBus, rev); s.start(t);
  }
  function engine() {
    if (!ctx) return; const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(); o1.type = 'sawtooth'; o2.type = 'triangle'; o1.frequency.value = 52; o2.frequency.value = 78; engFilt = ctx.createBiquadFilter(); engFilt.type = 'lowpass'; engFilt.frequency.value = 320; engGain = ctx.createGain(); engGain.gain.value = muted ? 0 : 0.05;
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 7; lg.gain.value = 40; lfo.connect(lg); lg.connect(engFilt.frequency); o1.connect(engFilt); o2.connect(engFilt); engFilt.connect(engGain); engGain.connect(sfxBus); o1.start(); o2.start(); lfo.start();
  }
  // Original 8-bar station loop: low pulses, slow pads and a sparse signal motif.
  const score = [
    [38,[57,60,64,69],[[1,69],[5,72],[7,76]]], [38,[53,60,64,67],[[3,67],[6,65]]],
    [46,[53,57,60,65],[[1,65],[5,69]]], [43,[55,58,62,65],[[2,74]]],
    [38,[57,60,64,69],[[1,69],[4,74],[7,76]]], [41,[57,60,67,69],[[3,72],[6,67]]],
    [46,[55,60,62,65],[[1,70],[4,65]]], [45,[55,58,62,64],[[2,64],[6,67]]],
  ];
  function music() { if (!ctx) return; nextBeat = ctx.currentTime + .1; beat = 0; clearInterval(timer); timer = setInterval(schedule, 85); }
  function schedule() {
    if (!ctx || ctx.state !== 'running' || !musicOn || muted) return;
    if (nextBeat < ctx.currentTime) nextBeat = ctx.currentTime + .024;
    const spb = 60 / 88 / 2;
    while (nextBeat < ctx.currentTime + .17) {
      const i = beat % 8, [root,chord,phrase] = score[Math.floor(beat/8) % score.length], t = nextBeat - ctx.currentTime;
      const flight = !['menu','paused','results'].includes(section);
      const radiant = ['charged','portal','warp'].includes(section);
      if (i === 0) {
        chord.forEach((n,k) => tone(NOTE(n-12), 3.15, { type:k===0?'sine':'triangle', vol:.066, at:t+k*.05, att:.59, bus:musBus, det:(k-1.5)*3, lp:880 }));
        tone(NOTE(root+12), 2.8, {type:'sine',vol:.050,at:t+.07,att:.40,bus:musBus});
      }
      if (i===0 || i===3 || i===5) tone(NOTE(root+(i===5?12:0)), i===0?.56:.27,{type:'sine',vol:flight?(i===0?.21:.13):.09,at:t,att:.04,bus:musBus});
      for(const [at,n] of phrase) if(i===at) {
        tone(NOTE(n),.83,{type:'triangle',vol:radiant?.105:.072,at:t,att:.022,bus:musBus,lp:2000});
        tone(NOTE(n+12),.26,{type:'sine',vol:.024,at:t+.04,bus:musBus});
        tone(NOTE(n),.37,{type:'sine',vol:.019,at:t+spb*.75,bus:musBus});
      }
      if (flight && (i===2 || i===6)) noise(.073,{type:'bandpass',f0:1850,f1:640,q:.8,vol:.037,at:t,bus:musBus});
      nextBeat+=spb; beat++;
    }
  }
  return {
    resume, get muted() { return muted; }, get musicOn() { return musicOn; },
    setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : .84, ctx.currentTime, .016); },
    setMusic(m) { musicOn = m; mix(); },
    scene(p) { section = p; mix(); if (engGain && ['menu','paused','results'].includes(p)) engGain.gain.setTargetAtTime(.014,ctx.currentTime,.16); },
    engineLevel(v, turn=0) { if (engGain && ctx && !muted) { engGain.gain.setTargetAtTime(.021 + v*.044 + turn*.012,ctx.currentTime,.14); engFilt.frequency.setTargetAtTime(170 + v*320 + turn*180,ctx.currentTime,.11); } },
    click() { tone(660, 0.07, { type: 'square', vol: 0.05, rev: 0.1 }); },
    capture(n) { const b = 72 + n * 5; [0, 4, 7, 12].forEach((s, i) => tone(NOTE(b + s), 0.28, { type: 'triangle', vol: 0.14, at: i * 0.05, rev: 0.4 })); tone(NOTE(b + 24), 0.5, { type: 'sine', vol: 0.06, at: 0.2, rev: 0.6 }); },
    laser() { tone(1500, 0.16, { type: 'sawtooth', vol: 0.07, to: 260, rev: 0.2, lp: 4000 }); tone(2200, 0.1, { type: 'square', vol: 0.03, to: 500, rev: 0.1 }); },
    boom() { noise(0.55, { type: 'lowpass', f0: 2400, f1: 90, q: 0.7, vol: 0.4, rev: 0.3 }); tone(120, 0.4, { type: 'sine', vol: 0.35, to: 38, rev: 0.1 }); noise(0.2, { type: 'highpass', f0: 3000, f1: 900, vol: 0.12, at: 0.02 }); },
    bump() { tone(110, 0.25, { type: 'sine', vol: 0.4, to: 48, rev: 0.1 }); noise(0.18, { type: 'lowpass', f0: 900, f1: 120, vol: 0.2 }); tone(220, 0.15, { type: 'square', vol: 0.05, to: 120 }); },
    shield() { tone(880, 0.35, { type: 'sine', vol: 0.1, to: 330, rev: 0.5 }); tone(1320, 0.3, { type: 'triangle', vol: 0.05, to: 440, rev: 0.5 }); },
    shieldDown() { [0, 3, 7, 10, 14].forEach((s, i) => tone(NOTE(76 + s), 0.3, { type: 'triangle', vol: 0.09, at: i * 0.05, rev: 0.5 })); },
    mergeStart() { tone(160, 0.95, { type: 'sawtooth', vol: 0.09, to: 1400, rev: 0.4, lp: 2400 }); noise(0.95, { type: 'bandpass', f0: 400, f1: 4500, q: 2, vol: 0.12, rev: 0.4 }); },
    mergeHit() { noise(0.4, { type: 'bandpass', f0: 3000, f1: 400, q: 1.2, vol: 0.18 }); [0, 4, 7, 12, 16].forEach((s, i) => tone(NOTE(72 + s), 0.7, { type: 'triangle', vol: 0.12, at: i * 0.04, rev: 0.6 })); tone(NOTE(48), 0.6, { type: 'sine', vol: 0.3, to: NOTE(36), rev: 0.1 }); },
    count(i) { tone(NOTE(72 + [0, 2, 4, 5, 7, 9, 11][i % 7] + 12 * Math.floor(i / 7)), 0.16, { type: 'triangle', vol: 0.13, rev: 0.3 }); },
    cheer() { [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => tone(NOTE(74 + s), 0.18, { type: 'square', vol: 0.045, at: i * 0.07, rev: 0.3, lp: 2800 })); },
    reject() { tone(330, 0.3, { type: 'triangle', vol: 0.16, to: 170, rev: 0.3 }); tone(247, 0.35, { type: 'triangle', vol: 0.12, to: 120, at: 0.12, rev: 0.3 }); },
    dock() { tone(180, 0.2, { type: 'sine', vol: 0.4, to: 60, rev: 0.1 }); [0, 7, 12].forEach((s, i) => tone(NOTE(79 + s), 0.5, { type: 'triangle', vol: 0.1, at: 0.08 + i * 0.07, rev: 0.6 })); noise(0.3, { type: 'bandpass', f0: 5000, f1: 1000, vol: 0.1, at: 0.05 }); },
    gateOpen() { noise(1.3, { type: 'bandpass', f0: 250, f1: 3600, q: 1.1, vol: 0.28, att: 0.5, rev: 0.4 }); [0, 4, 7, 11, 12].forEach((s, i) => tone(NOTE(60 + s), 1.4, { type: 'triangle', vol: 0.09, at: i * 0.1, att: 0.1, rev: 0.7 })); tone(NOTE(36), 1.2, { type: 'sine', vol: 0.3, to: NOTE(48), rev: 0.2 }); },
    warp() { noise(1.5, { type: 'bandpass', f0: 200, f1: 5200, q: 0.9, vol: 0.34, att: 0.7, rev: 0.4 }); tone(120, 1.3, { type: 'sawtooth', vol: 0.12, to: 1800, rev: 0.3, lp: 3000 }); },
    win() { [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => tone(NOTE(67 + s), 0.5, { type: 'triangle', vol: 0.14, at: i * 0.1, rev: 0.6 })); [0, 4, 7].forEach((s) => tone(NOTE(55 + s), 1.6, { type: 'sine', vol: 0.1, at: 0.7, rev: 0.7 })); },
    ding() { tone(1760, 0.4, { type: 'sine', vol: 0.14, rev: 0.6 }); tone(2637, 0.3, { type: 'sine', vol: 0.06, rev: 0.6 }); noise(0.05, { type: 'highpass', f0: 5000, f1: 5000, vol: 0.08 }); },
    beam() { noise(1.3, { type: 'bandpass', f0: 1800, f1: 500, q: 0.8, vol: 0.4, rev: 0.4 }); tone(90, 1.3, { type: 'sawtooth', vol: 0.2, to: 60, lp: 700, rev: 0.2 }); tone(660, 1.2, { type: 'square', vol: 0.05, to: 990, lp: 3000, rev: 0.4 }); },
    shatter() { noise(0.6, { type: 'highpass', f0: 6000, f1: 2500, vol: 0.2, rev: 0.6 }); for (let i = 0; i < 12; i++) tone(1400 + Math.random() * 2600, 0.18, { type: 'triangle', vol: 0.05, at: Math.random() * 0.35, rev: 0.7 }); },
    explode() { noise(1.6, { type: 'lowpass', f0: 3000, f1: 60, q: 0.6, vol: 0.55, rev: 0.5 }); tone(100, 1.1, { type: 'sine', vol: 0.5, to: 28, rev: 0.2 }); noise(0.4, { type: 'highpass', f0: 4000, f1: 800, vol: 0.2 }); },
    confetti() { for (let i = 0; i < 16; i++) tone(NOTE(84 + [0, 2, 4, 7, 9][i % 5] + (i > 7 ? 12 : 0)), 0.22, { type: 'sine', vol: 0.05, at: i * 0.045, rev: 0.6 }); },
    star() { tone(NOTE(88), 0.5, { type: 'sine', vol: 0.09, rev: 0.6 }); tone(NOTE(95), 0.5, { type: 'sine', vol: 0.06, at: 0.06, rev: 0.6 }); },
  };
})();

