import Phaser from 'phaser';
import {
  HERO_DEFS,
  PATH_TOTAL_LENGTH,
  PATH_WAYPOINTS,
  RUNE_SLOTS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  samplePath,
  type SimEvent,
  type SimSnapshot,
} from '../sim';
import {
  RUNE_PALETTE,
  enemyTextureKey,
  generateProceduralTextures,
  heroTextureKey,
  projectileTextureKey,
  slotTextureKey,
} from './textures';

interface BurstVfx {
  x: number;
  y: number;
  maxRadius: number;
  color: number;
  age: number;
  duration: number;
  isDanger?: boolean;
  fillAlpha?: number;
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
}

export interface BattleSceneCallbacks {
  readonly onSlotClick: (slotIndex: number) => void;
  readonly onSlotHover: (slotIndex: number | null) => void;
}

export const LEAK_DANGER_RATIO = 0.78;
const DANGER_RED = 0xd92626;

export class BattleScene extends Phaser.Scene {
  private readonly callbacks: BattleSceneCallbacks;

  private isCreated = false;
  private pendingSnapshot: SimSnapshot | null = null;
  private selectedSlot: number | null = null;
  private hoveredSlot: number | null = null;
  private pulseTime = 0;

  private slotImages: Phaser.GameObjects.Image[] = [];
  private heroSprites = new Map<number, Phaser.GameObjects.Image>();
  private heroAttackKick = new Map<number, number>();
  private enemySprites = new Map<number, Phaser.GameObjects.Image>();
  private projectileSprites = new Map<number, Phaser.GameObjects.Image>();

  private rangeGraphics!: Phaser.GameObjects.Graphics;
  private zoneGraphics!: Phaser.GameObjects.Graphics;
  private gateGraphics!: Phaser.GameObjects.Graphics;
  private projectileTrailGraphics!: Phaser.GameObjects.Graphics;
  private overlayGraphics!: Phaser.GameObjects.Graphics;

  private bursts: BurstVfx[] = [];
  private attackFlashes: AttackFlashVfx[] = [];
  private floatingLabels: FloatingLabel[] = [];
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
    this.drawMountainPath();
    this.createRuneSlots();

    this.rangeGraphics = this.add.graphics().setDepth(18);
    this.zoneGraphics = this.add.graphics().setDepth(22);
    this.gateGraphics = this.add.graphics().setDepth(24);
    this.projectileTrailGraphics = this.add.graphics().setDepth(35);
    this.overlayGraphics = this.add.graphics().setDepth(42);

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
      this.bursts = [];
      this.attackFlashes = [];
      this.floatingLabels = [];
      this.bannerRemaining = 0;
      this.heroSprites.clear();
      this.heroAttackKick.clear();
      this.enemySprites.clear();
      this.projectileSprites.clear();
      this.slotImages = [];
    });

    this.isCreated = true;
    if (this.pendingSnapshot) {
      this.syncState(this.pendingSnapshot, [], 0);
      this.pendingSnapshot = null;
    }
  }

  resetEffects(): void {
    this.bursts = [];
    this.attackFlashes = [];
    this.heroAttackKick.clear();
    for (let i = 0; i < this.floatingLabels.length; i++) {
      const label = this.floatingLabels[i]!.text;
      if (label.scene) {
        label.destroy();
      }
    }
    this.floatingLabels = [];
    this.bannerRemaining = 0;
    if (this.bannerText && this.bannerText.scene) {
      this.bannerText.setText('');
      this.bannerText.setAlpha(0);
    }
  }

  setSelection(selectedSlot: number | null, hoveredSlot: number | null): void {
    this.selectedSlot = selectedSlot;
    this.hoveredSlot = hoveredSlot;
  }

  syncState(snapshot: SimSnapshot, events: readonly SimEvent[], dtSec: number): void {
    this.pulseTime += dtSec;

    if (!this.isCreated) {
      this.pendingSnapshot = snapshot;
      return;
    }

    this.consumeEvents(events);
    this.syncHeroes(snapshot, dtSec);
    this.syncEnemies(snapshot);
    this.syncProjectiles(snapshot, dtSec);
    this.drawRangeAndSlotOverlays(snapshot);
    this.drawZonesAndBursts(snapshot, dtSec);
    this.drawGateAndEnemyOverlays(snapshot);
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

    g.fillStyle(0xe7ddc9, 0.9);
    g.fillRoundedRect(200, 196, 680, 88, 22);
    g.fillRoundedRect(205, 388, 800, 88, 22);

    g.lineStyle(1.4, 0x9b8f7a, 0.45);
    g.strokeRoundedRect(200, 196, 680, 88, 22);
    g.strokeRoundedRect(205, 388, 800, 88, 22);

    g.lineStyle(1.2, 0x8f836e, 0.25);
    for (let i = 0; i < 4; i++) {
      g.strokeEllipse(100, 560, 180 + i * 38, 90 + i * 24);
      g.strokeEllipse(1030, 150, 170 + i * 34, 85 + i * 20);
    }

    this.add
      .text(1044, 118, '青\n崖\n山\n径', {
        fontFamily: '"Noto Serif SC", "Songti SC", serif',
        fontSize: '15px',
        color: '#8f836e',
        align: 'center',
        lineSpacing: 2,
      })
      .setOrigin(0.5, 0)
      .setAlpha(0.55)
      .setDepth(4);
  }

  private drawMountainPath(): void {
    const g = this.add.graphics().setDepth(6);

    const strokePolyline = (width: number, color: number, alpha: number) => {
      g.lineStyle(width, color, alpha);
      g.beginPath();
      const first = PATH_WAYPOINTS[0]!;
      g.moveTo(first.x, first.y);
      for (let i = 1; i < PATH_WAYPOINTS.length; i++) {
        const pt = PATH_WAYPOINTS[i]!;
        g.lineTo(pt.x, pt.y);
      }
      g.strokePath();
    };

    // Slightly wider carved stone roadbed matching enlarged ink spirits
    strokePolyline(62, 0x8c7f69, 0.26);
    strokePolyline(54, 0x7b705e, 0.85);
    strokePolyline(48, 0xcfc3ab, 1.0);
    strokePolyline(34, 0xdad0bc, 0.72);

    const step = 76;
    for (let dist = 54; dist < PATH_TOTAL_LENGTH - 50; dist += step) {
      const sample = samplePath(dist);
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

    const entry = PATH_WAYPOINTS[0]!;
    g.fillStyle(0x272422, 0.92);
    g.fillRoundedRect(entry.x - 24, entry.y - 30, 28, 60, 6);
    g.lineStyle(2, 0x6e6454, 1);
    g.strokeRoundedRect(entry.x - 24, entry.y - 30, 28, 60, 6);
    this.add
      .text(entry.x - 10, entry.y - 42, '入山关', {
        fontFamily: '"Noto Serif SC", "Microsoft YaHei", serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#463f35',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(10);

    const exit = PATH_WAYPOINTS[PATH_WAYPOINTS.length - 1]!;
    g.fillStyle(0xf6efe0, 1);
    g.fillCircle(exit.x + 12, exit.y, 28);
    g.lineStyle(2.5, 0x1f8a8c, 0.9);
    g.strokeCircle(exit.x + 12, exit.y, 28);
    g.lineStyle(1.4, 0xc88a1c, 0.85);
    g.strokeCircle(exit.x + 12, exit.y, 20);
    this.add
      .text(exit.x + 12, exit.y, '阵', {
        fontFamily: '"Noto Serif SC", "Songti SC", serif',
        fontSize: '19px',
        fontStyle: 'bold',
        color: '#1f8a8c',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(10);
    this.add
      .text(exit.x + 12, exit.y - 40, '封山阵眼', {
        fontFamily: '"Noto Serif SC", "Microsoft YaHei", serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#1f6a6c',
      })
      .setOrigin(0.5, 0.5)
      .setDepth(10);
  }

  private createRuneSlots(): void {
    this.slotImages = [];
    for (let i = 0; i < RUNE_SLOTS.length; i++) {
      const slot = RUNE_SLOTS[i]!;
      const img = this.add
        .image(slot.x, slot.y, slotTextureKey(slot.terrain))
        .setDepth(12)
        .setInteractive({ useHandCursor: true });

      img.on('pointerdown', () => this.callbacks.onSlotClick(slot.index));
      img.on('pointerover', () => this.callbacks.onSlotHover(slot.index));
      img.on('pointerout', () => this.callbacks.onSlotHover(null));
      this.slotImages.push(img);

      this.add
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
      this.add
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
    }
  }

  private consumeEvents(events: readonly SimEvent[]): void {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      switch (ev.type) {
        case 'attack': {
          // Visible launch flash arc & calligraphic rune streak + statue recoil
          const color = RUNE_PALETTE[ev.color].hex;
          this.attackFlashes.push({
            fromX: ev.x,
            fromY: ev.y - 10,
            toX: ev.targetX,
            toY: ev.targetY,
            color,
            age: 0,
            duration: 0.28,
          });
          this.bursts.push({
            x: ev.x,
            y: ev.y - 10,
            maxRadius: 28,
            color,
            age: 0,
            duration: 0.2,
          });
          this.heroAttackKick.set(ev.slotIndex, 1.0);
          break;
        }
        case 'ult_cast': {
          const heroDef = HERO_DEFS[ev.heroId];
          this.showBanner(`${heroDef.name} · ${ev.ultName}`);
          this.bursts.push({
            x: ev.x,
            y: ev.y,
            maxRadius: 64,
            color: RUNE_PALETTE[ev.color].hex,
            age: 0,
            duration: 0.44,
            fillAlpha: 0.2,
          });
          break;
        }
        case 'ult_impact': {
          this.bursts.push({
            x: ev.x,
            y: ev.y,
            maxRadius: ev.radius,
            color: RUNE_PALETTE[ev.color].hex,
            age: 0,
            duration: 0.5,
            fillAlpha: 0.22,
          });
          if (ev.hitCount > 0) {
            this.spawnFloatingText(ev.x, ev.y - 28, `命中 ${ev.hitCount}`, RUNE_PALETTE[ev.color].css, 15);
          }
          break;
        }
        case 'damage': {
          const color = RUNE_PALETTE[ev.color].hex;
          if (ev.source === 'basic') {
            const splash = HERO_DEFS[ev.heroId].splashRadius;
            this.bursts.push({
              x: ev.x,
              y: ev.y,
              maxRadius: splash > 0 ? Math.min(64, Math.max(36, splash)) : 22,
              color,
              age: 0,
              duration: splash > 0 ? 0.24 : 0.15,
              fillAlpha: splash > 0 ? 0.16 : 0.1,
            });
          }
          if (ev.source === 'ult' || ev.amount >= 36) {
            this.spawnFloatingText(
              ev.x,
              ev.y - 22,
              `${Math.round(ev.amount)}`,
              RUNE_PALETTE[ev.color].css,
              ev.source === 'ult' ? 16 : 12,
            );
          }
          break;
        }
        case 'enemy_killed': {
          this.bursts.push({
            x: ev.x,
            y: ev.y,
            maxRadius: ev.enemyType === 'stone_brute' ? 38 : 24,
            color: 0x26282e,
            age: 0,
            duration: 0.26,
            fillAlpha: 0.18,
          });
          break;
        }
        case 'enemy_leaked': {
          const blocked = ev.damage === 0;
          this.bursts.push({
            x: ev.x + 12,
            y: ev.y,
            maxRadius: blocked ? 44 : 56,
            color: blocked ? 0xc88a1c : DANGER_RED,
            age: 0,
            duration: blocked ? 0.42 : 0.55,
            isDanger: !blocked,
            fillAlpha: 0.18,
          });
          this.spawnFloatingText(
            ev.x + 12,
            ev.y - 28,
            blocked ? '盾挡' : `-${ev.damage}`,
            blocked ? '#c88a1c' : '#d92626',
            blocked ? 15 : 18,
          );
          break;
        }
        case 'wave_started': {
          this.showBanner(`第 ${ev.wave} 波 · ${ev.name}`);
          break;
        }
        case 'wave_cleared': {
          this.showBanner(`第 ${ev.wave} 波已清 · 整备符阵`);
          break;
        }
        case 'hero_starred_up': {
          const heroDef = HERO_DEFS[ev.heroId];
          this.showBanner(`★ ${heroDef.name} 升至 ${ev.newStar} 星!`);
          if (ev.slotIndex !== null) {
            const s = RUNE_SLOTS[ev.slotIndex]!;
            this.bursts.push({
              x: s.x,
              y: s.y,
              maxRadius: 68,
              color: 0xe8b84b,
              age: 0,
              duration: 0.55,
              fillAlpha: 0.24,
            });
          }
          break;
        }
        case 'rune_acquired': {
          this.showBanner(`获得符文 · ${ev.name}`);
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
    const activeSlots = new Set<number>();
    for (let i = 0; i < snapshot.heroes.length; i++) {
      const hero = snapshot.heroes[i]!;
      const def = HERO_DEFS[hero.id];
      activeSlots.add(hero.slotIndex);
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
      const readyScale =
        snapshot.phase === 'wave' && hero.energy >= hero.maxEnergy
          ? 1 + 0.055 * Math.sin(this.pulseTime * 7.5)
          : 1;
      sprite.setScale(readyScale + kick * 0.08);
    }

    for (const [slotIdx, sprite] of this.heroSprites.entries()) {
      if (!activeSlots.has(slotIdx)) {
        sprite.destroy();
        this.heroSprites.delete(slotIdx);
        this.heroAttackKick.delete(slotIdx);
      }
    }
  }

  private syncEnemies(snapshot: SimSnapshot): void {
    const activeIds = new Set<number>();
    for (let i = 0; i < snapshot.enemies.length; i++) {
      const enemy = snapshot.enemies[i]!;
      activeIds.add(enemy.id);
      let sprite = this.enemySprites.get(enemy.id);
      if (!sprite) {
        sprite = this.add.image(enemy.x, enemy.y, enemyTextureKey(enemy.type)).setDepth(30);
        this.enemySprites.set(enemy.id, sprite);
      } else {
        sprite.setPosition(enemy.x, enemy.y);
      }
      sprite.setRotation(enemy.angle);
      if (enemy.freezeTimer > 0) {
        sprite.setTint(0x7be8e3);
      } else if (enemy.burnTimer > 0) {
        sprite.setTint(0xff9f85);
      } else if (enemy.slowRatio > 0) {
        sprite.setTint(0xa7dfdd);
      } else {
        sprite.clearTint();
      }
    }

    for (const [id, sprite] of this.enemySprites.entries()) {
      if (!activeIds.has(id)) {
        sprite.destroy();
        this.enemySprites.delete(id);
      }
    }
  }

  private syncProjectiles(snapshot: SimSnapshot, dtSec: number): void {
    const activeIds = new Set<number>();
    const trails = this.projectileTrailGraphics;
    trails.clear();

    // Draw crisp calligraphic rune-light attack streaks from hero toward target
    const nextFlashes: AttackFlashVfx[] = [];
    for (let i = 0; i < this.attackFlashes.length; i++) {
      const f = this.attackFlashes[i]!;
      f.age += dtSec;
      if (f.age >= f.duration) continue;
      nextFlashes.push(f);
      const t = 1 - f.age / f.duration;
      const dx = f.toX - f.fromX;
      const dy = f.toY - f.fromY;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) {
        const reach = Math.min(1, (f.age / f.duration) * 3.2);
        const endX = f.fromX + dx * reach;
        const endY = f.fromY + dy * reach;
        trails.lineStyle(6 * t, f.color, 0.36 * t);
        trails.beginPath();
        trails.moveTo(f.fromX, f.fromY);
        trails.lineTo(endX, endY);
        trails.strokePath();
        trails.lineStyle(2.4 * t, 0xfffaf0, 0.85 * t);
        trails.beginPath();
        trails.moveTo(f.fromX, f.fromY);
        trails.lineTo(endX, endY);
        trails.strokePath();
      }
    }
    this.attackFlashes = nextFlashes;

    // Draw luminous ribbon trail + bright talisman sprite for every active projectile
    for (let i = 0; i < snapshot.projectiles.length; i++) {
      const proj = snapshot.projectiles[i]!;
      activeIds.add(proj.id);

      const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      let sprite = this.projectileSprites.get(proj.id);
      const tailLen = sprite ? 40 : 24;
      const tailX = proj.x - cos * tailLen;
      const tailY = proj.y - sin * tailLen;

      const colorHex = RUNE_PALETTE[proj.color].hex;
      trails.lineStyle(6.5, colorHex, 0.32);
      trails.beginPath();
      trails.moveTo(tailX, tailY);
      trails.lineTo(proj.x, proj.y);
      trails.strokePath();

      trails.lineStyle(2.6, 0xfffaf0, 0.85);
      trails.beginPath();
      trails.moveTo(proj.x - cos * 20, proj.y - sin * 20);
      trails.lineTo(proj.x, proj.y);
      trails.strokePath();

      if (!sprite) {
        sprite = this.add.image(proj.x, proj.y, projectileTextureKey(proj.color)).setDepth(36);
        this.projectileSprites.set(proj.id, sprite);
      } else {
        sprite.setPosition(proj.x, proj.y);
      }
      sprite.setRotation(angle);
    }

    for (const [id, sprite] of this.projectileSprites.entries()) {
      if (!activeIds.has(id)) {
        sprite.destroy();
        this.projectileSprites.delete(id);
      }
    }
  }

  private drawRangeAndSlotOverlays(snapshot: SimSnapshot): void {
    const g = this.rangeGraphics;
    g.clear();

    const focusSlot = this.selectedSlot ?? this.hoveredSlot;
    if (focusSlot !== null && focusSlot >= 0 && focusSlot < RUNE_SLOTS.length) {
      const slotDef = RUNE_SLOTS[focusSlot]!;
      const hero = snapshot.slots[focusSlot];
      if (hero) {
        const pal = RUNE_PALETTE[HERO_DEFS[hero.id].color];
        g.fillStyle(pal.hex, 0.08);
        g.fillCircle(hero.x, hero.y, hero.effectiveRange);
        g.lineStyle(1.8, pal.hex, 0.58);
        g.strokeCircle(hero.x, hero.y, hero.effectiveRange);
      }
      g.lineStyle(2.8, this.selectedSlot === focusSlot ? 0x25211e : 0x8b7e68, 0.85);
      g.strokeCircle(slotDef.x, slotDef.y, 40);
    }

    if (snapshot.phase === 'prep' && this.selectedSlot !== null) {
      for (let i = 0; i < RUNE_SLOTS.length; i++) {
        if (i === this.selectedSlot) continue;
        const s = RUNE_SLOTS[i]!;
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

      const fx = hero.x + Math.cos(hero.facingAngle) * 30;
      const fy = hero.y + Math.sin(hero.facingAngle) * 30;
      g.fillStyle(pal.hex, 0.9);
      g.fillCircle(fx, fy, 3.6);

      if (snapshot.phase === 'wave' && hero.energy >= hero.maxEnergy) {
        const pulse = 38 + 6 * (0.5 + 0.5 * Math.sin(this.pulseTime * 7));
        g.lineStyle(2.6, pal.hex, 0.8);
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

    // Draw impact/muzzle bursts above hero (28) and enemy (30) sprites on projectileTrailGraphics (35)
    const burstLayer = this.projectileTrailGraphics;
    const nextBursts: BurstVfx[] = [];
    for (let i = 0; i < this.bursts.length; i++) {
      const b = this.bursts[i]!;
      b.age += dtSec;
      if (b.age >= b.duration) continue;
      nextBursts.push(b);
      const t = b.age / b.duration;
      const r = b.maxRadius * (0.28 + 0.82 * t);
      const alpha = (1 - t) * (b.isDanger ? 0.95 : 0.82);
      if (b.fillAlpha) {
        burstLayer.fillStyle(b.color, b.fillAlpha * (1 - t));
        burstLayer.fillCircle(b.x, b.y, r);
      }
      burstLayer.lineStyle(b.isDanger ? 3.5 : 2.6, b.color, alpha);
      burstLayer.strokeCircle(b.x, b.y, r);
    }
    this.bursts = nextBursts;
  }

  private drawGateAndEnemyOverlays(snapshot: SimSnapshot): void {
    const g = this.overlayGraphics;
    g.clear();
    const gate = this.gateGraphics;
    gate.clear();

    let anyLeakDanger = false;

    for (let i = 0; i < snapshot.enemies.length; i++) {
      const e = snapshot.enemies[i]!;
      const visualRadius = e.type === 'stone_brute' ? 28 : 19;
      const barW = e.type === 'stone_brute' ? 46 : 30;
      const barH = 5;
      const barX = e.x - barW / 2;
      const barY = e.y - visualRadius - 10;

      // Red outline STRICTLY reserved for imminent leak danger
      if (e.dangerRatio >= LEAK_DANGER_RATIO) {
        anyLeakDanger = true;
        const pulseAlpha = 0.65 + 0.35 * Math.sin(this.pulseTime * 14);
        g.lineStyle(3, DANGER_RED, pulseAlpha);
        g.strokeCircle(e.x, e.y, visualRadius + 5);
      }

      if (e.armorBreakTimer > 0) {
        g.lineStyle(2.2, 0xf0c762, 0.92);
        g.strokeCircle(e.x, e.y, visualRadius + 2);
      }

      if (e.vulnTimer > 0) {
        g.fillStyle(0x38b6b0, 0.95);
        g.fillTriangle(e.x, barY - 8, e.x - 5, barY - 2, e.x + 5, barY - 2);
      }

      // HP bar (dark ink border + stone/danger-red fill)
      if (e.hp < e.maxHp || e.type === 'stone_brute') {
        const hpRatio = Math.max(0, Math.min(1, e.hp / e.maxHp));
        g.fillStyle(0x23201d, 0.78);
        g.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
        g.fillStyle(e.dangerRatio >= LEAK_DANGER_RATIO ? DANGER_RED : 0x5c5346, 1);
        g.fillRect(barX, barY, barW * hpRatio, barH);
        if (e.effectiveArmor > 0) {
          g.fillStyle(0xe8b84b, 0.95);
          g.fillRect(barX, barY - 3, barW * 0.45, 2.4);
        }
      }
    }

    if (anyLeakDanger) {
      const exit = PATH_WAYPOINTS[PATH_WAYPOINTS.length - 1]!;
      const pulse = 0.5 + 0.5 * Math.sin(this.pulseTime * 12);
      gate.lineStyle(3.4, DANGER_RED, 0.45 + 0.5 * pulse);
      gate.strokeCircle(exit.x + 12, exit.y, 32 + pulse * 9);
    }
  }

  private spawnFloatingText(x: number, y: number, label: string, color: string, size: number): void {
    if (this.floatingLabels.length >= 28) return;
    const idx = this.floatingLabels.length;
    const offsetX = ((idx % 3) - 1) * 18;
    const offsetY = -(idx % 2) * 14;
    const text = this.add
      .text(x + offsetX, y + offsetY, label, {
        fontFamily: '"Noto Serif SC", "Microsoft YaHei", sans-serif',
        fontSize: `${size}px`,
        fontStyle: 'bold',
        color,
        stroke: '#f7f1e3',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(54);
    this.floatingLabels.push({ text, vy: -26, age: 0, duration: 0.65 });
  }

  private updateFloatingLabels(dtSec: number): void {
    const alive: FloatingLabel[] = [];
    for (let i = 0; i < this.floatingLabels.length; i++) {
      const item = this.floatingLabels[i]!;
      item.age += dtSec;
      if (item.age >= item.duration) {
        item.text.destroy();
        continue;
      }
      item.text.y += item.vy * dtSec;
      item.text.setAlpha(1 - item.age / item.duration);
      alive.push(item);
    }
    this.floatingLabels = alive;
  }

  private showBanner(message: string): void {
    this.bannerText.setText(message);
    this.bannerText.setAlpha(1);
    this.bannerRemaining = 1.65;
  }
}
