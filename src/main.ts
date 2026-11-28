import Phaser from 'phaser';
import './ui/styles.css';
import { DT, RUNE_SLOTS, RunelineSim, WORLD_HEIGHT, WORLD_WIDTH, type SimEvent } from './sim';
import { ProceduralAudio } from './audio/sfx';
import { BattleScene } from './render/BattleScene';
import { HudController } from './ui/hud';

const DEFAULT_SEED = 20261128;

class RunelineApp {
  private sim: RunelineSim;
  private readonly audio = new ProceduralAudio();
  private readonly scene: BattleScene;
  private readonly hud: HudController;
  private readonly game: Phaser.Game;

  private selectedSlot: number | null = null;
  private hoveredSlot: number | null = null;
  private speedMultiplier: 1 | 2 = 1;
  private accumulator = 0;
  private lastFrameMs = 0;
  private hudDirtyCounter = 0;
  private rafId = 0;

  constructor(mount: HTMLElement) {
    mount.innerHTML = `
      <div class="stage-shell">
        <div class="canvas-host"></div>
        <div class="hud-layer"></div>
      </div>
    `;

    const canvasHost = mount.querySelector('.canvas-host') as HTMLElement;
    const hudHost = mount.querySelector('.hud-layer') as HTMLElement;

    this.sim = new RunelineSim(DEFAULT_SEED);

    this.scene = new BattleScene({
      onSlotClick: (slotIndex) => this.handleCanvasSlotClick(slotIndex),
      onSlotHover: (slotIndex) => {
        this.hoveredSlot = slotIndex;
        this.scene.setSelection(this.selectedSlot, this.hoveredSlot);
        this.renderHudNow();
      },
    });

    this.hud = new HudController(hudHost, {
      onStartWave: () => this.startWave(),
      onToggleSpeed: () => {
        this.audio.unlock();
        this.speedMultiplier = this.speedMultiplier === 1 ? 2 : 1;
        this.renderHudNow();
      },
      onToggleMute: () => {
        const nowMuted = this.audio.toggleMute();
        if (!nowMuted) {
          this.audio.unlock();
        }
        this.renderHudNow();
      },
      onRestart: (newSeed) => this.restart(newSeed),
      onSlotButtonClick: (slotIndex) => this.handleSlotButtonClick(slotIndex),
      onSlotButtonHover: (slotIndex) => {
        this.hoveredSlot = slotIndex;
        this.scene.setSelection(this.selectedSlot, this.hoveredSlot);
        this.renderHudNow();
      },
    });

    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: canvasHost,
      width: WORLD_WIDTH,
      height: WORLD_HEIGHT,
      backgroundColor: '#efe7d6',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      scene: [this.scene],
    });

    window.addEventListener('keydown', this.handleKeyDown);
    this.renderHudNow();
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key >= '1' && event.key <= '8') {
      const slotIndex = Number(event.key) - 1;
      this.audio.unlock();
      const snap = this.sim.getSnapshot();
      if (snap.phase === 'wave') {
        this.tryCastUlt(slotIndex);
      } else if (snap.phase === 'prep') {
        this.handlePrepSlotSelect(slotIndex);
      }
      return;
    }

    if (event.code === 'Space') {
      event.preventDefault();
      this.startWave();
      return;
    }

    if (event.key === 'Escape') {
      this.selectedSlot = null;
      this.scene.setSelection(null, this.hoveredSlot);
      this.renderHudNow();
    }
  };

  private handleCanvasSlotClick(slotIndex: number): void {
    this.audio.unlock();
    if (slotIndex < 0 || slotIndex >= RUNE_SLOTS.length) {
      this.selectedSlot = null;
      this.scene.setSelection(null, this.hoveredSlot);
      this.renderHudNow();
      return;
    }

    const snap = this.sim.getSnapshot();
    if (snap.phase === 'prep') {
      this.handlePrepSlotSelect(slotIndex);
      return;
    }

    if (snap.phase === 'wave') {
      const hero = snap.slots[slotIndex];
      if (hero && hero.energy >= hero.maxEnergy) {
        this.tryCastUlt(slotIndex);
      } else {
        this.selectedSlot = this.selectedSlot === slotIndex ? null : slotIndex;
        this.scene.setSelection(this.selectedSlot, this.hoveredSlot);
        this.renderHudNow();
      }
    }
  }

  private handleSlotButtonClick(slotIndex: number): void {
    this.audio.unlock();
    const snap = this.sim.getSnapshot();
    if (snap.phase === 'prep') {
      this.handlePrepSlotSelect(slotIndex);
    } else if (snap.phase === 'wave') {
      this.tryCastUlt(slotIndex);
    }
  }

  private handlePrepSlotSelect(slotIndex: number): void {
    const snap = this.sim.getSnapshot();
    if (this.selectedSlot === null) {
      if (snap.slots[slotIndex]) {
        this.selectedSlot = slotIndex;
        this.scene.setSelection(this.selectedSlot, this.hoveredSlot);
        this.renderHudNow();
      }
      return;
    }

    if (this.selectedSlot === slotIndex) {
      this.selectedSlot = null;
      this.scene.setSelection(null, this.hoveredSlot);
      this.renderHudNow();
      return;
    }

    const ok = this.sim.issueCommand({
      type: 'swap_slot',
      fromSlot: this.selectedSlot,
      toSlot: slotIndex,
    });
    if (ok) {
      this.audio.playSwap();
    } else {
      this.audio.playInvalid();
    }
    this.selectedSlot = null;
    this.scene.setSelection(null, this.hoveredSlot);
    this.renderHudNow();
  }

  private startWave(): void {
    this.audio.unlock();
    const ok = this.sim.issueCommand({ type: 'start_wave' });
    if (ok) {
      this.selectedSlot = null;
      this.scene.setSelection(null, this.hoveredSlot);
      this.flushEventsAndRender(0);
    }
  }

  private tryCastUlt(slotIndex: number): void {
    const ok = this.sim.issueCommand({ type: 'cast_ult', slotIndex });
    if (ok) {
      this.flushEventsAndRender(0);
    } else {
      this.audio.playInvalid();
    }
  }

  private restart(newSeed: boolean): void {
    this.audio.unlock();
    const nextSeed = newSeed ? ((this.sim.seed + 7919) >>> 0) : this.sim.seed;
    this.sim = new RunelineSim(nextSeed);
    this.selectedSlot = null;
    this.accumulator = 0;
    this.scene.resetEffects();
    this.scene.setSelection(null, this.hoveredSlot);
    this.flushEventsAndRender(0);
  }

  private flushEventsAndRender(dtSec: number): void {
    const events = this.sim.drainEvents();
    const snap = this.sim.getSnapshot();
    if (events.some((e) => e.type === 'wave_cleared' || e.type === 'game_over')) {
      this.selectedSlot = null;
      this.scene.setSelection(null, this.hoveredSlot);
    }
    this.audio.playEvents(events);
    this.scene.syncState(snap, events, dtSec);
    this.hud.render(snap, this.hudOptions());
  }

  private renderHudNow(): void {
    this.hud.render(this.sim.getSnapshot(), this.hudOptions());
  }

  private hudOptions() {
    return {
      selectedSlot: this.selectedSlot,
      hoveredSlot: this.hoveredSlot,
      speedMultiplier: this.speedMultiplier,
      muted: this.audio.isMuted(),
    };
  }

  private readonly loop = (nowMs: number): void => {
    const rawDt = Math.min(0.1, Math.max(0, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    const scaledDt = rawDt * this.speedMultiplier;
    this.accumulator += scaledDt;

    let steps = 0;
    while (this.accumulator >= DT && steps < 10) {
      this.sim.step(1);
      this.accumulator -= DT;
      steps += 1;
    }
    if (steps >= 10) {
      this.accumulator = Math.min(this.accumulator, DT);
    }

    const events: SimEvent[] = this.sim.drainEvents();
    const snap = this.sim.getSnapshot();
    if (events.some((e) => e.type === 'wave_cleared' || e.type === 'game_over')) {
      this.selectedSlot = null;
      this.scene.setSelection(null, this.hoveredSlot);
    }
    this.audio.playEvents(events);
    this.scene.syncState(snap, events, rawDt);

    this.hudDirtyCounter += 1;
    if (events.length > 0 || this.hudDirtyCounter >= 4) {
      this.hudDirtyCounter = 0;
      this.hud.render(snap, this.hudOptions());
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.handleKeyDown);
    this.hud.destroy();
    this.audio.destroy();
    this.game.destroy(true);
  }
}

const mount = document.getElementById('app');
if (mount) {
  const app = new RunelineApp(mount);
  window.addEventListener('beforeunload', () => app.destroy(), { once: true });
}
