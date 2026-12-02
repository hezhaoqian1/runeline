import type { GamePhase } from '../sim';

export type BgmMood = 'prep' | 'wave' | 'boss' | 'victory' | 'defeat';

export const BGM_MOOD_LABELS: Readonly<Record<BgmMood, string>> = {
  prep: '古琴备战',
  wave: '竹笛战鼓',
  boss: '首领急板',
  victory: '凯旋清音',
  defeat: '余韵收阵',
};

export interface BgmMoodInput {
  readonly phase: GamePhase;
  readonly hasBoss: boolean;
  readonly hasBossTelegraph: boolean;
}

export interface BgmRuntimeState {
  readonly mood: BgmMood;
  readonly paused: boolean;
  readonly ducked: boolean;
  readonly bossTelegraph: boolean;
}

export function resolveBgmMood(input: BgmMoodInput): BgmMood {
  if (input.phase === 'victory') return 'victory';
  if (input.phase === 'defeat') return 'defeat';
  if (input.phase === 'wave') {
    return input.hasBoss || input.hasBossTelegraph ? 'boss' : 'wave';
  }
  return 'prep';
}

// D Major Pentatonic (prep / wave / victory) & D Minor Pentatonic (boss / defeat)
const NOTE = {
  D2: 73.42,
  A2: 110.0,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  Fs3: 185.0,
  G3: 196.0,
  A3: 220.0,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  Fs4: 369.99,
  G4: 392.0,
  A4: 440.0,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  Fs5: 739.99,
  A5: 880.0,
} as const;

const PREP_MELODY_A: readonly (number | null)[] = [
  NOTE.D4, null, NOTE.A3, null,
  NOTE.B3, NOTE.D4, null, NOTE.E4,
  NOTE.Fs4, null, NOTE.E4, NOTE.D4,
  null, NOTE.B3, NOTE.A3, null,
];

const PREP_MELODY_B: readonly (number | null)[] = [
  NOTE.A4, null, NOTE.Fs4, null,
  NOTE.E4, NOTE.D4, null, NOTE.B3,
  NOTE.D4, null, NOTE.E4, NOTE.Fs4,
  null, NOTE.E4, NOTE.D4, null,
];

const WAVE_MELODY_A: readonly (number | null)[] = [
  NOTE.D4, NOTE.E4, NOTE.Fs4, null,
  NOTE.A4, NOTE.Fs4, NOTE.E4, NOTE.D4,
  NOTE.B3, NOTE.D4, NOTE.E4, null,
  NOTE.Fs4, NOTE.E4, NOTE.D4, NOTE.A3,
];

const WAVE_MELODY_B: readonly (number | null)[] = [
  NOTE.A4, NOTE.B4, NOTE.D5, null,
  NOTE.B4, NOTE.A4, NOTE.Fs4, NOTE.E4,
  NOTE.D4, NOTE.E4, NOTE.Fs4, NOTE.A4,
  NOTE.Fs4, NOTE.E4, NOTE.D4, null,
];

const BOSS_MELODY_A: readonly (number | null)[] = [
  NOTE.D4, NOTE.D4, NOTE.F4, NOTE.G4,
  NOTE.A4, NOTE.G4, NOTE.F4, NOTE.D4,
  NOTE.C4, NOTE.D4, NOTE.F4, NOTE.G4,
  NOTE.A4, NOTE.C5, NOTE.A4, NOTE.G4,
];

const BOSS_MELODY_B: readonly (number | null)[] = [
  NOTE.A4, NOTE.A4, NOTE.G4, NOTE.F4,
  NOTE.G4, NOTE.F4, NOTE.D4, NOTE.C4,
  NOTE.D4, NOTE.F4, NOTE.G4, NOTE.A4,
  NOTE.C5, NOTE.A4, NOTE.G4, NOTE.F4,
];

const VICTORY_CADENCE: readonly number[] = [NOTE.D4, NOTE.E4, NOTE.Fs4, NOTE.A4, NOTE.B4, NOTE.D5];
const DEFEAT_CADENCE: readonly number[] = [NOTE.A3, NOTE.G3, NOTE.F3, NOTE.D3];

const MAX_BGM_GAIN = 0.24;
const DUCKED_MULTIPLIER = 0.48;
const SCHEDULER_INTERVAL_MS = 110;
const LOOKAHEAD_SEC = 0.24;

function getStepDurationSec(mood: BgmMood): number {
  switch (mood) {
    case 'boss':
      return 60 / 134 / 2;
    case 'wave':
      return 60 / 114 / 2;
    case 'prep':
    default:
      return 60 / 88 / 2;
  }
}

export class ProceduralBgm {
  private readonly getContext: () => AudioContext | null;
  private boundCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private timerId: number | null = null;

  private volume = 0.55;
  private muted = false;
  private mood: BgmMood = 'prep';
  private paused = false;
  private ducked = false;
  private bossTelegraph = false;

  private stepIndex = 0;
  private barIndex = 0;
  private nextStepTime = 0;
  private cadencePlayedForMood: 'victory' | 'defeat' | null = null;
  private readonly activeDrones = new Set<{ osc: OscillatorNode; gain: GainNode }>();
  private destroyed = false;

  constructor(getContext: () => AudioContext | null) {
    this.getContext = getContext;
  }

  isMuted(): boolean {
    return this.muted;
  }

  getVolume(): number {
    return this.volume;
  }

  getMood(): BgmMood {
    return this.mood;
  }

  isSchedulerRunning(): boolean {
    return this.timerId !== null;
  }

  setVolume(volumeRatio: number): void {
    if (!Number.isFinite(volumeRatio)) return;
    this.volume = Math.max(0, Math.min(1, volumeRatio));
    this.reconcilePlayback();
  }

  setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    this.reconcilePlayback();
  }

  syncState(state: BgmRuntimeState): void {
    if (this.destroyed) return;
    const moodChanged = state.mood !== this.mood;
    this.mood = state.mood;
    this.paused = Boolean(state.paused);
    this.ducked = Boolean(state.ducked);
    this.bossTelegraph = Boolean(state.bossTelegraph);

    if (moodChanged) {
      const ctx = this.getRunningContext();
      if (ctx && this.boundCtx === ctx) {
        this.fadeOutActiveDrones(ctx);
      }
      if (state.mood !== 'victory' && state.mood !== 'defeat') {
        this.cadencePlayedForMood = null;
        this.stepIndex = 0;
        this.barIndex = 0;
        if (ctx) {
          this.nextStepTime = Math.max(this.nextStepTime, ctx.currentTime + 0.08);
        }
      } else {
        this.cadencePlayedForMood = null;
      }
    }

    this.reconcilePlayback(moodChanged);
  }

  playTestPhrase(): void {
    if (this.destroyed || this.muted || this.volume <= 0) return;
    const ctx = this.getRunningContext();
    if (!ctx) return;
    const now = ctx.currentTime + 0.02;
    // Use an independent short-lived GainNode so testing BGM works audibly even when BGM is paused
    const testGain = ctx.createGain();
    testGain.gain.setValueAtTime(this.volume * MAX_BGM_GAIN, now);
    testGain.connect(ctx.destination);
    const notes = [NOTE.D4, NOTE.Fs4, NOTE.A4, NOTE.D5];
    for (let i = 0; i < notes.length; i++) {
      const isLast = i === notes.length - 1;
      this.schedulePluck(
        ctx,
        testGain,
        notes[i]!,
        now + i * 0.13,
        0.72,
        0.42,
        1900,
        isLast ? testGain : undefined,
      );
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.stopScheduler();
    this.activeDrones.clear();
    if (this.masterGain && this.boundCtx) {
      try {
        this.masterGain.gain.cancelScheduledValues(this.boundCtx.currentTime);
        this.masterGain.gain.setValueAtTime(0.0001, this.boundCtx.currentTime);
        this.masterGain.disconnect();
      } catch {
        // ignore closed AudioContext teardown errors
      }
    }
    this.masterGain = null;
    this.boundCtx = null;
  }

  private getRunningContext(): AudioContext | null {
    const ctx = this.getContext();
    if (!ctx || ctx.state !== 'running') return null;
    return ctx;
  }

  private ensureMasterGain(ctx: AudioContext): GainNode | null {
    if (this.boundCtx !== ctx || !this.masterGain) {
      if (this.boundCtx !== ctx) {
        for (const drone of this.activeDrones) {
          try {
            drone.osc.stop();
          } catch {
            // ignore already-stopped drone
          }
          try {
            drone.osc.disconnect();
            drone.gain.disconnect();
          } catch {
            // ignore closed AudioContext disconnect errors
          }
        }
        this.activeDrones.clear();
        // Reset scheduler clock so a recreated AudioContext starting at t=0 does not stall for minutes
        this.nextStepTime = 0;
      }
      if (this.masterGain) {
        try {
          this.masterGain.disconnect();
        } catch {
          // ignore
        }
      }
      this.boundCtx = ctx;
      this.masterGain = ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      this.masterGain.connect(ctx.destination);
    }
    return this.masterGain;
  }

  private targetGain(): number {
    if (this.destroyed || this.muted || this.paused || this.volume <= 0) {
      return 0;
    }
    return this.volume * MAX_BGM_GAIN * (this.ducked ? DUCKED_MULTIPLIER : 1);
  }

  private applyMasterGain(ctx: AudioContext, master: GainNode): void {
    const target = this.targetGain();
    const now = ctx.currentTime;
    try {
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(target, now, 0.055);
    } catch {
      master.gain.value = target;
    }
  }

  private reconcilePlayback(moodChanged = false): void {
    const ctx = this.getRunningContext();
    if (!ctx) {
      this.stopScheduler();
      return;
    }
    const master = this.ensureMasterGain(ctx);
    if (!master) {
      this.stopScheduler();
      return;
    }

    this.applyMasterGain(ctx, master);

    if (this.muted || this.paused || this.volume <= 0) {
      this.stopScheduler();
      return;
    }

    if (this.mood === 'victory' || this.mood === 'defeat') {
      this.stopScheduler();
      if (this.cadencePlayedForMood !== this.mood) {
        this.cadencePlayedForMood = this.mood;
        this.scheduleEndingCadence(ctx, master, this.mood);
      }
      return;
    }

    if (this.timerId === null) {
      this.nextStepTime = Math.max(this.nextStepTime, ctx.currentTime + 0.05);
      this.pumpScheduler();
      if (typeof window !== 'undefined' && typeof window.setInterval === 'function') {
        this.timerId = window.setInterval(() => this.pumpScheduler(), SCHEDULER_INTERVAL_MS);
      }
    } else if (moodChanged) {
      this.pumpScheduler();
    }
  }

  private stopScheduler(): void {
    if (this.timerId !== null) {
      if (typeof window !== 'undefined' && typeof window.clearInterval === 'function') {
        window.clearInterval(this.timerId);
      }
      this.timerId = null;
    }
  }

  private pumpScheduler(): void {
    if (this.destroyed || this.muted || this.paused || this.volume <= 0) {
      this.stopScheduler();
      return;
    }
    const ctx = this.getRunningContext();
    if (!ctx) {
      this.stopScheduler();
      return;
    }
    const master = this.ensureMasterGain(ctx);
    if (!master) return;

    const now = ctx.currentTime;
    if (this.nextStepTime < now) {
      // Never schedule notes in the past (prevents skipped attack ramps / click pops / stall bursts)
      this.nextStepTime = now + 0.04;
    }

    const stepDur = getStepDurationSec(this.mood);
    let scheduled = 0;
    while (this.nextStepTime < now + LOOKAHEAD_SEC && scheduled < 8) {
      this.scheduleStep(ctx, master, this.mood, this.stepIndex, this.barIndex, this.nextStepTime, stepDur);
      this.nextStepTime += stepDur;
      this.stepIndex += 1;
      if (this.stepIndex >= 16) {
        this.stepIndex = 0;
        this.barIndex = (this.barIndex + 1) & 3;
      }
      scheduled += 1;
    }
  }

  private scheduleStep(
    ctx: AudioContext,
    master: GainNode,
    mood: BgmMood,
    step: number,
    bar: number,
    time: number,
    stepDur: number,
  ): void {
    const useAlt = (bar & 1) === 1;
    if (mood === 'prep') {
      const melody = useAlt ? PREP_MELODY_B : PREP_MELODY_A;
      const freq = melody[step];
      if (freq !== null && freq !== undefined) {
        this.schedulePluck(ctx, master, freq, time, 1.05, 0.34, 1450);
      }
      if (step === 0) {
        this.scheduleDrone(ctx, master, useAlt ? NOTE.A2 : NOTE.D3, time, stepDur * 7.5, 0.16);
      } else if (step === 8) {
        this.scheduleDrone(ctx, master, useAlt ? NOTE.B2 : NOTE.A2, time, stepDur * 7.5, 0.14);
      }
      if (step === 12) {
        this.scheduleChime(ctx, master, useAlt ? NOTE.E5 : NOTE.A4, time, 1.1, 0.11);
      }
      return;
    }

    if (mood === 'wave') {
      const melody = useAlt ? WAVE_MELODY_B : WAVE_MELODY_A;
      const freq = melody[step];
      if (freq !== null && freq !== undefined) {
        if (step % 4 === 0) {
          this.scheduleFlute(ctx, master, freq, time, stepDur * 1.9, 0.25);
        }
        this.schedulePluck(ctx, master, freq * (step % 4 === 0 ? 0.5 : 1), time, 0.62, 0.26, 1750);
      }
      if (step === 0 || step === 8) {
        this.scheduleDrum(ctx, master, 108, 46, time, 0.22, 0.34);
      } else if (step === 6 || step === 12) {
        this.scheduleDrum(ctx, master, 98, 52, time, 0.16, 0.2);
      }
      if (step === 4 || step === 10 || step === 14) {
        this.scheduleWoodblock(ctx, master, step === 10 ? 940 : 780, time, 0.12);
      }
      if (step === 0) {
        this.scheduleDrone(ctx, master, useAlt ? NOTE.A2 : NOTE.D3, time, stepDur * 8, 0.14);
      }
      return;
    }

    if (mood === 'boss') {
      const melody = useAlt ? BOSS_MELODY_B : BOSS_MELODY_A;
      const freq = melody[step];
      const cutoff = this.bossTelegraph ? 2600 : 1950;
      if (freq !== null && freq !== undefined) {
        this.schedulePluck(ctx, master, freq, time, 0.42, 0.29, cutoff);
      }
      if (step % 4 === 0) {
        this.scheduleDrum(ctx, master, 94, 38, time, 0.24, 0.44);
      } else if (step % 2 === 0 || step === 13) {
        this.scheduleDrum(ctx, master, 114, 48, time, 0.15, 0.24);
      }
      if (step === 3 || step === 7 || step === 11 || step === 15) {
        this.scheduleWoodblock(ctx, master, this.bossTelegraph ? 1180 : 980, time, 0.15);
      }
      if (step === 0 || step === 8) {
        const bassFreq = step === 0 ? NOTE.D2 : useAlt ? NOTE.C3 : NOTE.A2;
        this.scheduleDrone(ctx, master, bassFreq, time, stepDur * 7.8, 0.2);
      }
      if (this.bossTelegraph && (step === 0 || step === 8)) {
        this.scheduleChime(ctx, master, NOTE.Fs5, time, 0.35, 0.12);
      }
    }
  }

  private scheduleEndingCadence(
    ctx: AudioContext,
    master: GainNode,
    mood: 'victory' | 'defeat',
  ): void {
    const notes = mood === 'victory' ? VICTORY_CADENCE : DEFEAT_CADENCE;
    const stepSec = mood === 'victory' ? 0.17 : 0.24;
    const base = ctx.currentTime + 0.08;
    for (let i = 0; i < notes.length; i++) {
      const isLast = i === notes.length - 1;
      this.schedulePluck(
        ctx,
        master,
        notes[i]!,
        base + i * stepSec,
        isLast ? 1.8 : 0.85,
        isLast ? 0.4 : 0.3,
        mood === 'victory' ? 1900 : 1050,
      );
    }
  }

  private bindVoiceCleanup(osc: OscillatorNode, ...nodes: AudioNode[]): void {
    osc.onended = () => {
      osc.onended = null;
      for (let i = 0; i < nodes.length; i++) {
        try {
          nodes[i]!.disconnect();
        } catch {
          // ignore already-disconnected nodes
        }
      }
    };
  }

  private fadeOutActiveDrones(ctx: AudioContext): void {
    if (this.activeDrones.size === 0) return;
    const now = ctx.currentTime;
    for (const drone of this.activeDrones) {
      try {
        drone.gain.gain.cancelScheduledValues(now);
        drone.gain.gain.setTargetAtTime(0.0001, now, 0.025);
        drone.osc.stop(now + 0.09);
      } catch {
        // ignore already-stopped drone
      }
    }
    this.activeDrones.clear();
  }

  private schedulePluck(
    ctx: AudioContext,
    dest: GainNode,
    freq: number,
    start: number,
    duration: number,
    peak: number,
    filterHz: number,
    extraCleanup?: AudioNode,
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterHz, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(240, filterHz * 0.28), start + duration);
    filter.Q.setValueAtTime(1.1, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    if (extraCleanup) {
      this.bindVoiceCleanup(osc, osc, filter, gain, extraCleanup);
    } else {
      this.bindVoiceCleanup(osc, osc, filter, gain);
    }

    osc.start(start);
    osc.stop(start + duration + 0.025);
  }

  private scheduleFlute(
    ctx: AudioContext,
    dest: GainNode,
    freq: number,
    start: number,
    duration: number,
    peak: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + Math.min(0.055, duration * 0.25));
    gain.gain.linearRampToValueAtTime(peak * 0.88, start + Math.max(0.06, duration * 0.65));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(dest);
    this.bindVoiceCleanup(osc, osc, gain);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private scheduleDrone(
    ctx: AudioContext,
    dest: GainNode,
    freq: number,
    start: number,
    duration: number,
    peak: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(dest);
    const entry = { osc, gain };
    this.activeDrones.add(entry);
    osc.onended = () => {
      osc.onended = null;
      this.activeDrones.delete(entry);
      try {
        osc.disconnect();
      } catch {
        // ignore
      }
      try {
        gain.disconnect();
      } catch {
        // ignore
      }
    };
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  private scheduleChime(
    ctx: AudioContext,
    dest: GainNode,
    freq: number,
    start: number,
    duration: number,
    peak: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(dest);
    this.bindVoiceCleanup(osc, osc, gain);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private scheduleDrum(
    ctx: AudioContext,
    dest: GainNode,
    startFreq: number,
    endFreq: number,
    start: number,
    duration: number,
    peak: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(28, endFreq), start + Math.min(0.13, duration));

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(dest);
    this.bindVoiceCleanup(osc, osc, gain);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private scheduleWoodblock(
    ctx: AudioContext,
    dest: GainNode,
    freq: number,
    start: number,
    peak: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, start + 0.042);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.048);

    osc.connect(gain);
    gain.connect(dest);
    this.bindVoiceCleanup(osc, osc, gain);
    osc.start(start);
    osc.stop(start + 0.06);
  }
}
