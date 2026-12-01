import { describe, expect, it, vi } from 'vitest';
import {
  RunelineSim,
  TICK_RATE,
  type EnemyState,
  type MapId,
  type ProjectileState,
  type SimSnapshot,
} from '../../src/sim';
import {
  canRecordAbandonedRun,
  isOnboardingIsolated,
  type ModeIsolationState,
} from '../../src/meta/modeIsolation';
import { OnboardingTracker, type StorageLike } from '../../src/ui/onboarding';
import {
  MetaProgressStore,
  isDifficultyUnlocked,
} from '../../src/meta/storage';
import { SettingsStore } from '../../src/meta/settings';
import {
  exportSaveBackupJson,
  importSaveBackupAtomic,
} from '../../src/meta/backup';

vi.mock('phaser', () => ({
  default: {
    Scene: class MockScene {
      constructor(_key?: string) {}
    },
    Scenes: {
      Events: {
        DESTROY: 'destroy',
      },
    },
  },
}));

vi.mock('../../src/render/textures', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/render/textures')>();
  return {
    ...actual,
    ensureStaticMapTexture: vi.fn((_scene: unknown, mapId: string) => `static_map_${mapId}`),
    generateProceduralTextures: vi.fn(),
  };
});

import { BattleScene } from '../../src/render/BattleScene';

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  get size(): number {
    return this.map.size;
  }
}

interface MockSprite {
  scene: object | null;
  x: number;
  y: number;
  depth: number;
  visible: boolean;
  alpha: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  tintTopLeft: number;
  texture: { key: string };
  setTextureCalls: string[];
  clearTintCalls: number;
  destroyCalls: number;
  setDepth(d: number): MockSprite;
  setOrigin(_ox?: number, _oy?: number): MockSprite;
  setInteractive(_opts?: unknown): MockSprite;
  on(_evt: string, _fn: unknown): MockSprite;
  setTexture(key: string): MockSprite;
  setVisible(v: boolean): MockSprite;
  setAlpha(a: number): MockSprite;
  setScale(s: number): MockSprite;
  setRotation(r: number): MockSprite;
  setTint(t: number): MockSprite;
  clearTint(): MockSprite;
  destroy(): void;
}

function createMockSprite(x: number, y: number, key: string, depth = 30): MockSprite {
  const spr: MockSprite = {
    scene: {},
    x,
    y,
    depth,
    visible: true,
    alpha: 1,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    tintTopLeft: 0xffffff,
    texture: { key },
    setTextureCalls: [],
    clearTintCalls: 0,
    destroyCalls: 0,
    setDepth(d: number) {
      this.depth = d;
      return this;
    },
    setOrigin() {
      return this;
    },
    setInteractive() {
      return this;
    },
    on() {
      return this;
    },
    setTexture(nextKey: string) {
      this.texture = { key: nextKey };
      this.setTextureCalls.push(nextKey);
      return this;
    },
    setVisible(v: boolean) {
      this.visible = v;
      return this;
    },
    setAlpha(a: number) {
      this.alpha = a;
      return this;
    },
    setScale(s: number) {
      this.scaleX = s;
      this.scaleY = s;
      return this;
    },
    setRotation(r: number) {
      this.rotation = r;
      return this;
    },
    setTint(t: number) {
      this.tintTopLeft = t;
      return this;
    },
    clearTint() {
      this.tintTopLeft = 0xffffff;
      this.clearTintCalls += 1;
      return this;
    },
    destroy() {
      this.scene = null;
      this.destroyCalls += 1;
    },
  };
  return spr;
}

function createMockGraphics() {
  return {
    scene: {},
    clearCalls: 0,
    clear() {
      this.clearCalls += 1;
    },
    lineStyle() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    strokePath() {},
  };
}

function createMinimalSceneHarness(): {
  scene: BattleScene;
  graphics: Record<string, ReturnType<typeof createMockGraphics>>;
} {
  const scene = new BattleScene({
    onSlotClick: () => {},
    onSlotHover: () => {},
  });
  const graphics = {
    rangeGraphics: createMockGraphics(),
    zoneGraphics: createMockGraphics(),
    gateGraphics: createMockGraphics(),
    projectileTrailGraphics: createMockGraphics(),
    enemyBarGraphics: createMockGraphics(),
    reticleGraphics: createMockGraphics(),
  };
  const internal = scene as unknown as Record<string, unknown>;
  internal.add = {
    image: (x: number, y: number, key: string) => createMockSprite(x, y, key),
    text: (x: number, y: number, _txt: string) => createMockSprite(x, y, '__text__'),
  };
  Object.assign(internal, graphics);
  internal.reticleLabel = createMockSprite(0, 0, '__reticle__');
  internal.bannerText = createMockSprite(0, 0, '__banner__');
  return { scene, graphics };
}

function makeFakeEnemy(overrides: Partial<EnemyState>): EnemyState {
  return {
    id: 1,
    type: 'ink_runner',
    x: 420,
    y: 260,
    angle: 0,
    progress: 0.4,
    dangerRatio: 0.4,
    hp: 200,
    maxHp: 200,
    shield: 0,
    maxShield: 0,
    speed: 60,
    armor: 0,
    effectiveArmor: 0,
    leakDamage: 1,
    radius: 16,
    isFlying: false,
    isStealth: false,
    revealedTimer: 0,
    isElite: false,
    isBoss: false,
    hasteTimer: 0,
    bossTelegraphTimer: 0,
    bossSkillName: '',
    slowRatio: 0,
    slowTimer: 0,
    freezeTimer: 0,
    burnDps: 0,
    burnTimer: 0,
    armorBreakTimer: 0,
    vulnRatio: 0,
    vulnTimer: 0,
    ...overrides,
  };
}

function makeFakeProjectile(overrides: Partial<ProjectileState>): ProjectileState {
  return {
    id: 1,
    heroId: 'chizhu',
    heroInstanceId: 1,
    slotIndex: 0,
    color: 'vermilion',
    x: 200,
    y: 200,
    targetId: 1,
    targetX: 420,
    targetY: 260,
    speed: 420,
    damage: 45,
    splashRadius: 0,
    aoeDamageMult: 1,
    ...overrides,
  };
}

function makeFakeSnapshot(overrides: Partial<SimSnapshot> = {}): SimSnapshot {
  const sim = new RunelineSim(20260401, {
    starterHeroes: ['jinge', 'chizhu', 'linyan'],
    waveSet: 'm1_full',
  });
  return {
    ...sim.getSnapshot(),
    ...overrides,
  };
}

describe('M15-1A: Sandbox mode isolation, backup reset & BattleScene pool hygiene', () => {
  it('P0-1 / P1-2: isolates onboarding and abandon-recording for puzzle, custom, bench400, replay, and snapshot.puzzleId', () => {
    const standard: ModeIsolationState = {
      isBench400: false,
      isCustomMode: false,
      activePuzzleId: null,
      isReplay: false,
    };

    expect(isOnboardingIsolated(standard)).toBe(false);
    expect(canRecordAbandonedRun({ ...standard, runRecorded: false })).toBe(true);
    expect(canRecordAbandonedRun({ ...standard, runRecorded: true })).toBe(false);

    // Every sandbox / non-progression mode MUST block both onboarding writes and abandon recording
    const isolatedCases: ModeIsolationState[] = [
      { ...standard, isBench400: true },
      { ...standard, isCustomMode: true },
      { ...standard, activePuzzleId: 'pz_03_boss_interrupt' },
      { ...standard, isReplay: true },
    ];
    for (const st of isolatedCases) {
      expect(isOnboardingIsolated(st)).toBe(true);
      expect(canRecordAbandonedRun({ ...st, runRecorded: false })).toBe(false);
    }

    // Defense-in-depth: even if activePuzzleId were cleared prematurely, snapshot.puzzleId still isolates!
    const puzzleSim = new RunelineSim(1, { puzzleId: 'pz_03_boss_interrupt' });
    const puzzleSnap = puzzleSim.getSnapshot();
    expect(puzzleSnap.puzzleId).toBe('pz_03_boss_interrupt');
    expect(isOnboardingIsolated(standard, puzzleSnap)).toBe(true);
    expect(canRecordAbandonedRun({ ...standard, runRecorded: false }, puzzleSnap)).toBe(false);
  });

  it('P1-2: entering a puzzle trial never mutates or persists OnboardingTracker state when gated by isOnboardingIsolated', () => {
    const storage = new MemoryStorage();
    const guide = new OnboardingTracker(storage);
    const puzzleSim = new RunelineSim(1, { puzzleId: 'pz_03_boss_interrupt' });
    puzzleSim.issueCommand({ type: 'start_wave' });
    puzzleSim.step(TICK_RATE * 2);
    const snap = puzzleSim.getSnapshot();
    const events = puzzleSim.drainEvents();

    const state: ModeIsolationState = {
      isBench400: false,
      isCustomMode: false,
      activePuzzleId: 'pz_03_boss_interrupt',
      isReplay: false,
    };

    if (!isOnboardingIsolated(state, snap)) {
      guide.syncFromSnapshot(snap, events);
      guide.recordSwap();
    }

    expect(storage.size).toBe(0);
    expect(guide.isCompleted('draft')).toBe(false);
    expect(guide.isCompleted('terrain')).toBe(false);
    expect(guide.isCompleted('manual_ult')).toBe(false);
    expect(guide.isCompleted('boss_interrupt')).toBe(false);
  });

  it('P1-1: atomic save restore to a fresh profile revokes previously unlocked ascension difficulties', () => {
    const freshMeta = new MetaProgressStore(new MemoryStorage());
    const freshSettings = new SettingsStore(new MemoryStorage());
    const freshBackup = exportSaveBackupJson(freshMeta.getData(), freshSettings.get());

    const veteranStorage = new MemoryStorage();
    const veteranMeta = new MetaProgressStore(veteranStorage);
    const veteranSettings = new SettingsStore(new MemoryStorage());
    // Grant a normal victory so ink_tribulation unlocks on the veteran profile
    const winSim = new RunelineSim(9901, {
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      waveSet: 'm1_full',
    });
    veteranMeta.recordCompletedRun({
      mode: 'standard',
      snapshot: { ...winSim.getSnapshot(), phase: 'victory', wave: 30, totalWaves: 30, baseHp: 12 },
      stateHash: winSim.getStateHash(),
      replay: winSim.exportReplay(),
    });
    expect(isDifficultyUnlocked(veteranMeta.getData(), 'ink_tribulation')).toBe(true);

    const res = importSaveBackupAtomic(freshBackup, veteranMeta, veteranSettings);
    expect(res.ok).toBe(true);
    expect(isDifficultyUnlocked(veteranMeta.getData(), 'ink_tribulation')).toBe(false);
    expect(isDifficultyUnlocked(veteranMeta.getData(), 'abyss_seal')).toBe(false);
  });

  it('P1-3: resetEffects returns active enemy/projectile sprites to free pools, hides status pools, and clears all graphics', () => {
    const { scene, graphics } = createMinimalSceneHarness();
    const internal = scene as unknown as {
      frameStamp: number;
      enemyMap: Map<number, { sprite: MockSprite; lastSeen: number; lastAngle: number }>;
      enemyFreePools: Record<30 | 31 | 32, MockSprite[]>;
      projectileMap: Map<number, { sprite: MockSprite; lastSeen: number; lastAngle: number }>;
      projectileFreePool: MockSprite[];
      dangerRingPool: MockSprite[];
      armorBreakRingPool: MockSprite[];
      vulnTriPool: MockSprite[];
      prevDangerCount: number;
      prevArmorBreakCount: number;
      prevVulnCount: number;
      syncEnemies: (snap: SimSnapshot) => void;
      syncProjectiles: (snap: SimSnapshot, dtSec: number) => void;
    };

    const snap = makeFakeSnapshot({
      enemies: [
        makeFakeEnemy({
          id: 1,
          type: 'boss_w30_ink_sovereign',
          x: 420,
          y: 260,
          angle: 0.25,
          hp: 5000,
          maxHp: 5000,
          armor: 10,
          effectiveArmor: 10,
          speed: 40,
          isBoss: true,
          isStealth: true,
          burnTimer: 2,
          bossTelegraphTimer: 1.2,
          bossSkillName: '墨渊震荡',
        }),
        makeFakeEnemy({
          id: 2,
          type: 'gale_moth',
          x: 300,
          y: 220,
          progress: 0.2,
          speed: 80,
          isFlying: true,
          freezeTimer: 1,
        }),
      ],
      projectiles: [
        makeFakeProjectile({
          id: 1,
          color: 'vermilion',
          x: 200,
          y: 200,
          targetX: 420,
          targetY: 260,
        }),
      ],
    });

    internal.frameStamp = 1;
    internal.syncEnemies(snap);
    internal.syncProjectiles(snap, 1 / 60);

    expect(internal.enemyMap.size).toBe(2);
    expect(internal.projectileMap.size).toBe(1);
    const bossSpr = internal.enemyMap.get(1)!.sprite;
    const birdSpr = internal.enemyMap.get(2)!.sprite;
    const projSpr = internal.projectileMap.get(1)!.sprite;
    expect(bossSpr.alpha).toBeCloseTo(0.36);
    expect(bossSpr.tintTopLeft).not.toBe(0xffffff);

    // Seed active danger/armorBreak/vuln pools to confirm resetEffects hides them
    const dangerSpr = createMockSprite(0, 0, 'vfx_danger');
    const armorSpr = createMockSprite(0, 0, 'vfx_armor');
    const vulnSpr = createMockSprite(0, 0, 'vfx_vuln');
    internal.dangerRingPool = [dangerSpr];
    internal.armorBreakRingPool = [armorSpr];
    internal.vulnTriPool = [vulnSpr];
    internal.prevDangerCount = 1;
    internal.prevArmorBreakCount = 1;
    internal.prevVulnCount = 1;

    scene.resetEffects();

    expect(internal.enemyMap.size).toBe(0);
    expect(internal.projectileMap.size).toBe(0);
    expect(internal.enemyFreePools[32]).toContain(bossSpr);
    expect(internal.enemyFreePools[31]).toContain(birdSpr);
    expect(internal.projectileFreePool).toContain(projSpr);

    expect(bossSpr.visible).toBe(false);
    expect(bossSpr.alpha).toBe(1);
    expect(bossSpr.scaleX).toBe(1);
    expect(bossSpr.scaleY).toBe(1);
    expect(bossSpr.tintTopLeft).toBe(0xffffff);
    expect(projSpr.visible).toBe(false);

    expect(dangerSpr.visible).toBe(false);
    expect(armorSpr.visible).toBe(false);
    expect(vulnSpr.visible).toBe(false);
    expect(internal.prevDangerCount).toBe(0);
    expect(internal.prevArmorBreakCount).toBe(0);
    expect(internal.prevVulnCount).toBe(0);

    for (const g of Object.values(graphics)) {
      expect(g.clearCalls).toBeGreaterThanOrEqual(1);
    }
  });

  it('P1-3: syncEnemies/syncProjectiles rebind texture on same-ID collision and rebuildMapStaticLayer flushes active pools', () => {
    const { scene } = createMinimalSceneHarness();
    const internal = scene as unknown as {
      frameStamp: number;
      enemyMap: Map<number, { sprite: MockSprite; lastSeen: number; lastAngle: number }>;
      enemyFreePools: Record<30 | 31 | 32, MockSprite[]>;
      projectileMap: Map<number, { sprite: MockSprite; lastSeen: number; lastAngle: number }>;
      projectileFreePool: MockSprite[];
      syncEnemies: (snap: SimSnapshot) => void;
      syncProjectiles: (snap: SimSnapshot, dtSec: number) => void;
      rebuildMapStaticLayer: (mapId: MapId) => void;
    };

    const snapBoss = makeFakeSnapshot({
      enemies: [
        makeFakeEnemy({
          id: 1,
          type: 'boss_w30_ink_sovereign',
          x: 500,
          y: 260,
          progress: 0.5,
          angle: 0.4,
          hp: 5000,
          maxHp: 5000,
          speed: 40,
          isBoss: true,
        }),
      ],
      projectiles: [
        makeFakeProjectile({ id: 1, color: 'vermilion', x: 100, y: 100, targetX: 500, targetY: 260 }),
      ],
    });

    internal.frameStamp = 1;
    internal.syncEnemies(snapBoss);
    internal.syncProjectiles(snapBoss, 1 / 60);

    const enemySprite = internal.enemyMap.get(1)!.sprite;
    const projSprite = internal.projectileMap.get(1)!.sprite;
    expect(enemySprite.texture.key).toBe('enemy_boss_w30_ink_sovereign');
    expect(projSprite.texture.key).toBe('proj_vermilion');

    // Same ID=1 appears from a different run/type without resetEffects -> texture MUST rebind!
    const snapRunner = makeFakeSnapshot({
      enemies: [
        makeFakeEnemy({
          id: 1,
          type: 'ink_runner',
          isBoss: false,
        }),
      ],
      projectiles: [
        makeFakeProjectile({ id: 1, color: 'cyan', x: 140, y: 120, targetX: 400, targetY: 240 }),
      ],
    });

    internal.frameStamp = 2;
    internal.syncEnemies(snapRunner);
    internal.syncProjectiles(snapRunner, 1 / 60);

    expect(enemySprite.texture.key).toBe('enemy_ink_runner');
    expect(enemySprite.setTextureCalls).toContain('enemy_ink_runner');
    expect(enemySprite.depth).toBe(30);
    expect(projSprite.texture.key).toBe('proj_cyan');
    expect(projSprite.setTextureCalls).toContain('proj_cyan');

    // Switching map via rebuildMapStaticLayer must also release active enemy & projectile pools
    internal.rebuildMapStaticLayer('ink_spiral');
    expect(internal.enemyMap.size).toBe(0);
    expect(internal.projectileMap.size).toBe(0);
    expect(internal.enemyFreePools[30]).toContain(enemySprite);
    expect(internal.projectileFreePool).toContain(projSprite);
    expect(enemySprite.visible).toBe(false);
    expect(projSprite.visible).toBe(false);
  });
});
