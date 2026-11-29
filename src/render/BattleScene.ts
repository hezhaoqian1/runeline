import Phaser from 'phaser';
import {
  DEFAULT_MAP_ID,
  ENEMY_DEFS,
  HERO_DEFS,
  LEAK_DANGER_RATIO,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  getMapDef,
  sampleMapPath,
  type MapId,
  type SimEvent,
  type SimSnapshot,
  type UltPreview,
} from '../sim';
import {
  RUNE_PALETTE,
  enemyTextureKey,
  generateProceduralTextures,
  heroTextureKey,
  projectileTextureKey,
  slotTextureKey,
} from './textures';

export { LEAK_DANGER_RATIO };

interface BurstVfx {
  x: number;
  y: number;
  maxRadius: number;
  color: number;
  age: number;
  duration: number;
  isDanger: boolean;
  isPriority: boolean;
  filled: boolean;
}

interface AttackFlashVfx {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: number;
  age: number;
  duration: number;
}

interface FloatingLabel {
  text: Phaser.GameObjects.Text;
  vy: number;
  age: number;
  duration: number;
  active: boolean;
  lastLabel: string;
  lastColor: string;
  lastSize: number;
}

interface PooledSpriteEntry {
  sprite: Phaser.GameObjects.Image;
  lastSeen: number;
}

export interface BattleSceneCallbacks {
  readonly onSlotClick: (slotIndex: number) => void;
  readonly onSlotHover: (slotIndex: number | null) => void;
}

const DANGER_RED = 0xd92626;
const GOLD_PERFECT = 0xf0c762;
const MAX_BURSTS = 40;
const MAX_ATTACK_FLASHES = 24;
const MAX_FLOATING_LABELS = 24;

export class BattleScene extends Phaser.Scene {
  private readonly callbacks: BattleSceneCallbacks;

  private isCreated = false;
  private pendingSnapshot: SimSnapshot | null = null;
  private pendingPreviews: readonly (UltPreview | null)[] = [];
  private selectedSlot: number | null = null;
  private hoveredSlot: number | null = null;
  private benchSelected = false;
  private pulseTime = 0;
  private frameStamp = 0;
  private currentMapId: MapId = DEFAULT_MAP_ID;
  private mapStaticObjects: Phaser.GameObjects.GameObject[] = [];

  private slotImages: Phaser.GameObjects.Image[] = [];
  private heroSprites = new Map<number, Phaser.GameObjects.Image>();
  private heroAttackKick = new Map<number, number>();

  // Pooled sprite collections for 400-enemy @ 60fps (zero per-frame destroy/create or Graphics.strokeCircle churn)
  private enemyMap = new Map<number, PooledSpriteEntry>();
  private enemyFreePool: Phaser.GameObjects.Image[] = [];
  private projectileMap = new Map<number, PooledSpriteEntry>();
  private projectileFreePool: Phaser.GameObjects.Image[] = [];

  private hpBgPool: Phaser.GameObjects.Image[] = [];
  private hpFillPool: Phaser.GameObjects.Image[] = [];
  private shieldFillPool: Phaser.GameObjects.Image[] = [];
  private armorFillPool: Phaser.GameObjects.Image[] = [];
  private dangerRingPool: Phaser.GameObjects.Image[] = [];
  private armorBreakRingPool: Phaser.GameObjects.Image[] = [];
  private vulnTriPool: Phaser.GameObjects.Image[] = [];
  private burstSpritePool: Phaser.GameObjects.Image[] = [];

  private prevHpCount = 0;
  private prevShieldCount = 0;
  private prevArmorCount = 0;
  private prevDangerCount = 0;
  private prevArmorBreakCount = 0;
  private prevVulnCount = 0;
  private prevBurstCount = 0;

  private rangeGraphics!: Phaser.GameObjects.Graphics;
  private zoneGraphics!: Phaser.GameObjects.Graphics;
  private gateGraphics!: Phaser.GameObjects.Graphics;
  private projectileTrailGraphics!: Phaser.GameObjects.Graphics;
  private reticleGraphics!: Phaser.GameObjects.Graphics;

  private bursts: BurstVfx[] = [];
  private attackFlashes: AttackFlashVfx[] = [];
  private floatingLabels: FloatingLabel[] = [];
  private floatingMetricsCache = new Map<number, Phaser.Types.GameObjects.Text.TextMetrics>();
  private reticleLabel!: Phaser.GameObjects.Text;
  private lastReticleText = '';
  private lastReticleColor = '';
  private bannerText!: Phaser.GameObjects.Text;
  private bannerRemaining = 0;

  constructor(callbacks: BattleSceneCallbacks) {
    super('battle');
    this.callbacks = callbacks;
  }

  create(): void {
    generateProceduralTextures(this);

    this.add
      .tileSprite(0, 0, WORLD_WIDTH, WORLD_HEIGHT, 'paper_grain')
      .setOrigin(0, 0)
      .setDepth(0);

    this.drawMountainBackdrop();
    this.buildMapStaticLayer(this.currentMapId);

    this.rangeGraphics = this.add.graphics().setDepth(18);
    this.zoneGraphics = this.add.graphics().setDepth(22);
    this.gateGraphics = this.add.graphics().setDepth(24);
    this.projectileTrailGraphics = this.add.graphics().setDepth(35);
    this.reticleGraphics = this.add.graphics().setDepth(46);

    // Pre-allocate reusable floating text pool (zero Text create/destroy churn during combat)
    this.floatingLabels = [];
    this.floatingMetricsCache.clear();
    this.lastReticleText = '';
    this.lastReticleColor = '';
    for (let i = 0; i < MAX_FLOATING_LABELS; i++) {
      const text = this.add
        .text(0, 0, '', {
          fontFamily: '"Noto Serif SC", "Microsoft YaHei", sans-serif',
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#25211e',
          stroke: '#f7f1e3',
          strokeThickness: 3,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(54)
        .setVisible(false);
      this.floatingLabels.push({
        text,
        vy: -26,
        age: 0,
        duration: 0.65,
        active: false,
        lastLabel: '',
        lastColor: '#25211e',
        lastSize: 14,
      });
    }

    this.reticleLabel = this.add
      .text(0, 0, '', {
        fontFamily: '"Noto Serif SC", "Microsoft YaHei", sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#25211e',
        backgroundColor: 'rgba(248, 242, 226, 0.94)',
        padding: { left: 7, right: 7, top: 2, bottom: 2 },
      })
      .setOrigin(0.5, 0.5)
      .setDepth(55)
      .setVisible(false);

    this.bannerText = this.add
      .text(785, 78, '', {
        fontFamily: '"Noto Serif SC", "Songti SC", "Microsoft YaHei", serif',
        fontSize: '19px',
        fontStyle: 'bold',
        color: '#25211e',
        backgroundColor: 'rgba(247, 240, 224, 0.94)',
        padding: { left: 16, right: 16, top: 5, bottom: 5 },
      })
      .setOrigin(0.5, 0.5)
      .setDepth(60)
      .setAlpha(0);

    this.input.on(
      'pointerdown',
      (_pointer: Phaser.Input.Pointer, objects: Phaser.GameObjects.GameObject[]) => {
        if (objects.length === 0) {
          this.callbacks.onSlotClick(-1);
        }
      },
    );

    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      this.isCreated = false;
      this.pendingSnapshot = null;
      this.pendingPreviews = [];
      this.bursts = [];
      this.attackFlashes = [];
      this.floatingLabels = [];
      this.floatingMetricsCache.clear();
      this.lastReticleText = '';
      this.lastReticleColor = '';
      this.bannerRemaining = 0;
      this.heroSprites.clear();
      this.heroAttackKick.clear();
      this.enemyMap.clear();
      this.enemyFreePool = [];
      this.projectileMap.clear();
      this.projectileFreePool = [];
      this.hpBgPool = [];
      this.hpFillPool = [];
      this.shieldFillPool = [];
      this.armorFillPool = [];
      this.dangerRingPool = [];
      this.armorBreakRingPool = [];
      this.vulnTriPool = [];
      this.burstSpritePool = [];
      this.prevHpCount = 0;
      this.prevShieldCount = 0;
      this.prevArmorCount = 0;
      this.prevDangerCount = 0;
      this.prevArmorBreakCount = 0;
      this.prevVulnCount = 0;
      this.prevBurstCount = 0;
      this.slotImages = [];
      this.mapStaticObjects = [];
    });

    this.isCreated = true;
    if (this.pendingSnapshot) {
      this.syncState(this.pendingSnapshot, [], 0, this.pendingPreviews);
      this.pendingSnapshot = null;
      this.pendingPreviews = [];
    }
  }

  resetEffects(): void {
    this.bursts = [];
    this.attackFlashes = [];
    this.heroAttackKick.clear();
    for (let i = 0; i < this.floatingLabels.length; i++) {
      const item = this.floatingLabels[i]!;
      item.active = false;
      if (item.text.scene) item.text.setVisible(false);
    }
    this.hideUnused(this.burstSpritePool, 0, this.prevBurstCount);
    this.prevBurstCount = 0;
    if (this.reticleLabel && this.reticleLabel.scene) {
      this.reticleLabel.setVisible(false);
    }
    this.bannerRemaining = 0;
    if (this.bannerText && this.bannerText.scene) {
      this.bannerText.setText('');
      this.bannerText.setAlpha(0);
    }
  }

  setSelection(selectedSlot: number | null, hoveredSlot: number | null, benchSelected = false): void {
    this.selectedSlot = selectedSlot;
    this.hoveredSlot = hoveredSlot;
    this.benchSelected = benchSelected;
  }

  syncState(
    snapshot: SimSnapshot,
    events: readonly SimEvent[],
    dtSec: number,
    ultPreviews: readonly (UltPreview | null)[] = [],
  ): void {
    this.pulseTime += dtSec;

    if (!this.isCreated) {
      this.pendingSnapshot = snapshot;
      this.pendingPreviews = ultPreviews;
      return;
    }

    if (snapshot.mapId !== this.currentMapId) {
      this.rebuildMapStaticLayer(snapshot.mapId);
    }

    this.frameStamp += 1;
    this.consumeEvents(events);
    this.syncHeroes(snapshot, dtSec);
    this.syncEnemies(snapshot);
    this.syncProjectiles(snapshot, dtSec);
    this.drawRangeAndSlotOverlays(snapshot);
    this.drawZonesAndBursts(snapshot, dtSec);
    this.drawGateAndEnemyOverlays(snapshot);
    this.drawUltPreviewReticles(snapshot, ultPreviews);
    this.updateFloatingLabels(dtSec);

    if (this.bannerRemaining > 0) {
      this.bannerRemaining = Math.max(0, this.bannerRemaining - dtSec);
      const alpha = this.bannerRemaining < 0.35 ? this.bannerRemaining / 0.35 : 1;
      this.bannerText.setAlpha(alpha);
    }
  }

  private drawMountainBackdrop(): void {
    const g = this.add.graphics().setDepth(2);

    g.fillStyle(0xe2d7c1, 0.72);
    g.beginPath();
    g.moveTo(0, 240);
    g.lineTo(140, 120);
    g.lineTo(310, 185);
    g.lineTo(520, 96);
    g.lineTo(740, 170);
    g.lineTo(960, 102);
    g.lineTo(1160, 168);
    g.lineTo(1280, 130);
    g.lineTo(1280, 720);
    g.lineTo(0, 720);
    g.closePath();
    g.fillPath();

    g.lineStyle(1.2, 0x8f836e, 0.25);
    for (let i = 0; i < 4; i++) {
      g.strokeEllipse(100, 560, 180 + i * 38, 90 + i * 24);
      g.strokeEllipse(1030, 150, 170 + i * 34, 85 + i * 20);
    }
  }

  private rebuildMapStaticLayer(mapId: MapId): void {
    for (let i = 0; i < this.mapStaticObjects.length; i++) {
      this.mapStaticObjects[i]!.destroy();
    }
    this.mapStaticObjects = [];
    this.slotImages = [];
    for (const sprite of this.heroSprites.values()) {
      sprite.destroy();
    }
    this.heroSprites.clear();
    this.heroAttackKick.clear();
    this.currentMapId = mapId;
    this.buildMapStaticLayer(mapId);
  }

  private buildMapStaticLayer(mapId: MapId): void {
    const mapDef = getMapDef(mapId);

    const terraceG = this.add.graphics().setDepth(3);
    terraceG.fillStyle(0xe7ddc9, 0.9);
    for (let i = 0; i < mapDef.terraceRects.length; i++) {
      const r = mapDef.terraceRects[i]!;
      terraceG.fillRoundedRect(r.x, r.y, r.w, r.h, 22);
    }
    terraceG.lineStyle(1.4, 0x9b8f7a, 0.45);
    for (let i = 0; i < mapDef.terraceRects.length; i++) {
      const r = mapDef.terraceRects[i]!;
      terraceG.strokeRoundedRect(r.x, r.y, r.w, r.h, 22);
    }
    this.mapStaticObjects.push(terraceG);

    const sealText = this.add
      .text(mapDef.sealPos.x, mapDef.sealPos.y, mapDef.name.split('').join('\n'), {
        fontFamily: '"Noto Serif SC", "Songti SC", serif',
        fontSize: '15px',
        color: '#8f836e',
        align: 'center',
        lineSpacing: 2,
      })
      .setOrigin(0.5, 0)
      .setAlpha(0.55)
      .setDepth(4);
    this.mapStaticObjects.push(sealText);

    this.drawMountainPath(mapDef.id);
    this.createRuneSlots(mapDef.id);
  }

  private drawMountainPath(mapId: MapId): void {
    const mapDef = getMapDef(mapId);
    const waypoints = mapDef.waypoints;
    const g = this.add.graphics().setDepth(6);
    this.mapStaticObjects.push(g);

    const strokePolyline = (width: number, color: number, alpha: number) => {
      g.lineStyle(width, color, alpha);
      g.beginPath();
      const first = waypoints[0]!;
      g.moveTo(first.x, first.y);
      for (let i = 1; i < waypoints.length; i++) {
        const pt = waypoints[i]!;
        g.lineTo(pt.x, pt.y);
      }
      g.strokePath();
    };

    strokePolyline(62, 0x8c7f69, 0.26);
    strokePolyline(54, 0x7b705e, 0.85);
    strokePolyline(48, 0xcfc3ab, 1.0);
    strokePolyline(34, 0xdad0bc, 0.72);

    const step = 76;
    for (let dist = 54; dist < mapDef.totalLength - 50; dist += step) {
      const sample = sampleMapPath(mapId, dist);
      const cos = Math.cos(sample.angle);
      const sin = Math.sin(sample.angle);
      const nx = -sin;
      const ny = cos;

      g.lineStyle(1, 0x9b8e78, 0.35);
      g.beginPath();
      g.moveTo(sample.x - nx * 20, sample.y - ny * 20);
      g.lineTo(sample.x + nx * 20, sample.y + ny * 20);
      g.strokePath();

      if (Math.floor(dist / step) % 2 === 0) {
        const tipX = sample.x + cos * 6;
        const tipY = sample.y + sin * 6;
        const backX = sample.x - cos * 4;
        const backY = sample.y - sin * 4;
        g.lineStyle(1.6, 0x786c58, 0.48);
        g.beginPath();
        g.moveTo(backX + nx * 5, backY + ny * 5);
        g.lineTo(tipX, tipY);
        g.lineTo(backX - nx * 5, backY - ny * 5);
        g.strokePath();
      }
    }

    const entry = waypoints[0]!;
    const second = waypoints[1] ?? entry;
    const verticalEntry = Math.abs(second.y - entry.y) > Math.abs(second.x - entry.x);
    g.fillStyle(0x272422, 0.92);
    if (verticalEntry) {
      g.fillRoundedRect(entry.x - 30, entry.y - 24, 60, 28, 6);
      g.lineStyle(2, 0x6e6454, 1);
      g.strokeRoundedRect(entry.x - 30, entry.y - 24, 60, 28, 6);
    } else {
      g.fillRoundedRect(entry.x - 24, entry.y - 30, 28, 60, 6);
      g.lineStyle(2, 0x6e6454, 1);
      g.strokeRoundedRect(entry.x - 24, entry.y - 30, 28, 60, 6);
    }
    const entryLabel = this.add
      .text(verticalEntry ? entry.x : entry.x - 10, verticalEntry ? entry.y - 38 : entry.y - 42, '入山关', {
        fontFamily: '"Noto Serif SC", "Microsoft YaHei", serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#463f35',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(10);
    this.mapStaticObjects.push(entryLabel);

    const exit = waypoints[waypoints.length - 1]!;
    g.fillStyle(0xf6efe0, 1);
    g.fillCircle(exit.x + 12, exit.y, 28);
    g.lineStyle(2.5, 0x1f8a8c, 0.9);
    g.strokeCircle(exit.x + 12, exit.y, 28);
    g.lineStyle(1.4, 0xc88a1c, 0.85);
    g.strokeCircle(exit.x + 12, exit.y, 20);
    const exitChar = this.add
      .text(exit.x + 12, exit.y, '阵', {
        fontFamily: '"Noto Serif SC", "Songti SC", serif',
        fontSize: '19px',
        fontStyle: 'bold',
        color: '#1f8a8c',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(10);
    const exitLabel = this.add
      .text(exit.x + 12, exit.y - 40, '封山阵眼', {
        fontFamily: '"Noto Serif SC", "Microsoft YaHei", serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#1f6a6c',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(10);
    this.mapStaticObjects.push(exitChar, exitLabel);
  }

  private createRuneSlots(mapId: MapId): void {
    const slots = getMapDef(mapId).slots;
    this.slotImages = [];
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]!;
      const img = this.add
        .image(slot.x, slot.y, slotTextureKey(slot.terrain))
        .setDepth(12)
        .setInteractive({ useHandCursor: true });

      img.on('pointerdown', () => this.callbacks.onSlotClick(slot.index));
      img.on('pointerover', () => this.callbacks.onSlotHover(slot.index));
      img.on('pointerout', () => this.callbacks.onSlotHover(null));
      this.slotImages.push(img);
      this.mapStaticObjects.push(img);

      const hk = this.add
        .text(slot.x - 35, slot.y - 33, `${slot.hotkey}`, {
          fontFamily: '"Noto Serif SC", monospace',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#f7f1e3',
          backgroundColor: '#3a332c',
          padding: { left: 5, right: 5, top: 1, bottom: 1 },
        })
        .setOrigin(0.5, 0.5)
        .setDepth(26);

      const labelColor =
        slot.terrain === 'highland' ? '#8c6115' : slot.terrain === 'choke' ? '#9c3623' : '#186b6a';
      const lbl = this.add
        .text(slot.x, slot.y + 42, slot.label, {
          fontFamily: '"Noto Serif SC", "Microsoft YaHei", serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: labelColor,
          backgroundColor: 'rgba(239, 231, 214, 0.9)',
          padding: { left: 4, right: 4, top: 1, bottom: 1 },
        })
        .setOrigin(0.5, 0.5)
        .setDepth(26);
      this.mapStaticObjects.push(hk, lbl);
    }
  }

  private pushBurst(burst: BurstVfx): void {
    if (this.bursts.length >= MAX_BURSTS) {
      if (!burst.isPriority && !burst.isDanger) return;
      // Evict the oldest non-priority burst first; otherwise fall back to oldest entry
      const evictIdx = this.bursts.findIndex((b) => !b.isPriority && !b.isDanger);
      if (evictIdx >= 0) {
        this.bursts.splice(evictIdx, 1);
      } else {
        this.bursts.shift();
      }
    }
    this.bursts.push(burst);
  }

  private consumeEvents(events: readonly SimEvent[]): void {
    let damageLabelsThisCall = 0;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      switch (ev.type) {
        case 'attack': {
          const color = RUNE_PALETTE[ev.color].hex;
          if (this.attackFlashes.length < MAX_ATTACK_FLASHES) {
            this.attackFlashes.push({
              fromX: ev.x,
              fromY: ev.y - 10,
              toX: ev.targetX,
              toY: ev.targetY,
              color,
              age: 0,
              duration: 0.24,
            });
          }
          this.pushBurst({
            x: ev.x,
            y: ev.y - 10,
            maxRadius: 26,
            color,
            age: 0,
            duration: 0.18,
            isDanger: false,
            isPriority: false,
            filled: false,
          });
          this.heroAttackKick.set(ev.slotIndex, 1.0);
          break;
        }
        case 'ult_cast': {
          const heroDef = HERO_DEFS[ev.heroId];
          this.showBanner(`${heroDef.name} · ${ev.ultName}`);
          this.pushBurst({
            x: ev.x,
            y: ev.y,
            maxRadius: 64,
            color: RUNE_PALETTE[ev.color].hex,
            age: 0,
            duration: 0.42,
            isDanger: false,
            isPriority: true,
            filled: true,
          });
          break;
        }
        case 'ult_impact': {
          const isPerfect = ev.timingGrade === 'perfect';
          const isEarly = ev.timingGrade === 'early';
          this.pushBurst({
            x: ev.x,
            y: ev.y,
            maxRadius: ev.radius,
            color: isPerfect ? GOLD_PERFECT : RUNE_PALETTE[ev.color].hex,
            age: 0,
            duration: isPerfect ? 0.58 : 0.46,
            isDanger: false,
            isPriority: true,
            filled: true,
          });
          if (ev.hitCount > 0) {
            const refundText = ev.energyRefund >= 1 ? ` +${Math.round(ev.energyRefund)}能` : '';
            const callout = ev.ultConflict
              ? `灵脉冲突 ×${ev.hitCount}`
              : isPerfect
                ? `破阵绝机 ×${ev.hitCount}${refundText}`
                : isEarly
                  ? `过早散阵 ×${ev.hitCount}`
                  : `命中 ${ev.hitCount}`;
            const textColor = isPerfect ? '#b8760b' : isEarly ? '#6e6559' : RUNE_PALETTE[ev.color].css;
            this.spawnFloatingText(ev.x, ev.y - 30, callout, textColor, isPerfect ? 17 : 14, true);
          }
          break;
        }
        case 'damage': {
          const color = RUNE_PALETTE[ev.color].hex;
          if (ev.source === 'basic') {
            const splash = HERO_DEFS[ev.heroId].splashRadius;
            this.pushBurst({
              x: ev.x,
              y: ev.y,
              maxRadius: splash > 0 ? Math.min(64, Math.max(36, splash)) : 20,
              color,
              age: 0,
              duration: splash > 0 ? 0.22 : 0.14,
              isDanger: false,
              isPriority: false,
              filled: splash > 0,
            });
          }
          if (damageLabelsThisCall < 6 && (ev.source === 'ult' || ev.isCrit || ev.amount >= 42)) {
            damageLabelsThisCall += 1;
            this.spawnFloatingText(
              ev.x,
              ev.y - 20,
              ev.isCrit ? `${Math.round(ev.amount)}!` : `${Math.round(ev.amount)}`,
              RUNE_PALETTE[ev.color].css,
              ev.source === 'ult' ? 16 : 12,
              false,
            );
          }
          break;
        }
        case 'enemy_killed': {
          const kDef = ENEMY_DEFS[ev.enemyType];
          this.pushBurst({
            x: ev.x,
            y: ev.y,
            maxRadius: kDef.isBoss ? 72 : kDef.isElite || ev.enemyType === 'stone_brute' ? 38 : 22,
            color: kDef.isBoss ? GOLD_PERFECT : 0x26282e,
            age: 0,
            duration: kDef.isBoss ? 0.48 : 0.24,
            isDanger: false,
            isPriority: Boolean(kDef.isBoss),
            filled: true,
          });
          break;
        }
        case 'enemy_leaked': {
          const blocked = ev.damage === 0;
          this.pushBurst({
            x: ev.x + 12,
            y: ev.y,
            maxRadius: blocked ? 44 : 56,
            color: blocked ? 0xc88a1c : DANGER_RED,
            age: 0,
            duration: blocked ? 0.42 : 0.55,
            isDanger: !blocked,
            isPriority: true,
            filled: true,
          });
          this.spawnFloatingText(
            ev.x + 12,
            ev.y - 28,
            blocked ? '盾挡' : `-${ev.damage}`,
            blocked ? '#c88a1c' : '#d92626',
            blocked ? 15 : 18,
            true,
          );
          break;
        }
        case 'wave_started': {
          this.showBanner(`第 ${ev.wave} 波 · ${ev.name}`);
          break;
        }
        case 'wave_cleared': {
          this.showBanner(`第 ${ev.wave} 波已清 · 选符整备`);
          break;
        }
        case 'hero_starred_up': {
          const heroDef = HERO_DEFS[ev.heroId];
          this.showBanner(`★ ${heroDef.name} 升至 ${ev.newStar} 星!`);
          if (ev.slotIndex !== null) {
            const s = getMapDef(this.currentMapId).slots[ev.slotIndex]!;
            this.pushBurst({
              x: s.x,
              y: s.y,
              maxRadius: 68,
              color: 0xe8b84b,
              age: 0,
              duration: 0.55,
              isDanger: false,
              isPriority: true,
              filled: true,
            });
          }
          break;
        }
        case 'rune_acquired': {
          this.showBanner(`获得符文 · ${ev.name}`);
          break;
        }
        case 'boss_skill': {
          const shockSuffix =
            ev.gateShieldShock && ev.gateHpShock
              ? `（破盾 -${ev.gateShieldShock} · 震伤阵眼 -${ev.gateHpShock}命）`
              : ev.gateHpShock
                ? `（震伤阵眼 -${ev.gateHpShock}命）`
                : ev.gateShieldShock
                  ? `（破盾 -${ev.gateShieldShock}）`
                  : '';
          this.showBanner(`首领施法 · ${ev.skillName}${shockSuffix}`);
          this.pushBurst({
            x: ev.x,
            y: ev.y,
            maxRadius: 88,
            color: DANGER_RED,
            age: 0,
            duration: 0.55,
            isDanger: true,
            isPriority: true,
            filled: true,
          });
          if (ev.gateHpShock || ev.gateShieldShock) {
            const wps = getMapDef(this.currentMapId).waypoints;
            const exitPt = wps[wps.length - 1]!;
            const isHpShock = Boolean(ev.gateHpShock);
            const shockCallout =
              ev.gateShieldShock && ev.gateHpShock
                ? `破盾-${ev.gateShieldShock} · 伤${ev.gateHpShock}命`
                : isHpShock
                  ? `震伤阵眼 -${ev.gateHpShock}命`
                  : `震盾 -${ev.gateShieldShock}`;
            this.pushBurst({
              x: exitPt.x + 12,
              y: exitPt.y,
              maxRadius: isHpShock ? 64 : 50,
              color: isHpShock ? DANGER_RED : GOLD_PERFECT,
              age: 0,
              duration: 0.58,
              isDanger: isHpShock,
              isPriority: true,
              filled: true,
            });
            this.spawnFloatingText(
              exitPt.x - 16,
              exitPt.y - 34,
              shockCallout,
              isHpShock ? '#d92626' : '#c88a1c',
              isHpShock ? 17 : 15,
              true,
            );
          }
          break;
        }
        case 'boss_interrupted': {
          this.showBanner(`破招打断 · ${ev.skillName}!`);
          this.spawnFloatingText(ev.x, ev.y - 36, '破招打断!', '#b8760b', 18, true);
          this.pushBurst({
            x: ev.x,
            y: ev.y,
            maxRadius: 76,
            color: GOLD_PERFECT,
            age: 0,
            duration: 0.55,
            isDanger: false,
            isPriority: true,
            filled: true,
          });
          break;
        }
        case 'game_over': {
          this.showBanner(ev.victory ? '青崖无恙 · 守关成功' : '封山阵破 · 墨潮覆径');
          break;
        }
      }
    }
  }

  private syncHeroes(snapshot: SimSnapshot, dtSec: number): void {
    let seenMask = 0;
    for (let i = 0; i < snapshot.heroes.length; i++) {
      const hero = snapshot.heroes[i]!;
      const def = HERO_DEFS[hero.id];
      seenMask |= 1 << hero.slotIndex;
      const texKey = heroTextureKey(def.silhouette, def.color);

      let kick = this.heroAttackKick.get(hero.slotIndex) ?? 0;
      if (kick > 0) {
        kick = Math.max(0, kick - dtSec * 6.5);
        this.heroAttackKick.set(hero.slotIndex, kick);
      }

      const kickOffsetX = Math.cos(hero.facingAngle) * kick * 4;
      const kickOffsetY = Math.sin(hero.facingAngle) * kick * 4;

      let sprite = this.heroSprites.get(hero.slotIndex);
      if (!sprite) {
        sprite = this.add.image(hero.x, hero.y - 10, texKey).setDepth(28);
        this.heroSprites.set(hero.slotIndex, sprite);
      } else {
        if (sprite.texture.key !== texKey) {
          sprite.setTexture(texKey);
        }
        sprite.setPosition(hero.x + kickOffsetX, hero.y - 10 + kickOffsetY);
      }
      const starScale = hero.star === 3 ? 1.14 : hero.star === 2 ? 1.07 : 1.0;
      const readyScale =
        snapshot.phase === 'wave' && hero.energy >= hero.maxEnergy
          ? 1 + 0.055 * Math.sin(this.pulseTime * 7.5)
          : 1;
      sprite.setScale(starScale * readyScale + kick * 0.08);
    }

    for (const [slotIdx, sprite] of this.heroSprites.entries()) {
      if ((seenMask & (1 << slotIdx)) === 0) {
        sprite.destroy();
        this.heroSprites.delete(slotIdx);
        this.heroAttackKick.delete(slotIdx);
      }
    }
  }

  private syncEnemies(snapshot: SimSnapshot): void {
    const stamp = this.frameStamp;
    for (let i = 0; i < snapshot.enemies.length; i++) {
      const enemy = snapshot.enemies[i]!;
      let entry = this.enemyMap.get(enemy.id);
      const texKey = enemyTextureKey(enemy.type);
      const drawY = enemy.isFlying ? enemy.y - 6 : enemy.y;
      if (!entry) {
        const sprite =
          this.enemyFreePool.pop() ?? this.add.image(enemy.x, drawY, texKey).setDepth(30);
        if (sprite.texture.key !== texKey) {
          sprite.setTexture(texKey);
        }
        sprite.setVisible(true);
        sprite.setPosition(enemy.x, drawY);
        entry = { sprite, lastSeen: stamp };
        this.enemyMap.set(enemy.id, entry);
      } else {
        entry.lastSeen = stamp;
        entry.sprite.setPosition(enemy.x, drawY);
      }
      const sprite = entry.sprite;
      const targetDepth = enemy.isBoss ? 32 : enemy.isFlying ? 31 : 30;
      if (sprite.depth !== targetDepth) {
        sprite.setDepth(targetDepth);
      }
      sprite.setRotation(enemy.angle);
      sprite.setAlpha(enemy.isStealth ? 0.36 : 1.0);
      const telegraphScale =
        enemy.bossTelegraphTimer > 0 ? 1 + 0.06 * Math.sin(this.pulseTime * 18) : 1.0;
      sprite.setScale(telegraphScale);
      if (enemy.freezeTimer > 0) {
        sprite.setTint(0x7be8e3);
      } else if (enemy.burnTimer > 0) {
        sprite.setTint(0xff9f85);
      } else if (enemy.hasteTimer > 0) {
        sprite.setTint(0xffd27d);
      } else if (enemy.slowRatio > 0) {
        sprite.setTint(0xa7dfdd);
      } else {
        sprite.clearTint();
      }
    }

    if (this.enemyMap.size > snapshot.enemies.length) {
      for (const [id, entry] of this.enemyMap) {
        if (entry.lastSeen !== stamp) {
          entry.sprite.setVisible(false);
          entry.sprite.setAlpha(1);
          entry.sprite.setScale(1);
          this.enemyFreePool.push(entry.sprite);
          this.enemyMap.delete(id);
        }
      }
    }
  }

  private syncProjectiles(snapshot: SimSnapshot, dtSec: number): void {
    const stamp = this.frameStamp;
    const trails = this.projectileTrailGraphics;
    trails.clear();

    // Draw crisp calligraphic rune-light attack streaks (in-place compaction)
    let writeFlash = 0;
    for (let i = 0; i < this.attackFlashes.length; i++) {
      const f = this.attackFlashes[i]!;
      f.age += dtSec;
      if (f.age >= f.duration) continue;
      this.attackFlashes[writeFlash++] = f;
      const t = 1 - f.age / f.duration;
      const dx = f.toX - f.fromX;
      const dy = f.toY - f.fromY;
      if (dx * dx + dy * dy > 1) {
        const reach = Math.min(1, (f.age / f.duration) * 3.2);
        const endX = f.fromX + dx * reach;
        const endY = f.fromY + dy * reach;
        trails.lineStyle(5.5 * t, f.color, 0.34 * t);
        trails.beginPath();
        trails.moveTo(f.fromX, f.fromY);
        trails.lineTo(endX, endY);
        trails.strokePath();
        trails.lineStyle(2.2 * t, 0xfffaf0, 0.82 * t);
        trails.beginPath();
        trails.moveTo(f.fromX, f.fromY);
        trails.lineTo(endX, endY);
        trails.strokePath();
      }
    }
    this.attackFlashes.length = writeFlash;

    // Pooled projectile sprites + luminous ribbon trails
    for (let i = 0; i < snapshot.projectiles.length; i++) {
      const proj = snapshot.projectiles[i]!;
      const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const texKey = projectileTextureKey(proj.color);

      let entry = this.projectileMap.get(proj.id);
      const tailLen = entry ? 38 : 22;
      const tailX = proj.x - cos * tailLen;
      const tailY = proj.y - sin * tailLen;

      const colorHex = RUNE_PALETTE[proj.color].hex;
      trails.lineStyle(6.0, colorHex, 0.3);
      trails.beginPath();
      trails.moveTo(tailX, tailY);
      trails.lineTo(proj.x, proj.y);
      trails.strokePath();

      trails.lineStyle(2.4, 0xfffaf0, 0.82);
      trails.beginPath();
      trails.moveTo(proj.x - cos * 18, proj.y - sin * 18);
      trails.lineTo(proj.x, proj.y);
      trails.strokePath();

      if (!entry) {
        const sprite =
          this.projectileFreePool.pop() ?? this.add.image(proj.x, proj.y, texKey).setDepth(36);
        if (sprite.texture.key !== texKey) {
          sprite.setTexture(texKey);
        }
        sprite.setVisible(true);
        sprite.setPosition(proj.x, proj.y);
        entry = { sprite, lastSeen: stamp };
        this.projectileMap.set(proj.id, entry);
      } else {
        entry.lastSeen = stamp;
        entry.sprite.setPosition(proj.x, proj.y);
      }
      entry.sprite.setRotation(angle);
    }

    if (this.projectileMap.size > snapshot.projectiles.length) {
      for (const [id, entry] of this.projectileMap) {
        if (entry.lastSeen !== stamp) {
          entry.sprite.setVisible(false);
          this.projectileFreePool.push(entry.sprite);
          this.projectileMap.delete(id);
        }
      }
    }
  }

  private drawRangeAndSlotOverlays(snapshot: SimSnapshot): void {
    const g = this.rangeGraphics;
    g.clear();

    const mapSlots = getMapDef(snapshot.mapId).slots;
    const focusSlot = this.selectedSlot ?? this.hoveredSlot;
    if (focusSlot !== null && focusSlot >= 0 && focusSlot < mapSlots.length) {
      const slotDef = mapSlots[focusSlot]!;
      const hero = snapshot.slots[focusSlot];
      if (hero) {
        const def = HERO_DEFS[hero.id];
        const pal = RUNE_PALETTE[def.color];
        g.fillStyle(pal.hex, 0.075);
        g.fillCircle(hero.x, hero.y, hero.effectiveRange);
        g.lineStyle(2.0, pal.hex, 0.62);
        g.strokeCircle(hero.x, hero.y, hero.effectiveRange);
        // On highland, also show base unboosted range so player sees exact +25%/+37% terrain expansion
        if (hero.terrain === 'highland' && hero.effectiveRange > def.range + 4) {
          g.lineStyle(1.3, 0x5c5347, 0.38);
          g.strokeCircle(hero.x, hero.y, def.range);
        }
      }
      g.lineStyle(2.8, this.selectedSlot === focusSlot ? 0x25211e : 0x8b7e68, 0.85);
      g.strokeCircle(slotDef.x, slotDef.y, 40);
    }

    if (snapshot.phase === 'prep' && (this.selectedSlot !== null || this.benchSelected)) {
      for (let i = 0; i < mapSlots.length; i++) {
        if (i === this.selectedSlot) continue;
        const s = mapSlots[i]!;
        g.lineStyle(1.6, 0x1f8a8c, 0.42 + 0.2 * Math.sin(this.pulseTime * 5));
        g.strokeCircle(s.x, s.y, 39);
      }
    }

    for (let i = 0; i < snapshot.heroes.length; i++) {
      const hero = snapshot.heroes[i]!;
      const def = HERO_DEFS[hero.id];
      const pal = RUNE_PALETTE[def.color];
      const energyRatio = Math.min(1, hero.energy / hero.maxEnergy);

      g.lineStyle(3.4, 0x3b352e, 0.22);
      g.strokeCircle(hero.x, hero.y, 35);
      if (energyRatio > 0.01) {
        g.lineStyle(3.4, pal.hex, 0.92);
        g.beginPath();
        g.arc(
          hero.x,
          hero.y,
          35,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * energyRatio,
          false,
        );
        g.strokePath();
      }

      // Outer golden overcharge arc when holding >100 energy
      if (hero.energy > hero.maxEnergy + 0.5 && hero.maxOvercharge > hero.maxEnergy) {
        const ocRatio = Math.min(
          1,
          (hero.energy - hero.maxEnergy) / (hero.maxOvercharge - hero.maxEnergy),
        );
        g.lineStyle(2.6, GOLD_PERFECT, 0.92);
        g.beginPath();
        g.arc(hero.x, hero.y, 39.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ocRatio, false);
        g.strokePath();
      }

      // Star pips under 2★ / 3★ heroes
      if (hero.star > 1) {
        const count = hero.star;
        const startX = hero.x - (count - 1) * 5;
        g.fillStyle(GOLD_PERFECT, 0.98);
        for (let s = 0; s < count; s++) {
          g.fillCircle(startX + s * 10, hero.y + 27, 3.3);
        }
      }

      const fx = hero.x + Math.cos(hero.facingAngle) * 30;
      const fy = hero.y + Math.sin(hero.facingAngle) * 30;
      g.fillStyle(pal.hex, 0.9);
      g.fillCircle(fx, fy, 3.6);

      if (snapshot.phase === 'wave' && hero.energy >= hero.maxEnergy) {
        const pulse = 40 + 5.5 * (0.5 + 0.5 * Math.sin(this.pulseTime * 7));
        g.lineStyle(2.4, pal.hex, 0.78);
        g.strokeCircle(hero.x, hero.y, pulse);
      }
    }

    for (let i = 0; i < this.slotImages.length; i++) {
      const img = this.slotImages[i]!;
      img.setScale(this.hoveredSlot === i || this.selectedSlot === i ? 1.04 : 1.0);
    }
  }

  private drawZonesAndBursts(snapshot: SimSnapshot, dtSec: number): void {
    const g = this.zoneGraphics;
    g.clear();

    for (let i = 0; i < snapshot.zones.length; i++) {
      const zone = snapshot.zones[i]!;
      const pal = RUNE_PALETTE[zone.color];
      const ratio = zone.duration > 0 ? Math.max(0, Math.min(1, zone.remaining / zone.duration)) : 0;

      if (zone.kind === 'ult_telegraph_fire') {
        const progress = 1 - ratio;
        g.fillStyle(pal.hex, 0.14 + 0.18 * progress);
        g.fillCircle(zone.x, zone.y, zone.radius);
        g.lineStyle(2.8, pal.hex, 0.95);
        g.strokeCircle(zone.x, zone.y, zone.radius);
        g.lineStyle(2.4, 0xfff0cc, 0.92);
        g.strokeCircle(zone.x, zone.y, Math.max(10, zone.radius * (1 - progress * 0.88)));
      } else if (zone.kind === 'frost_seal' || zone.kind === 'shadow_seal') {
        const fade = Math.min(1, zone.remaining * 1.4);
        g.fillStyle(pal.hex, 0.17 * fade);
        g.fillCircle(zone.x, zone.y, zone.radius);
        g.lineStyle(2.4, pal.hex, 0.8 * fade);
        g.strokeCircle(zone.x, zone.y, zone.radius);
        g.lineStyle(1.5, zone.kind === 'shadow_seal' ? 0x2b2622 : 0x7be8e3, 0.7 * fade);
        for (let k = 0; k < 8; k++) {
          const a = this.pulseTime * 0.4 + (k * Math.PI) / 4;
          g.beginPath();
          g.moveTo(zone.x + Math.cos(a) * 18, zone.y + Math.sin(a) * 18);
          g.lineTo(zone.x + Math.cos(a) * zone.radius, zone.y + Math.sin(a) * zone.radius);
          g.strokePath();
        }
      } else if (zone.kind === 'gold_slash_flash') {
        const fade = ratio;
        g.fillStyle(pal.hex, 0.22 * fade);
        g.fillCircle(zone.x, zone.y, zone.radius * (0.9 + 0.15 * (1 - fade)));
        g.lineStyle(5, 0xf6d475, 0.94 * fade);
        g.beginPath();
        g.arc(zone.x, zone.y, zone.radius * 0.82, zone.angle - 1.1, zone.angle + 1.1, false);
        g.strokePath();
        const backX = zone.x - Math.cos(zone.angle) * zone.radius * 0.9;
        const backY = zone.y - Math.sin(zone.angle) * zone.radius * 0.9;
        g.lineStyle(3.4, pal.hex, 0.88 * fade);
        g.beginPath();
        g.moveTo(zone.x + Math.cos(zone.angle) * 30, zone.y + Math.sin(zone.angle) * 30);
        g.lineTo(backX, backY);
        g.strokePath();
      }
    }

    // Pooled sprite-based impact/muzzle bursts (2 tris/burst instead of 398 tris/strokeCircle)
    let writeBurst = 0;
    for (let i = 0; i < this.bursts.length; i++) {
      const b = this.bursts[i]!;
      b.age += dtSec;
      if (b.age >= b.duration) continue;
      this.bursts[writeBurst] = b;

      const t = b.age / b.duration;
      const r = b.maxRadius * (0.28 + 0.82 * t);
      const alpha = (1 - t) * (b.isDanger ? 0.95 : 0.8);
      const texKey = b.filled ? 'vfx_ring_fill' : 'vfx_ring';
      const spr = this.acquirePooledImage(this.burstSpritePool, writeBurst, texKey, 37);
      if (spr.texture.key !== texKey) spr.setTexture(texKey);
      spr.setPosition(b.x, b.y);
      spr.setScale(Math.max(0.05, r / 58));
      spr.setTint(b.color);
      spr.setAlpha(alpha);
      spr.setVisible(true);
      writeBurst += 1;
    }
    this.bursts.length = writeBurst;
    this.hideUnused(this.burstSpritePool, writeBurst, this.prevBurstCount);
    this.prevBurstCount = writeBurst;
  }

  private drawGateAndEnemyOverlays(snapshot: SimSnapshot): void {
    const gate = this.gateGraphics;
    gate.clear();

    let hpIdx = 0;
    let shieldIdx = 0;
    let armorIdx = 0;
    let dangerIdx = 0;
    let armorBreakIdx = 0;
    let vulnIdx = 0;
    const dangerPulseAlpha = 0.65 + 0.35 * Math.sin(this.pulseTime * 14);

    for (let i = 0; i < snapshot.enemies.length; i++) {
      const e = snapshot.enemies[i]!;
      const isBrute = e.type === 'stone_brute';
      const drawY = e.isFlying ? e.y - 6 : e.y;
      const visualRadius = e.isBoss ? 38 : e.isElite ? 30 : isBrute ? 28 : e.type === 'ward_turtle' ? 24 : 19;
      const barW = e.isBoss ? 70 : e.isElite ? 52 : isBrute ? 46 : e.type === 'ward_turtle' ? 40 : 30;
      const barH = e.isBoss ? 7 : 5;
      const barX = e.x - barW / 2;
      const barY = drawY - visualRadius - 10;

      // Red outline STRICTLY reserved for imminent leak danger or boss skill telegraph (pooled sprite, 2 tris)
      if (e.dangerRatio >= LEAK_DANGER_RATIO || e.bossTelegraphTimer > 0) {
        const ring = this.acquirePooledImage(this.dangerRingPool, dangerIdx++, 'vfx_danger_ring', 40);
        ring.setPosition(e.x, drawY);
        ring.setScale((visualRadius + (e.bossTelegraphTimer > 0 ? 11 : 5)) / 42);
        ring.setAlpha(dangerPulseAlpha);
        ring.setVisible(true);
      }

      if (e.armorBreakTimer > 0) {
        const ring = this.acquirePooledImage(
          this.armorBreakRingPool,
          armorBreakIdx++,
          'vfx_armor_break_ring',
          41,
        );
        ring.setPosition(e.x, drawY);
        ring.setScale((visualRadius + 2) / 40);
        ring.setVisible(true);
      }

      if (e.vulnTimer > 0) {
        const tri = this.acquirePooledImage(this.vulnTriPool, vulnIdx++, 'vfx_vuln_tri', 44);
        tri.setPosition(e.x, barY - (e.shield > 0 ? 10 : 6));
        tri.setVisible(true);
      }

      if (e.hp < e.maxHp || e.shield > 0 || e.isBoss || e.isElite || isBrute) {
        const hpRatio = Math.max(0, Math.min(1, e.hp / e.maxHp));
        const bg = this.acquirePooledImage(this.hpBgPool, hpIdx, 'ui_pixel', 42);
        bg.setOrigin(0, 0);
        bg.setPosition(barX - 1, barY - 1);
        bg.setDisplaySize(barW + 2, barH + 2);
        bg.setTint(0x23201d);
        bg.setAlpha(0.78);
        bg.setVisible(true);

        const fill = this.acquirePooledImage(this.hpFillPool, hpIdx, 'ui_pixel', 43);
        fill.setOrigin(0, 0);
        fill.setPosition(barX, barY);
        fill.setDisplaySize(Math.max(0.5, barW * hpRatio), barH);
        fill.setTint(
          e.dangerRatio >= LEAK_DANGER_RATIO || e.bossTelegraphTimer > 0
            ? DANGER_RED
            : e.isBoss
              ? 0xc5422c
              : 0x5c5346,
        );
        fill.setAlpha(1);
        fill.setVisible(true);
        hpIdx += 1;

        if (e.shield > 0 && e.maxShield > 0) {
          const shRatio = Math.max(0, Math.min(1, e.shield / e.maxShield));
          const sh = this.acquirePooledImage(this.shieldFillPool, shieldIdx++, 'ui_pixel', 44);
          sh.setOrigin(0, 0);
          sh.setPosition(barX, barY - 4);
          sh.setDisplaySize(Math.max(1, barW * shRatio), 3);
          sh.setTint(0x6fe6df);
          sh.setAlpha(0.95);
          sh.setVisible(true);
        }

        if (e.effectiveArmor > 0) {
          const armor = this.acquirePooledImage(this.armorFillPool, armorIdx++, 'ui_pixel', 43);
          armor.setOrigin(0, 0);
          armor.setPosition(barX, barY + barH + 1);
          armor.setDisplaySize(barW * 0.45, 2.2);
          armor.setTint(0xe8b84b);
          armor.setAlpha(0.95);
          armor.setVisible(true);
        }
      }
    }

    this.hideUnused(this.hpBgPool, hpIdx, this.prevHpCount);
    this.hideUnused(this.hpFillPool, hpIdx, this.prevHpCount);
    this.hideUnused(this.shieldFillPool, shieldIdx, this.prevShieldCount);
    this.hideUnused(this.armorFillPool, armorIdx, this.prevArmorCount);
    this.hideUnused(this.dangerRingPool, dangerIdx, this.prevDangerCount);
    this.hideUnused(this.armorBreakRingPool, armorBreakIdx, this.prevArmorBreakCount);
    this.hideUnused(this.vulnTriPool, vulnIdx, this.prevVulnCount);

    this.prevHpCount = hpIdx;
    this.prevShieldCount = shieldIdx;
    this.prevArmorCount = armorIdx;
    this.prevDangerCount = dangerIdx;
    this.prevArmorBreakCount = armorBreakIdx;
    this.prevVulnCount = vulnIdx;

    if (snapshot.anyLeakDanger) {
      const wp = getMapDef(snapshot.mapId).waypoints;
      const exit = wp[wp.length - 1]!;
      const pulse = 0.5 + 0.5 * Math.sin(this.pulseTime * 12);
      gate.lineStyle(3.4, DANGER_RED, 0.45 + 0.5 * pulse);
      gate.strokeCircle(exit.x + 12, exit.y, 32 + pulse * 9);
    }
  }

  private drawUltPreviewReticles(
    snapshot: SimSnapshot,
    ultPreviews: readonly (UltPreview | null)[],
  ): void {
    const g = this.reticleGraphics;
    g.clear();

    if (snapshot.phase !== 'wave' || snapshot.enemies.length === 0) {
      this.reticleLabel.setVisible(false);
      return;
    }

    // Show hovered/selected ready hero preview first; otherwise spotlight the best live 破阵绝机 opportunity!
    let previewSlot = -1;
    const focusSlot = this.hoveredSlot ?? this.selectedSlot;
    if (focusSlot !== null && focusSlot >= 0 && focusSlot < ultPreviews.length && ultPreviews[focusSlot]) {
      previewSlot = focusSlot;
    } else {
      let bestHits = 0;
      for (let i = 0; i < ultPreviews.length; i++) {
        const p = ultPreviews[i];
        if (p && p.grade === 'perfect' && p.hitCount > bestHits) {
          bestHits = p.hitCount;
          previewSlot = i;
        }
      }
    }

    if (previewSlot < 0) {
      this.reticleLabel.setVisible(false);
      return;
    }

    const preview = ultPreviews[previewSlot]!;
    const hero = snapshot.slots[previewSlot];
    if (!hero) {
      this.reticleLabel.setVisible(false);
      return;
    }

    const def = HERO_DEFS[hero.id];
    const pal = RUNE_PALETTE[def.color];
    const isPerfect = preview.grade === 'perfect';
    const isEarly = preview.grade === 'early';
    const pulse = 0.5 + 0.5 * Math.sin(this.pulseTime * 9);

    const ringColor = isPerfect ? GOLD_PERFECT : isEarly ? 0x6f675b : pal.hex;
    const fillAlpha = isPerfect ? 0.14 + 0.06 * pulse : isEarly ? 0.04 : 0.09;
    const lineAlpha = isPerfect ? 0.92 : isEarly ? 0.55 : 0.78;

    g.fillStyle(ringColor, fillAlpha);
    g.fillCircle(preview.x, preview.y, preview.radius);
    g.lineStyle(isPerfect ? 2.8 : 1.8, ringColor, lineAlpha);
    g.strokeCircle(preview.x, preview.y, preview.radius);

    if (isPerfect) {
      g.lineStyle(1.8, pal.hex, 0.72);
      g.strokeCircle(preview.x, preview.y, preview.radius + 4 + pulse * 4);
      // Subtle targeting crosshair at impact center
      g.lineStyle(2, GOLD_PERFECT, 0.95);
      g.beginPath();
      g.moveTo(preview.x - 10, preview.y);
      g.lineTo(preview.x + 10, preview.y);
      g.moveTo(preview.x, preview.y - 10);
      g.lineTo(preview.x, preview.y + 10);
      g.strokePath();
    }

    const labelText =
      preview.willInterruptBoss && isPerfect
        ? `[${previewSlot + 1}] ${def.name} · 破招打断! ×${preview.hitCount}`
        : isPerfect
          ? `[${previewSlot + 1}] ${def.name} · 破阵绝机 ×${preview.hitCount}`
        : preview.ultConflict
          ? `[${previewSlot + 1}] ${def.name} · 灵脉冲突 ×${preview.hitCount}`
          : isEarly
            ? `[${previewSlot + 1}] ${def.name} · 过早散阵 ×${preview.hitCount}`
            : `[${previewSlot + 1}] ${def.name} · 常规 ×${preview.hitCount}`;

    const labelColor = isPerfect ? '#8c5400' : isEarly ? '#6e6559' : pal.css;
    if (labelText !== this.lastReticleText || labelColor !== this.lastReticleColor) {
      if (labelColor !== this.lastReticleColor) {
        this.reticleLabel.style.color = labelColor;
        this.lastReticleColor = labelColor;
      }
      if (labelText !== this.lastReticleText) {
        this.reticleLabel.setText(labelText);
        this.lastReticleText = labelText;
      } else {
        this.reticleLabel.updateText();
      }
    }
    this.reticleLabel
      .setPosition(
        Math.max(110, Math.min(970, preview.x)),
        Math.max(92, preview.y - preview.radius - 14),
      )
      .setVisible(true);
  }

  private acquirePooledImage(
    pool: Phaser.GameObjects.Image[],
    index: number,
    textureKey: string,
    depth: number,
  ): Phaser.GameObjects.Image {
    let img = pool[index];
    if (!img) {
      img = this.add.image(0, 0, textureKey).setDepth(depth).setVisible(false);
      pool[index] = img;
    }
    return img;
  }

  private hideUnused(pool: Phaser.GameObjects.Image[], activeCount: number, prevCount: number): void {
    const upper = Math.min(pool.length, prevCount);
    for (let i = activeCount; i < upper; i++) {
      pool[i]!.setVisible(false);
    }
  }

  private spawnFloatingText(
    x: number,
    y: number,
    label: string,
    color: string,
    size: number,
    priority = false,
  ): void {
    let slot: FloatingLabel | null = null;
    let oldest: FloatingLabel | null = null;
    let activeCount = 0;
    for (let i = 0; i < this.floatingLabels.length; i++) {
      const item = this.floatingLabels[i]!;
      if (item.active) {
        activeCount += 1;
        if (!oldest || item.age > oldest.age) {
          oldest = item;
        }
      } else if (!slot) {
        slot = item;
      }
    }
    if (!slot) {
      if (!priority || !oldest) return;
      slot = oldest;
    }

    const offsetX = ((activeCount % 3) - 1) * 18;
    const offsetY = -(activeCount % 2) * 14;
    slot.active = true;
    slot.age = 0;
    slot.duration = priority ? 0.85 : 0.65;
    slot.vy = -26;
    const sizeChanged = size !== slot.lastSize;
    const colorChanged = color !== slot.lastColor;
    const textChanged = label !== slot.lastLabel;
    if (sizeChanged) {
      let cached = this.floatingMetricsCache.get(size);
      if (!cached) {
        slot.text.style.setStyle({ color, fontSize: `${size}px` }, true, false);
        cached = slot.text.style.getTextMetrics();
        this.floatingMetricsCache.set(size, cached);
      } else {
        slot.text.style.setStyle({ color, fontSize: `${size}px`, metrics: cached }, false, false);
      }
      slot.lastSize = size;
      slot.lastColor = color;
      if (textChanged) {
        slot.text.setText(label);
        slot.lastLabel = label;
      } else {
        slot.text.updateText();
      }
    } else {
      if (colorChanged) {
        slot.text.style.color = color;
        slot.lastColor = color;
      }
      if (textChanged) {
        slot.text.setText(label);
        slot.lastLabel = label;
      } else if (colorChanged) {
        slot.text.updateText();
      }
    }
    slot.text.setPosition(x + offsetX, y + offsetY).setAlpha(1).setVisible(true);
  }

  private updateFloatingLabels(dtSec: number): void {
    for (let i = 0; i < this.floatingLabels.length; i++) {
      const item = this.floatingLabels[i]!;
      if (!item.active) continue;
      item.age += dtSec;
      if (item.age >= item.duration) {
        item.active = false;
        item.text.setVisible(false);
        continue;
      }
      item.text.y += item.vy * dtSec;
      item.text.setAlpha(1 - item.age / item.duration);
    }
  }

  private showBanner(message: string): void {
    this.bannerText.setText(message);
    this.bannerText.setAlpha(1);
    this.bannerRemaining = 1.65;
  }
}
