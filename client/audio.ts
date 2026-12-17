// All sounds and the elevator music are synthesised at runtime with WebAudio (no third-party audio files,
// so there are no licence questions). See ASSETS.md.

type Wave = OscillatorType;
const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

export type MusicMode = 'off' | 'lobby' | 'car';

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode; private sfxBus!: GainNode; private musicBus!: GainNode; private musicMode!: GainNode;
  private noiseBuf!: AudioBuffer;
  private hum: { osc: OscillatorNode; gain: GainNode } | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private nextBeat = 0; private step = 0; private mode: MusicMode = 'off';
  private melodyNote = 7;
  vol = { master: 0.8, music: 0.7, sfx: 0.9 };
  muted = false;

  constructor() {
    try {
      const v = JSON.parse(localStorage.getItem('m303.audio') ?? 'null');
      if (v) { this.vol = { ...this.vol, ...v.vol }; this.muted = !!v.muted; }
    } catch { /* ignore */ }
  }

  /** Must be called from a user gesture (click / key) because of browser autoplay rules. */
  unlock(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain(); this.sfxBus = ctx.createGain(); this.musicBus = ctx.createGain(); this.musicMode = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    this.sfxBus.connect(this.master); this.musicMode.connect(this.musicBus); this.musicBus.connect(this.master);
    this.master.connect(comp); comp.connect(ctx.destination);
    this.musicMode.gain.value = 0;
    const len = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    this.setMusic(this.mode);
  }

  private save(): void { try { localStorage.setItem('m303.audio', JSON.stringify({ vol: this.vol, muted: this.muted })); } catch { /* ignore */ } }
  applyVolumes(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol.master, t, 0.03);
    this.sfxBus.gain.setTargetAtTime(this.vol.sfx, t, 0.03);
    this.musicBus.gain.setTargetAtTime(this.vol.music, t, 0.03);
    this.save();
  }
  setVol(k: 'master' | 'music' | 'sfx', v: number): void { this.vol[k] = Math.min(1, Math.max(0, v)); this.applyVolumes(); }
  toggleMute(): boolean { this.muted = !this.muted; this.applyVolumes(); return this.muted; }

  // ---------- primitives ----------
  private tone(o: { type?: Wave; f0: number; f1?: number; dur: number; vol?: number; attack?: number; delay?: number; pan?: number; bus?: GainNode }): void {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + (o.delay ?? 0);
    const osc = c.createOscillator(); const g = c.createGain();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.f0, t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t + o.dur);
    const a = o.attack ?? 0.004; const v = o.vol ?? 0.3;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g);
    let out: AudioNode = g;
    if (o.pan) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); g.connect(p); out = p; }
    out.connect(o.bus ?? this.sfxBus);
    osc.start(t); osc.stop(t + o.dur + 0.05);
  }

  private noise(o: { dur: number; type?: BiquadFilterType; f0: number; f1?: number; q?: number; vol?: number; delay?: number; pan?: number; bus?: GainNode; attack?: number }): void {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + (o.delay ?? 0);
    const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = o.type ?? 'bandpass'; f.Q.value = o.q ?? 1;
    f.frequency.setValueAtTime(o.f0, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
    const g = c.createGain(); const v = o.vol ?? 0.3;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + (o.attack ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f); f.connect(g);
    let out: AudioNode = g;
    if (o.pan) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); g.connect(p); out = p; }
    out.connect(o.bus ?? this.sfxBus);
    src.start(t, Math.random() * 0.5); src.stop(t + o.dur + 0.05);
  }

  // ---------- sound effects ----------
  /** vol 0..1 (distance), pan -1..1 */
  play(name: string, vol = 1, pan = 0): void {
    if (!this.ctx || this.muted) return;
    const v = (x: number): number => x * vol;
    switch (name) {
      case 'step': this.noise({ dur: 0.05, f0: 300 + Math.random() * 200, q: 0.8, vol: v(0.12), pan }); break;
      case 'stepRoom': this.noise({ dur: 0.06, f0: 180 + Math.random() * 120, q: 0.6, type: 'lowpass', vol: v(0.2), pan }); break;
      case 'jump': this.tone({ type: 'square', f0: 200, f1: 420, dur: 0.12, vol: v(0.08), pan }); break;
      case 'land': this.noise({ dur: 0.09, type: 'lowpass', f0: 500, f1: 120, vol: v(0.25), pan }); break;
      case 'swing': this.noise({ dur: 0.13, f0: 900, f1: 300, q: 2, vol: v(0.18), pan }); break;
      case 'hit': this.noise({ dur: 0.08, type: 'lowpass', f0: 1200, f1: 200, vol: v(0.35), pan }); this.tone({ type: 'square', f0: 160, f1: 55, dur: 0.12, vol: v(0.22), pan }); break;
      case 'bigHit': this.noise({ dur: 0.18, type: 'lowpass', f0: 900, f1: 80, vol: v(0.5), pan }); this.tone({ type: 'sawtooth', f0: 110, f1: 35, dur: 0.25, vol: v(0.4), pan }); break;
      case 'metal':
        this.tone({ type: 'triangle', f0: 740, f1: 700, dur: 0.22, vol: v(0.22), pan });
        this.tone({ type: 'triangle', f0: 1180, f1: 1130, dur: 0.16, vol: v(0.14), pan });
        this.noise({ dur: 0.05, type: 'highpass', f0: 3000, vol: v(0.2), pan }); break;
      case 'ricochet': this.tone({ type: 'sine', f0: 2400, f1: 700, dur: 0.18, vol: v(0.14), pan }); this.noise({ dur: 0.05, type: 'highpass', f0: 4000, vol: v(0.2), pan }); break;
      case 'shot': this.noise({ dur: 0.16, type: 'lowpass', f0: 3500, f1: 180, vol: v(0.55), pan }); this.tone({ type: 'sawtooth', f0: 320, f1: 50, dur: 0.14, vol: v(0.3), pan }); break;
      case 'snow': this.noise({ dur: 0.07, type: 'bandpass', f0: 1500, f1: 600, vol: v(0.2), pan }); this.tone({ type: 'sine', f0: 300, f1: 160, dur: 0.07, vol: v(0.12), pan }); break;
      case 'snowHit': this.noise({ dur: 0.1, type: 'lowpass', f0: 2500, f1: 500, vol: v(0.3), pan }); break;
      case 'empty': this.tone({ type: 'square', f0: 1700, dur: 0.025, vol: v(0.1), pan }); this.tone({ type: 'square', f0: 1100, dur: 0.03, vol: v(0.08), delay: 0.04, pan }); break;
      case 'death': this.tone({ type: 'sawtooth', f0: 420, f1: 45, dur: 0.55, vol: v(0.3), pan }); this.noise({ dur: 0.4, type: 'lowpass', f0: 2000, f1: 100, vol: v(0.3), pan }); break;
      case 'doorOpen': this.noise({ dur: 0.25, type: 'bandpass', f0: 300, f1: 700, q: 4, vol: v(0.12), pan }); this.tone({ type: 'square', f0: 90, f1: 60, dur: 0.08, vol: v(0.15), delay: 0.22, pan }); break;
      case 'doorClose': this.tone({ type: 'square', f0: 100, f1: 50, dur: 0.1, vol: v(0.25), pan }); this.noise({ dur: 0.12, type: 'lowpass', f0: 800, vol: v(0.2), pan }); break;
      case 'search': for (let i = 0; i < 4; i++) this.noise({ dur: 0.18, f0: 1500 + i * 200, q: 3, vol: v(0.1), delay: i * 0.5, pan }); break;
      case 'searchDone': this.tone({ type: 'triangle', f0: 523, dur: 0.1, vol: v(0.2), pan }); this.tone({ type: 'triangle', f0: 784, dur: 0.18, vol: v(0.2), delay: 0.09, pan }); break;
      case 'pickup': this.tone({ type: 'square', f0: 660, dur: 0.05, vol: v(0.1), pan }); this.tone({ type: 'square', f0: 990, dur: 0.09, vol: v(0.1), delay: 0.05, pan }); break;
      case 'heal': [523, 659, 784].forEach((f, i) => this.tone({ type: 'sine', f0: f, dur: 0.25, vol: v(0.2), delay: i * 0.08, pan })); break;
      case 'gift': [784, 988, 1175, 1568].forEach((f, i) => this.tone({ type: 'triangle', f0: f, dur: 0.4, vol: v(0.18), delay: i * 0.06, pan })); this.noise({ dur: 0.4, type: 'highpass', f0: 5000, vol: v(0.12), pan }); break;
      case 'summon': [1318, 1568, 1760, 2093].forEach((f, i) => this.tone({ type: 'sine', f0: f, dur: 0.3, vol: v(0.12), delay: i * 0.05, pan })); break;
      case 'bite': this.noise({ dur: 0.06, f0: 2000, q: 2, vol: v(0.2), pan }); break;
      case 'ding': this.tone({ type: 'sine', f0: 1320, dur: 0.9, vol: v(0.25), pan }); this.tone({ type: 'sine', f0: 1980, dur: 0.6, vol: v(0.1), pan }); break;
      case 'elevOpen': this.noise({ dur: 0.7, type: 'bandpass', f0: 200, f1: 500, q: 2, vol: v(0.1), pan }); this.tone({ type: 'sine', f0: 880, dur: 0.5, vol: v(0.15), pan }); break;
      case 'elevClose': this.noise({ dur: 0.5, type: 'bandpass', f0: 500, f1: 200, q: 2, vol: v(0.1), pan }); this.tone({ type: 'square', f0: 120, f1: 60, dur: 0.1, vol: v(0.2), delay: 0.45, pan }); break;
      case 'btn': this.tone({ type: 'square', f0: 900, dur: 0.035, vol: v(0.12), pan }); this.tone({ type: 'sine', f0: 1400, dur: 0.1, vol: v(0.08), delay: 0.02, pan }); break;
      case 'place': this.tone({ type: 'sine', f0: 140, f1: 50, dur: 0.4, vol: v(0.45), pan }); this.tone({ type: 'triangle', f0: 330, f1: 660, dur: 0.3, vol: v(0.15), delay: 0.05, pan }); break;
      case 'plate': this.tone({ type: 'triangle', f0: 520, f1: 480, dur: 0.2, vol: v(0.25), pan }); this.noise({ dur: 0.08, type: 'highpass', f0: 2500, vol: v(0.2), pan }); break;
      case 'plateBreak': this.noise({ dur: 0.3, type: 'bandpass', f0: 1800, f1: 300, vol: v(0.4), pan }); this.tone({ type: 'sawtooth', f0: 200, f1: 60, dur: 0.25, vol: v(0.25), pan }); break;
      case 'coreHit': this.tone({ type: 'sine', f0: 200, f1: 80, dur: 0.2, vol: v(0.4), pan }); this.tone({ type: 'triangle', f0: 880, f1: 600, dur: 0.2, vol: v(0.18), pan }); break;
      case 'coreDestroyed':
        [440, 330, 247, 165].forEach((f, i) => this.tone({ type: 'sawtooth', f0: f, f1: f * 0.5, dur: 0.9, vol: v(0.22), delay: i * 0.12 }));
        this.noise({ dur: 1.1, type: 'lowpass', f0: 3000, f1: 60, vol: v(0.5) }); break;
      case 'alarm': this.tone({ type: 'square', f0: 880, dur: 0.12, vol: v(0.1) }); this.tone({ type: 'square', f0: 660, dur: 0.12, vol: v(0.1), delay: 0.14 }); break;
      case 'ui': this.tone({ type: 'square', f0: 700, dur: 0.04, vol: v(0.08) }); break;
      case 'ready': this.tone({ type: 'triangle', f0: 660, dur: 0.08, vol: v(0.15) }); this.tone({ type: 'triangle', f0: 880, dur: 0.14, vol: v(0.15), delay: 0.07 }); break;
      case 'tick': this.tone({ type: 'sine', f0: 1000, dur: 0.06, vol: v(0.15) }); break;
      case 'go': this.tone({ type: 'sawtooth', f0: 440, dur: 0.4, vol: v(0.2) }); this.tone({ type: 'sawtooth', f0: 660, dur: 0.5, vol: v(0.2), delay: 0.1 }); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => this.tone({ type: 'triangle', f0: f, dur: 0.5, vol: v(0.25), delay: i * 0.14 })); break;
      case 'boom': this.noise({ dur: 0.35, type: 'lowpass', f0: 1800, f1: 60, vol: v(0.6), pan }); this.tone({ type: 'sine', f0: 90, f1: 30, dur: 0.35, vol: v(0.5), pan }); break;
      case 'flash': this.noise({ dur: 0.25, type: 'highpass', f0: 3000, vol: v(0.4), pan }); this.tone({ type: 'sine', f0: 2200, f1: 400, dur: 0.4, vol: v(0.15), pan }); break;
      case 'pop': this.noise({ dur: 0.15, type: 'bandpass', f0: 1200, f1: 400, vol: v(0.35), pan }); this.tone({ type: 'sine', f0: 600, f1: 200, dur: 0.1, vol: v(0.2), pan }); break;
      case 'trap': this.tone({ type: 'square', f0: 300, f1: 90, dur: 0.12, vol: v(0.3), pan }); this.noise({ dur: 0.1, type: 'highpass', f0: 3000, vol: v(0.25), pan }); break;
      case 'slip': this.tone({ type: 'sine', f0: 900, f1: 200, dur: 0.3, vol: v(0.2), pan }); break;
      case 'locked': this.tone({ type: 'square', f0: 140, dur: 0.06, vol: v(0.2), pan }); this.tone({ type: 'square', f0: 120, dur: 0.08, vol: v(0.2), delay: 0.09, pan }); break;
      case 'unlock': this.tone({ type: 'triangle', f0: 880, dur: 0.06, vol: v(0.2), pan }); this.tone({ type: 'triangle', f0: 1320, dur: 0.12, vol: v(0.2), delay: 0.07, pan }); break;
      case 'parry': this.tone({ type: 'triangle', f0: 1500, f1: 900, dur: 0.15, vol: v(0.3), pan }); this.noise({ dur: 0.08, type: 'highpass', f0: 4500, vol: v(0.25), pan }); break;
      case 'use': this.tone({ type: 'sine', f0: 440, f1: 660, dur: 0.15, vol: v(0.15), pan }); break;
      case 'blackout': this.tone({ type: 'sawtooth', f0: 220, f1: 40, dur: 0.9, vol: v(0.35) }); this.noise({ dur: 0.5, type: 'lowpass', f0: 800, f1: 60, vol: v(0.3) }); break;
      case 'pipe': this.tone({ type: 'sawtooth', f0: 70, f1: 50, dur: 1.4, vol: v(0.25) }); this.noise({ dur: 1.2, type: 'bandpass', f0: 600, f1: 300, vol: v(0.2) }); break;
      case 'stuck': this.tone({ type: 'square', f0: 200, f1: 60, dur: 0.5, vol: v(0.3) }); this.noise({ dur: 0.4, type: 'lowpass', f0: 500, vol: v(0.3) }); break;
      case 'chime': this.tone({ type: 'sine', f0: 523, dur: 0.8, vol: v(0.12), pan }); this.tone({ type: 'sine', f0: 659, dur: 0.7, vol: v(0.1), delay: 0.12, pan }); break;
      case 'midnight': for (let i = 0; i < 6; i++) this.tone({ type: 'sine', f0: 392, dur: 1.2, vol: v(0.25), delay: i * 0.9 }); break;
    }
  }

  /** Looping mechanical hum while the car moves, volume 0..1. */
  setHum(level: number): void {
    const c = this.ctx; if (!c) return;
    if (!this.hum) {
      const osc = c.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 52;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
      const g = c.createGain(); g.gain.value = 0;
      osc.connect(lp); lp.connect(g); g.connect(this.sfxBus); osc.start();
      this.hum = { osc, gain: g };
    }
    this.hum.gain.gain.setTargetAtTime(this.muted ? 0 : level * 0.12, c.currentTime, 0.2);
  }

  // ---------- elevator muzak ----------
  setMusic(mode: MusicMode): void {
    this.mode = mode;
    const c = this.ctx; if (!c) return;
    const target = mode === 'car' ? 1 : mode === 'lobby' ? 0.28 : 0;
    this.musicMode.gain.setTargetAtTime(target, c.currentTime, mode === 'off' ? 0.25 : 0.5); // soft fade in/out
    if (mode !== 'off' && !this.musicTimer) {
      this.nextBeat = c.currentTime + 0.1; this.step = 0;
      this.musicTimer = setInterval(() => this.scheduleMusic(), 100);
    } else if (mode === 'off' && this.musicTimer) {
      // keep the scheduler alive until the fade finishes
      setTimeout(() => { if (this.mode === 'off' && this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; } }, 1500);
    }
  }

  // Bossa-nova lounge loop: Cmaj7 | Am7 | Dm7 | G7, 8 eighth-notes per bar at 112 BPM.
  private static CHORDS: number[][] = [[48, 64, 67, 71, 74], [45, 60, 64, 67, 72], [50, 60, 65, 69, 72], [43, 59, 62, 65, 69]];
  private static SCALE: number[][] = [[60, 62, 64, 67, 71, 72, 74, 76], [57, 60, 62, 64, 67, 69, 72, 74], [57, 60, 62, 65, 69, 72, 74, 77], [55, 59, 62, 65, 67, 71, 74, 77]];
  private scheduleMusic(): void {
    const c = this.ctx; if (!c) return;
    const eighth = 60 / 112 / 2;
    while (this.nextBeat < c.currentTime + 0.4) {
      const t = this.nextBeat - c.currentTime;
      const pos = this.step % 8; const bar = Math.floor(this.step / 8) % 4;
      const chord = GameAudio.CHORDS[bar]; const scale = GameAudio.SCALE[bar];
      const bus = this.musicMode;
      // bass: root on 1, fifth on the "and" of 2 (bossa)
      if (pos === 0) this.tone({ type: 'sine', f0: mtof(chord[0] - 12), dur: eighth * 3, vol: 0.34, delay: t, bus });
      if (pos === 3) this.tone({ type: 'sine', f0: mtof(chord[0] - 5), dur: eighth * 3, vol: 0.28, delay: t, bus });
      if (pos === 4) this.tone({ type: 'sine', f0: mtof(chord[0] - 12), dur: eighth * 2, vol: 0.26, delay: t, bus });
      if (pos === 7) this.tone({ type: 'sine', f0: mtof(chord[0] - 5), dur: eighth * 1.5, vol: 0.22, delay: t, bus });
      // electric-piano comping
      if (pos === 0 || pos === 3 || pos === 5 || pos === 6) {
        for (const n of chord.slice(1)) {
          this.tone({ type: 'sine', f0: mtof(n), dur: eighth * 2.2, vol: 0.075, attack: 0.01, delay: t, bus });
          this.tone({ type: 'triangle', f0: mtof(n) * 2, dur: eighth * 0.9, vol: 0.02, attack: 0.005, delay: t, bus });
        }
      }
      // rim click + shaker
      if ([0, 3, 6].includes(pos)) this.noise({ dur: 0.03, type: 'highpass', f0: 2500, vol: 0.1, delay: t, bus });
      this.noise({ dur: 0.04, type: 'highpass', f0: 7000, vol: pos % 2 === 0 ? 0.06 : 0.035, delay: t, bus });
      // vibraphone-ish melody, sparse random walk on the chord scale
      if ((pos === 0 || pos === 2 || pos === 4 || pos === 5 || pos === 7) && Math.random() < 0.5) {
        const idx = Math.max(0, Math.min(scale.length - 1, this.melodyNote + Math.floor(Math.random() * 3) - 1));
        this.melodyNote = idx;
        const f = mtof(scale[idx] + 12);
        this.tone({ type: 'sine', f0: f, dur: eighth * 3, vol: 0.09, attack: 0.008, delay: t, bus });
        this.tone({ type: 'sine', f0: f * 4, dur: eighth * 0.8, vol: 0.015, attack: 0.004, delay: t, bus });
      }
      this.nextBeat += eighth; this.step++;
    }
  }
}
