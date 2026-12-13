import * as THREE from 'three';
import type { Game } from '../core/Game';

/**
 * All sound is synthesized at runtime with the Web Audio API — no audio files.
 *
 *  • SFX: small recipes built from oscillators + filtered noise, with distance attenuation,
 *    stereo panning relative to the camera, per-sound throttling and a global voice cap.
 *  • Music: a lookahead step sequencer (16th notes) playing procedural tracks
 *    (menu / battle / boss / victory / defeat). Battle and boss tracks add layers with combat intensity.
 */
type Wave = OscillatorType;
type Track = 'menu' | 'battle' | 'boss' | 'victory' | 'defeat' | 'none';

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const _d = new THREE.Vector3();

interface Song {
  bpm: number;
  loop: boolean;
  /** chord per bar: [root midi, ...intervals] */
  chords: number[][];
  bars: number;
  play(a: Audio, step: number, bar: number, t: number, chord: number[], intensity: number): void;
}

export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private vol = { master: 0.8, music: 0.6, sfx: 0.9 };
  private ducked = false;
  private last = new Map<string, number>();
  private voices = 0;
  private listener = new THREE.Vector3();
  private right = new THREE.Vector3(1, 0, 0);
  private hasListener = false;
  // music state
  private track: Track = 'none';
  private wanted: Track = 'none';
  private song: Song | null = null;
  private nextT = 0;
  private step = 0;
  private intensity = 0;
  private targetIntensity = 0;

  // ====================================================================== setup
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
    } catch {
      return;
    }
    const c = this.ctx;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    comp.connect(c.destination);
    this.master = c.createGain();
    this.master.connect(comp);
    this.sfxBus = c.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus = c.createGain();
    this.musicBus.connect(this.master);
    // 2 s of white noise shared by every noise voice
    this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.applyVolumes();
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
    if (this.wanted !== 'none') this.music(this.wanted);
  }

  setVolumes(master: number, music: number, sfx: number) {
    this.vol = { master, music, sfx };
    this.applyVolumes();
  }

  private applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.vol.master, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.vol.sfx * 0.9, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.vol.music * 0.5 * (this.ducked ? 0.35 : 1), t, 0.15);
  }

  duck(on: boolean) {
    this.ducked = on;
    this.applyVolumes();
  }

  // ====================================================================== per-frame
  update(dt: number, game: Game) {
    const L = game.level;
    if (L && (game.state === 'playing' || game.state === 'bossIntro' || game.state === 'paused')) {
      this.listener.copy(L.player.pos);
      this.right.set(Math.cos(game.rig.yaw), 0, -Math.sin(game.rig.yaw));
      this.hasListener = true;
      // combat intensity: engaged enemies near the player, bosses max it out
      let n = 0;
      for (const e of L.enemies) if (e.alive && e.state !== 'patrol' && e.pos.distanceToSquared(L.player.pos) < 45 * 45) n++;
      this.targetIntensity = L.boss?.alive ? 1 : Math.min(1, n / 4);
    } else {
      this.hasListener = false;
      this.targetIntensity = 0;
    }
    this.intensity += (this.targetIntensity - this.intensity) * Math.min(1, dt * 0.8);
    this.schedule();
  }

  // ====================================================================== SFX primitives
  private out(vol: number, pos?: THREE.Vector3): AudioNode | null {
    const c = this.ctx!;
    let g = vol;
    let pan = 0;
    if (pos && this.hasListener) {
      _d.subVectors(pos, this.listener);
      const dist = _d.length();
      if (dist > 95) return null;
      g *= 1 / (1 + dist / 20);
      if (dist > 0.5) pan = Math.max(-1, Math.min(1, _d.dot(this.right) / dist)) * 0.75;
    }
    if (g < 0.01) return null;
    const gain = c.createGain();
    gain.gain.value = g;
    if (pan !== 0 && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      gain.connect(p);
      p.connect(this.sfxBus);
    } else gain.connect(this.sfxBus);
    return gain;
  }

  private tone(dest: AudioNode, f: number, f2: number, dur: number, type: Wave, vol: number, at = 0, attack = 0.005, filter = 0) {
    const c = this.ctx!;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2 !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (filter) {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = filter;
      o.connect(lp);
      lp.connect(g);
    } else o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
    this.track1(o, dur + at);
  }

  private noise(dest: AudioNode, dur: number, vol: number, type: BiquadFilterType, f: number, f2 = f, at = 0, q = 1, attack = 0.004) {
    const c = this.ctx!;
    const t = c.currentTime + at;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const flt = c.createBiquadFilter();
    flt.type = type;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(f, t);
    if (f2 !== f) flt.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(flt);
    flt.connect(g);
    g.connect(dest);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.02);
    this.track1(s, dur + at);
  }

  private track1(_n: AudioScheduledSourceNode, _dur: number) {
    this.voices++;
    _n.onended = () => this.voices--;
  }

  // ====================================================================== SFX recipes
  sfx(name: string, pos?: THREE.Vector3) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const now = c.currentTime;
    const gap = name === 'enemyShot' || name === 'hit' ? 0.05 : name.startsWith('explosion') ? 0.06 : 0.03;
    if (now - (this.last.get(name) ?? -1) < gap) return;
    if (this.voices > 48 && name !== 'ui') return;
    this.last.set(name, now);
    const R = Math.random;
    const o = (v: number) => this.out(v, pos);
    let d: AudioNode | null;
    switch (name) {
      case 'swing':
        if ((d = o(0.35))) this.noise(d, 0.13, 0.5, 'bandpass', 700 + R() * 200, 2600, 0, 1.4);
        break;
      case 'swingHeavy':
        if ((d = o(0.45))) {
          this.noise(d, 0.2, 0.55, 'bandpass', 450, 1800, 0, 1.2);
          this.tone(d, 140, 60, 0.18, 'sine', 0.4);
        }
        break;
      case 'hit':
        if ((d = o(0.3))) {
          this.tone(d, 320 + R() * 60, 110, 0.07, 'square', 0.25, 0, 0.002, 2400);
          this.noise(d, 0.05, 0.3, 'highpass', 2500);
        }
        break;
      case 'hitMelee':
        if ((d = o(0.5))) {
          this.noise(d, 0.11, 0.6, 'lowpass', 2200, 400);
          this.tone(d, 190, 55, 0.13, 'sine', 0.7);
        }
        break;
      case 'crit':
        if ((d = o(0.55))) {
          this.noise(d, 0.12, 0.6, 'lowpass', 3000, 500);
          this.tone(d, 220, 60, 0.15, 'sine', 0.7);
          this.tone(d, 1400, 2200, 0.12, 'triangle', 0.25, 0.01);
        }
        break;
      case 'block':
        if ((d = o(0.35))) {
          this.tone(d, 260, 240, 0.12, 'square', 0.2, 0, 0.002, 1800);
          this.tone(d, 393, 380, 0.12, 'square', 0.15, 0, 0.002, 1800);
          this.noise(d, 0.06, 0.2, 'highpass', 4000);
        }
        break;
      case 'cannon':
        if ((d = o(0.4))) {
          this.tone(d, 240, 70, 0.18, 'sawtooth', 0.35, 0, 0.002, 1400);
          this.noise(d, 0.14, 0.4, 'lowpass', 1600, 300);
        }
        break;
      case 'blaster':
        if ((d = o(0.25))) this.tone(d, 1300 + R() * 200, 300, 0.08, 'square', 0.22, 0, 0.002, 3500);
        break;
      case 'missile':
        if ((d = o(0.3))) {
          this.noise(d, 0.4, 0.35, 'bandpass', 1600, 500, 0, 2);
          this.tone(d, 300, 520, 0.25, 'sawtooth', 0.12, 0, 0.01, 1200);
        }
        break;
      case 'heavyCannon':
        if ((d = o(0.6))) {
          this.tone(d, 95, 32, 0.4, 'sine', 0.9);
          this.noise(d, 0.32, 0.7, 'lowpass', 900, 150);
          this.tone(d, 180, 60, 0.15, 'sawtooth', 0.3, 0, 0.002, 900);
        }
        break;
      case 'special':
        if ((d = o(0.45))) {
          this.tone(d, 180, 900, 0.35, 'sawtooth', 0.3, 0, 0.01, 2600);
          this.tone(d, 270, 1350, 0.35, 'square', 0.12, 0.02, 0.01, 2200);
          this.noise(d, 0.35, 0.3, 'bandpass', 500, 3000, 0, 1.5);
        }
        break;
      case 'explosion':
        if ((d = o(0.6))) {
          this.noise(d, 0.55, 0.8, 'lowpass', 1500, 180, 0, 0.8);
          this.tone(d, 120, 38, 0.4, 'sine', 0.8);
        }
        break;
      case 'explosionBig':
        if ((d = o(0.85))) {
          this.noise(d, 1.2, 0.9, 'lowpass', 1100, 90, 0, 0.7);
          this.tone(d, 85, 24, 0.9, 'sine', 1);
          this.noise(d, 0.3, 0.4, 'highpass', 2500, 2500, 0.02);
        }
        break;
      case 'hurt':
        if ((d = o(0.5))) {
          this.tone(d, 210, 80, 0.16, 'square', 0.3, 0, 0.002, 1400);
          this.noise(d, 0.12, 0.4, 'lowpass', 1800, 300);
        }
        break;
      case 'sizzle':
        if ((d = o(0.25))) this.noise(d, 0.28, 0.3, 'highpass', 3800, 6000);
        break;
      case 'ram':
        if ((d = o(0.7))) {
          this.tone(d, 120, 40, 0.22, 'sine', 0.9);
          this.noise(d, 0.22, 0.7, 'lowpass', 1300, 250);
        }
        break;
      case 'crash':
        if ((d = o(0.6))) {
          this.noise(d, 0.4, 0.7, 'lowpass', 2400, 300);
          this.tone(d, 75, 35, 0.3, 'sine', 0.7);
          this.tone(d, 420, 380, 0.25, 'square', 0.08, 0.03, 0.002, 2000);
        }
        break;
      case 'jump':
        if ((d = o(0.25))) this.tone(d, 210, 520, 0.13, 'sine', 0.35);
        break;
      case 'dodge':
        if ((d = o(0.3))) this.noise(d, 0.22, 0.45, 'bandpass', 500, 2200, 0, 1.3);
        break;
      case 'land':
        if ((d = o(0.4))) {
          this.tone(d, 130, 50, 0.13, 'sine', 0.6);
          this.noise(d, 0.1, 0.35, 'lowpass', 700);
        }
        break;
      case 'transformIn':
      case 'transformOut': {
        if (!(d = o(0.45))) break;
        const up = name === 'transformOut';
        // servo sweep + mechanical clicks — the signature "shift" sound
        this.tone(d, up ? 140 : 620, up ? 620 : 140, 0.55, 'sawtooth', 0.18, 0, 0.03, 1500);
        for (let i = 0; i < 7; i++) {
          const f = up ? 500 + i * 140 : 1340 - i * 140;
          this.tone(d, f, f * 0.7, 0.035, 'square', 0.18, i * 0.075, 0.001, 3000);
          this.noise(d, 0.03, 0.2, 'highpass', 3000, 3000, i * 0.075 + 0.01);
        }
        this.tone(d, up ? 90 : 70, 45, 0.2, 'sine', 0.6, 0.52);
        break;
      }
      case 'roar':
        if ((d = o(0.8))) {
          this.tone(d, 95, 50, 1.3, 'sawtooth', 0.5, 0, 0.08, 700);
          this.tone(d, 142, 70, 1.2, 'square', 0.18, 0.05, 0.08, 500);
          this.noise(d, 1.1, 0.5, 'lowpass', 600, 200, 0, 0.8, 0.08);
        }
        break;
      case 'pickup':
        if ((d = o(0.3))) {
          this.tone(d, 660, 990, 0.1, 'triangle', 0.4);
          this.tone(d, 1320, 1320, 0.12, 'triangle', 0.3, 0.07);
        }
        break;
      case 'core':
        if ((d = o(0.35))) [880, 1175, 1568, 2093].forEach((f, i) => this.tone(d!, f, f, 0.14, 'triangle', 0.35, i * 0.055));
        break;
      case 'rescue':
        if ((d = o(0.35))) [523, 659, 784, 1046].forEach((f, i) => this.tone(d!, f, f, 0.2, 'square', 0.18, i * 0.08, 0.005, 2500));
        break;
      case 'victory':
        if ((d = o(0.45))) {
          [523, 659, 784].forEach((f, i) => this.tone(d!, f, f, 0.16, 'square', 0.22, i * 0.12, 0.005, 3000));
          [523, 659, 784, 1046].forEach((f) => this.tone(d!, f, f, 0.9, 'sawtooth', 0.09, 0.36, 0.02, 2400));
        }
        break;
      case 'ui':
        if ((d = o(0.18))) this.tone(d, 1250, 1100, 0.045, 'triangle', 0.4);
        break;
      case 'upgrade':
        if ((d = o(0.4))) [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(d!, f, f, 0.16, 'square', 0.18, i * 0.06, 0.004, 2800));
        break;
      case 'whoosh':
        if ((d = o(0.4))) this.noise(d, 0.45, 0.5, 'bandpass', 250, 1300, 0, 1.2, 0.08);
        break;
      case 'snipe':
        if ((d = o(0.4))) {
          this.tone(d, 2200, 220, 0.25, 'square', 0.25, 0, 0.002, 4000);
          this.noise(d, 0.15, 0.3, 'highpass', 3000);
        }
        break;
      case 'slam':
        if ((d = o(0.8))) {
          this.tone(d, 75, 28, 0.55, 'sine', 1);
          this.noise(d, 0.45, 0.8, 'lowpass', 800, 120);
        }
        break;
      case 'mortar':
        if ((d = o(0.35))) {
          this.tone(d, 320, 140, 0.14, 'sine', 0.6);
          this.noise(d, 0.12, 0.3, 'lowpass', 1200);
        }
        break;
      case 'shield':
        if ((d = o(0.35))) {
          this.tone(d, 400, 820, 0.3, 'triangle', 0.3);
          this.tone(d, 600, 1230, 0.3, 'sine', 0.15, 0.02);
        }
        break;
      case 'enemyShot':
        if ((d = o(0.2))) this.tone(d, 720 + R() * 80, 240, 0.08, 'square', 0.18, 0, 0.002, 2600);
        break;
      case 'charge':
        if ((d = o(0.35))) {
          this.tone(d, 180, 1300, 0.9, 'sawtooth', 0.14, 0, 0.3, 2200);
          this.tone(d, 182, 1310, 0.9, 'square', 0.06, 0, 0.3, 1600);
        }
        break;
      default:
        if ((d = o(0.2))) this.tone(d, 440, 440, 0.05, 'triangle', 0.3);
    }
  }

  // ====================================================================== music
  music(track: string) {
    const t = track as Track;
    this.wanted = t;
    if (!this.ctx) return;
    if (t === this.track && this.song?.loop) return;
    this.track = t;
    this.song = SONGS[t] ?? null;
    this.step = 0;
    this.nextT = this.ctx.currentTime + 0.12;
  }

  private schedule() {
    const c = this.ctx;
    const s = this.song;
    if (!c || !s || c.state !== 'running') return;
    const stepDur = 60 / s.bpm / 4;
    // catch up after a long stall without a burst of notes
    if (this.nextT < c.currentTime - 0.25) this.nextT = c.currentTime + 0.05;
    while (this.nextT < c.currentTime + 0.18) {
      const total = s.bars * 16;
      if (!s.loop && this.step >= total) {
        this.song = null;
        this.track = 'none';
        return;
      }
      const st = this.step % total;
      const bar = Math.floor(st / 16);
      s.play(this, st % 16, bar, this.nextT, s.chords[bar % s.chords.length], this.intensity);
      this.step++;
      this.nextT += stepDur;
    }
  }

  // ---------------------------------------------------------------- instruments
  kick(t: number, v = 0.9) {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = c.createGain();
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    o.connect(g);
    g.connect(this.musicBus);
    o.start(t);
    o.stop(t + 0.34);
  }

  snare(t: number, v = 0.45) {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1900;
    f.Q.value = 0.7;
    const g = c.createGain();
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    s.connect(f);
    f.connect(g);
    g.connect(this.musicBus);
    s.start(t, Math.random());
    s.stop(t + 0.2);
    this.note(t, 185, 0.09, 'triangle', v * 0.5, 0);
  }

  hat(t: number, v = 0.12, open = false) {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7500;
    const g = c.createGain();
    const len = open ? 0.14 : 0.035;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f);
    f.connect(g);
    g.connect(this.musicBus);
    s.start(t, Math.random());
    s.stop(t + len + 0.02);
  }

  /** Generic synth note into the music bus. */
  note(t: number, f: number, dur: number, type: Wave, v: number, cutoff = 1800, attack = 0.005, detune = 0) {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let src: AudioNode = o;
    if (cutoff) {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = cutoff;
      o.connect(lp);
      src = lp;
    }
    src.connect(g);
    g.connect(this.musicBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  pad(t: number, notes: number[], dur: number, v = 0.035, cutoff = 900) {
    for (const m of notes) {
      this.note(t, mtof(m), dur, 'sawtooth', v, cutoff, dur * 0.35, -7);
      this.note(t, mtof(m), dur, 'sawtooth', v, cutoff, dur * 0.35, 7);
    }
  }
}

// =========================================================================== songs
/** chord helper: root + triad intervals → midi notes */
const tri = (root: number, minor: boolean) => [root, root + (minor ? 3 : 4), root + 7];

const SONGS: Partial<Record<Track, Song>> = {
  menu: {
    bpm: 84,
    loop: true,
    bars: 8,
    chords: [tri(57, true), tri(53, false), tri(48, false), tri(55, false), tri(57, true), tri(53, false), tri(50, true), tri(52, false)],
    play(a, step, _bar, t, ch) {
      const sd = 60 / 84 / 4;
      if (step === 0) a.pad(t, ch, sd * 16 * 1.05, 0.03, 1100);
      if (step === 0 || step === 8) a.note(t, mtof(ch[0] - 24), sd * 7, 'triangle', 0.22, 600);
      const arp = [0, 1, 2, 1, 2, 0, 1, 2];
      if (step % 2 === 0) a.note(t, mtof(ch[arp[(step / 2) % 8]] + 12), sd * 1.6, 'triangle', 0.07, 2400);
      if (step === 0 || step === 10) a.kick(t, 0.35);
      if (step % 4 === 2) a.hat(t, 0.04);
    },
  },
  battle: {
    bpm: 128,
    loop: true,
    bars: 8,
    chords: [tri(52, true), tri(48, false), tri(50, false), tri(47, true), tri(52, true), tri(48, false), tri(45, true), tri(47, false)],
    play(a, step, bar, t, ch, k) {
      const sd = 60 / 128 / 4;
      const hot = k > 0.35;
      // drums: calm = kick on 1/3, engaged = four-on-the-floor + snare backbeat
      if (step % 4 === 0 && (hot || step % 8 === 0)) a.kick(t, 0.8);
      if (hot && (step === 4 || step === 12)) a.snare(t, 0.35);
      if (step % 2 === 1) a.hat(t, hot ? 0.09 : 0.04, step === 7 || step === 15);
      if (k > 0.75 && step % 2 === 0) a.hat(t, 0.05);
      // bass: driving eighths with octave pops
      if (step % 2 === 0) {
        const oct = step % 8 === 6 ? 12 : 0;
        a.note(t, mtof(ch[0] - 24 + oct), sd * 1.8, 'sawtooth', hot ? 0.2 : 0.12, hot ? 520 : 320);
      }
      if (step === 0) a.pad(t, ch, sd * 16, hot ? 0.02 : 0.028, 800);
      // arp in calm, lead riff when engaged
      if (!hot && step % 4 === 2) a.note(t, mtof(ch[(step / 4 + bar) % 3 | 0] + 12), sd * 2, 'triangle', 0.06, 2000);
      if (hot) {
        const riff = [2, -1, 1, -1, 0, -1, 2, 1, -1, 2, -1, 1, 0, -1, -1, -1];
        const r = riff[step];
        if (r >= 0) a.note(t, mtof(ch[r] + 12), sd * 1.6, 'square', 0.05 + k * 0.03, 1800 + k * 1200);
      }
    },
  },
  boss: {
    bpm: 146,
    loop: true,
    bars: 8,
    chords: [tri(50, true), tri(46, false), tri(43, true), [45, 49, 52], tri(50, true), tri(46, false), tri(48, false), [45, 49, 52]],
    play(a, step, bar, t, ch) {
      const sd = 60 / 146 / 4;
      if (step % 4 === 0 || step === 14) a.kick(t, 0.9);
      if (step === 4 || step === 12) a.snare(t, 0.45);
      if (bar % 4 === 3 && step >= 12) a.snare(t, 0.25);
      a.hat(t, step % 2 ? 0.05 : 0.08);
      // relentless 16th bass
      a.note(t, mtof(ch[0] - 24 + (step % 4 === 3 ? 12 : 0)), sd * 0.9, 'sawtooth', 0.18, 650);
      if (step === 0) a.pad(t, [ch[0] - 12, ...ch], sd * 16, 0.022, 700);
      // brassy lead motif
      const lead = [0, -1, -1, 1, -1, -1, 2, -1, 3, -1, 2, -1, 1, -1, 0, -1];
      const l = lead[step];
      if (l >= 0) {
        const m = l === 3 ? ch[0] + 12 : ch[l];
        a.note(t, mtof(m + 12), sd * 1.8, 'sawtooth', 0.06, 2400, 0.01);
        a.note(t, mtof(m), sd * 1.8, 'square', 0.03, 1400, 0.01);
      }
    },
  },
  victory: {
    bpm: 120,
    loop: false,
    bars: 2,
    chords: [tri(60, false), tri(65, false)],
    play(a, step, bar, t) {
      const sd = 60 / 120 / 4;
      const mel = bar === 0 ? [60, -1, 64, -1, 67, -1, 72, -1, -1, -1, 67, -1, 72, -1, -1, -1] : [65, -1, 69, -1, 72, -1, 77, -1, -1, -1, -1, -1, -1, -1, -1, -1];
      const m = mel[step];
      if (m > 0) a.note(t, mtof(m), sd * (step >= 6 ? 4 : 1.8), 'square', 0.09, 3000);
      if (step === 0) {
        a.kick(t, 0.6);
        a.pad(t, bar === 0 ? [48, 52, 55, 60] : [53, 57, 60, 65], sd * 16, 0.035, 1600);
      }
      if (step === 8) a.snare(t, 0.3);
    },
  },
  defeat: {
    bpm: 70,
    loop: false,
    bars: 2,
    chords: [tri(57, true), tri(52, true)],
    play(a, step, bar, t, ch) {
      const sd = 60 / 70 / 4;
      if (step === 0) a.pad(t, [ch[0] - 12, ...ch], sd * 16, 0.035, 700);
      const mel = bar === 0 ? [69, 67, 64, 60] : [62, 60, 59, 57];
      if (step % 4 === 0) a.note(t, mtof(mel[step / 4]), sd * 3.6, 'triangle', 0.12, 1400);
    },
  },
};
