import type { RuneColor, SimEvent, UltTimingGrade } from '../sim';

export type UltImpactAudioCue = 'perfect' | 'conflict' | 'early' | 'good';

export function classifyUltImpactCue(
  grade: UltTimingGrade,
  ultConflict: boolean,
): UltImpactAudioCue {
  if (ultConflict) return 'conflict';
  if (grade === 'perfect') return 'perfect';
  if (grade === 'early') return 'early';
  return 'good';
}

const RUNE_BASE_FREQ: Record<RuneColor, number> = {
  gold: 523.25,
  vermilion: 392.0,
  cyan: 659.25,
};

export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private volume = 0.8;
  private externalActive = false;
  private onContextReady: (() => void) | null = null;
  private lastAttackAt = -1;
  private lastKillAt = -1;
  private lastLeakAt = -1;
  private lastDeathwardAt = -1;

  setExternalActive(active: boolean): void {
    this.externalActive = Boolean(active);
  }

  setOnContextReady(callback: (() => void) | null): void {
    this.onContextReady = callback;
  }

  isMuted(): boolean {
    return this.muted;
  }

  getVolume(): number {
    return this.volume;
  }

  setVolume(volumeRatio: number): void {
    if (!Number.isFinite(volumeRatio)) return;
    this.volume = Math.max(0, Math.min(1, volumeRatio));
  }

  setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  playTestCue(): void {
    if (this.muted || this.volume <= 0) return;
    const wasRunning = this.ctx !== null && this.ctx.state === 'running';
    const ctx = this.ensureContext();
    if (!ctx) return;
    const play = (): void => {
      if (!wasRunning && ctx.state === 'running') {
        this.onContextReady?.();
      }
      if (!this.muted && this.volume > 0) {
        this.playArpeggio([392.0, 523.25, 659.25], 0.055, 0.075);
      }
    };
    if (ctx.state === 'suspended') {
      void ctx.resume().then(play).catch(() => {});
    } else {
      play();
    }
  }

  getContext(): AudioContext | null {
    return this.ctx;
  }

  unlock(force = false, onReady?: () => void): void {
    if (this.muted && !this.externalActive && !force) return;
    const wasRunning = this.ctx !== null && this.ctx.state === 'running';
    const ctx = this.ensureContext();
    if (!ctx) return;
    const finish = (): void => {
      if (ctx.state !== 'running') return;
      if (!wasRunning) {
        this.onContextReady?.();
      }
      onReady?.();
    };
    if (ctx.state === 'suspended') {
      void ctx.resume().then(finish).catch(() => {});
    } else if (ctx.state === 'running') {
      finish();
    }
  }

  destroy(): void {
    this.onContextReady = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  playSwap(): void {
    this.tone(330, 440, 0.075, 'triangle', 0.08);
  }

  playInvalid(): void {
    this.tone(175, 130, 0.08, 'sine', 0.06);
  }

  playEvents(events: readonly SimEvent[]): void {
    if (this.muted || this.volume <= 0 || events.length === 0) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    let hasUltImpact = false;
    let hasBossInterrupt = false;
    for (let i = 0; i < events.length; i++) {
      const t = events[i]!.type;
      if (t === 'ult_impact') hasUltImpact = true;
      else if (t === 'boss_interrupted') hasBossInterrupt = true;
    }
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      switch (ev.type) {
        case 'attack':
          if (!hasUltImpact && !hasBossInterrupt && now - this.lastAttackAt >= 0.085) {
            this.lastAttackAt = now;
            const base = RUNE_BASE_FREQ[ev.color];
            this.tone(base, base * 0.72, 0.055, 'triangle', 0.035);
          }
          break;
        case 'ult_cast':
          // Instant ults emit ult_cast + ult_impact in the same tick; play cast cue standalone only for delayed fire ults
          if (!hasUltImpact) {
            this.playUltCast(ev.color);
          }
          break;
        case 'ult_impact':
          if (hasBossInterrupt) {
            // Keep sub-impact punch only so boss_interrupted's heroic triad carries the climax cleanly (<=4 voices total)
            this.tone(RUNE_BASE_FREQ[ev.color] * 0.48, 84, 0.24, 'sawtooth', 0.095);
          } else {
            this.playUltImpact(ev.color, ev.timingGrade, Boolean(ev.ultConflict));
          }
          break;
        case 'enemy_killed':
          if (!hasUltImpact && !hasBossInterrupt && now - this.lastKillAt >= 0.07) {
            this.lastKillAt = now;
            this.tone(240, 140, 0.07, 'sine', 0.04);
          }
          break;
        case 'enemy_leaked':
          if (now - this.lastLeakAt >= 0.06) {
            this.lastLeakAt = now;
            if (ev.damage === 0) {
              this.tone(360, 480, 0.14, 'triangle', 0.075);
            } else {
              this.tone(150, 72, 0.24, 'sawtooth', 0.1);
            }
          }
          break;
        case 'wave_started':
          this.playChord([293.66, 440, 587.33], 0.22, 'triangle', 0.065);
          break;
        case 'wave_cleared':
          this.playArpeggio([392.0, 493.88, 587.33, 783.99], 0.075, 0.06);
          break;
        case 'game_over':
          if (ev.victory) {
            this.playArpeggio([392.0, 493.88, 587.33, 783.99, 987.77], 0.09, 0.08);
          } else {
            this.playArpeggio([329.63, 293.66, 220.0, 164.81], 0.12, 0.08);
          }
          break;
        case 'hero_starred_up':
          this.playArpeggio([523.25, 659.25, 783.99, 1046.5], 0.06, 0.08);
          break;
        case 'rune_acquired':
          this.playArpeggio([440, 554.37, 659.25], 0.055, 0.065);
          break;
        case 'boss_skill':
          this.tone(180, 92, 0.3, 'sawtooth', 0.11);
          break;
        case 'boss_interrupted':
          // Crisp heroic ascending-fifth jade chime for Boss telegraph break
          this.playArpeggio([587.33, 880.0, 1174.66], 0.038, 0.095);
          break;
        case 'deathward_pulse':
          if (!hasUltImpact && !hasBossInterrupt && now - this.lastDeathwardAt >= 0.25) {
            this.lastDeathwardAt = now;
            this.tone(440, 660, 0.11, 'triangle', 0.045);
          }
          break;
        case 'damage':
          break;
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    this.ctx = new AudioCtx();
    return this.ctx;
  }

  private playUltCast(color: RuneColor): void {
    const base = RUNE_BASE_FREQ[color];
    this.tone(base * 0.5, base * 1.5, 0.28, 'triangle', 0.11);
    this.tone(base, base * 2.0, 0.22, 'sine', 0.07);
  }

  private playUltImpact(color: RuneColor, grade: UltTimingGrade, ultConflict: boolean): void {
    const base = RUNE_BASE_FREQ[color];
    const cue = classifyUltImpactCue(grade, ultConflict);
    if (cue === 'conflict') {
      // Distinct muted descending minor-second dissonance for 灵脉冲突 (2 voices)
      this.tone(base * 0.42, 74, 0.2, 'sine', 0.075);
      this.tone(base * 0.78, base * 0.62, 0.19, 'triangle', 0.055);
    } else if (cue === 'perfect') {
      // Crisp resonant bell chime + heavy impact for 破阵绝机 (4 nodes total instead of 8 on instant cast+impact)
      this.tone(base * 0.5, 86, 0.3, 'sawtooth', 0.105);
      this.playArpeggio([base, base * 1.5, base * 2.0], 0.036, 0.08);
    } else if (cue === 'early') {
      // Muffled dull thud for 过早散阵
      this.tone(base * 0.36, 62, 0.18, 'sine', 0.065);
    } else {
      this.tone(base * 0.45, 78, 0.26, 'sawtooth', 0.09);
      this.tone(base * 1.25, base * 0.75, 0.18, 'triangle', 0.06);
    }
  }

  private playChord(freqs: readonly number[], duration: number, type: OscillatorType, gainPeak: number): void {
    for (let i = 0; i < freqs.length; i++) {
      this.tone(freqs[i]!, freqs[i]!, duration, type, gainPeak / freqs.length);
    }
  }

  private bindVoiceCleanup(osc: OscillatorNode, gain: GainNode): void {
    osc.onended = () => {
      osc.onended = null;
      try {
        osc.disconnect();
      } catch {
        // ignore already-disconnected oscillator
      }
      try {
        gain.disconnect();
      } catch {
        // ignore already-disconnected gain
      }
    };
  }

  private playArpeggio(freqs: readonly number[], stepSec: number, gainPeak: number): void {
    if (this.muted || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const scaledPeak = Math.max(0.0002, gainPeak * this.volume);
    const baseTime = ctx.currentTime;
    for (let i = 0; i < freqs.length; i++) {
      const start = baseTime + i * stepSec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i]!, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(scaledPeak, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      this.bindVoiceCleanup(osc, gain);
      osc.start(start);
      osc.stop(start + 0.26);
    }
  }

  private tone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
  ): void {
    if (this.muted || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const scaledPeak = Math.max(0.0002, gainPeak * this.volume);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(scaledPeak, now + Math.min(0.014, duration * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    this.bindVoiceCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }
}
