import { describe, expect, it, vi } from 'vitest';
import {
  RunelineSim,
  TICK_RATE,
  type EnemyState,
  type MapId,
  type ProjectileState,
  type SimSnapshot,
  type UltPreview,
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
import { DEFAULT_KEYBINDINGS, SettingsStore } from '../../src/meta/settings';
import {
  exportSaveBackupJson,
  importSaveBackupAtomic,
} from '../../src/meta/backup';
import {
  buildPrepWaveIntel,
  formatBossTelegraphBanner,
  formatPrepSwapHint,
  getTerrainResonanceExtraRatio,
} from '../../src/ui/tacticalFeedback';
import {
  fitCanvasTextToWidth,
  layoutMutatorChipRows,
} from '../../src/meta/runCard';
import { ProceduralAudio } from '../../src/audio/sfx';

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
  text: string;
  style: { color: string };
  setText(t: string): MockSprite;
  updateText(): MockSprite;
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
    text: key,
    style: { color: '#000' },
    setText(t: string) {
      this.text = t;
      return this;
    },
    updateText() {
      return this;
    },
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
    text: (x: number, y: number, txt: string) => createMockSprite(x, y, txt),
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

describe('M15-1B-2: Custom hotkey sync, Block 2A UI hooks, RunCard wrapping & Audio hardening', () => {
  it('P2-3: propagates custom slot1..slot8 keybindings into Boss telegraph banner, BattleScene plinth hotkeys, and reticle label', () => {
    const customKb = {
      ...DEFAULT_KEYBINDINGS,
      slot1: 'KeyA',
      slot2: 'KeyS',
    };
    const previews: (UltPreview | null)[] = new Array(8).fill(null);
    previews[0] = {
      slotIndex: 0,
      heroId: 'jinge',
      x: 420,
      y: 260,
      radius: 120,
      hitCount: 3,
      comboCount: 1,
      maxDangerRatio: 0.6,
      grade: 'perfect',
      damageMult: 1.5,
      refundEnergy: 20,
      label: '破阵绝机',
      willInterruptBoss: true,
    };
    previews[1] = { ...previews[0]!, slotIndex: 1, heroId: 'chizhu' };

    const banner = formatBossTelegraphBanner('石甲震山', 0.8, previews, customKb);
    expect(banner).toContain('[A][S]');
    expect(banner).not.toContain('[1]');

    const { scene } = createMinimalSceneHarness();
    const internal = scene as unknown as {
      rebuildMapStaticLayer: (mapId: MapId) => void;
      slotHotkeyTexts: MockSprite[];
      reticleLabel: MockSprite;
      drawUltPreviewReticles: (snap: SimSnapshot, ultPreviews: readonly (UltPreview | null)[]) => void;
      reticleGraphics: { fillStyle: () => void; fillCircle: () => void; beginPath: () => void; closePath: () => void; fillPath: () => void; strokePath: () => void; lineStyle: () => void; moveTo: () => void; lineTo: () => void; clear: () => void };
    };
    Object.assign(internal.reticleGraphics, {
      fillStyle: () => {},
      fillPath: () => {},
      fillTriangle: () => {},
      closePath: () => {},
    });
    internal.rebuildMapStaticLayer('qingya_trail');
    expect(internal.slotHotkeyTexts[0]!.text).toBe('1');

    scene.setSlotHotkeyLabels(['A', 'S', 'D', 'F', '5', '6', '7', '8']);
    expect(internal.slotHotkeyTexts[0]!.text).toBe('A');
    expect(internal.slotHotkeyTexts[1]!.text).toBe('S');

    const waveSnap = makeFakeSnapshot({
      phase: 'wave',
      enemies: [makeFakeEnemy({ id: 1, type: 'boss_w5_rocklord', isBoss: true })],
    });
    internal.drawUltPreviewReticles(waveSnap, previews);
    expect(internal.reticleLabel.text).toContain('[A]');
    expect(internal.reticleLabel.text).not.toContain('[1]');
  });

  it('Block 2A UI hooks: reflects pact_terrain_resonance in prep swap range and mut_iron_vanguard in prep shield intel', () => {
    expect(getTerrainResonanceExtraRatio([])).toBe(0);
    expect(getTerrainResonanceExtraRatio(['pact_terrain_resonance', 'pact_terrain_resonance'])).toBe(1);

    const baseSim = new RunelineSim(99100, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
    });
    const baseSnap = baseSim.getSnapshot();
    const baseHint = formatPrepSwapHint(baseSnap, 0, null, 3)!;
    const boostedSnap: SimSnapshot = {
      ...baseSnap,
      endlessPacts: ['pact_terrain_resonance'],
    };
    const boostedHint = formatPrepSwapHint(boostedSnap, 0, null, 3)!;
    // Highland range boosts further with pact_terrain_resonance (+50% terrain bonus)
    expect(boostedHint).not.toBe(baseHint);
    const matchBase = baseHint.match(/(\d+)px/);
    const matchBoost = boostedHint.match(/(\d+)px/);
    expect(Number(matchBoost![1])).toBeGreaterThan(Number(matchBase![1]));

    const ironSim = new RunelineSim(99101, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      weeklyMutators: ['mut_iron_vanguard'],
    });
    const intel = buildPrepWaveIntel(ironSim.getSnapshot());
    expect(intel?.traits.some((t) => t.key === 'shield')).toBe(true);
  });

  it('P2-3 RunCard layout: clamps long subtitle before vermilion seal and wraps 3 mutator chips across rows cleanly', () => {
    const charW = (s: string) => s.length * 14;
    const fitted = fitCanvasTextToWidth('自定义奇局 · RLC-XXXX-YYYY-ZZZZ · 3层·绝境 | 太极墨涡 | 种子 #999999999 | 60Hz 哈希 aabbccdd', 400, charW);
    expect(charW(fitted)).toBeLessThanOrEqual(400);
    expect(fitted.endsWith('…')).toBe(true);

    const chips = [
      '✦ 连携狂潮：绝机连携+30%/过早-20%',
      '✦ 重甲铁壁：阵眼双倍盾/敌军+25%墨盾',
      '✦ 隘口灵脉：三地形加成翻倍',
    ];
    const layout = layoutMutatorChipRows(chips, charW, 792, 884);
    expect(layout.rowCount).toBe(2);
    for (const p of layout.placements) {
      const limit = p.row === 0 ? 792 : 884;
      expect(p.xOffset + p.width).toBeLessThanOrEqual(limit);
    }
  });

  it('P2-4 Audio hardening: resumes iOS interrupted AudioContext, auto-resyncs on OS statechange, suppresses wave_cleared on victory tick, and caps duplicate batch cues', async () => {
    let resumeCalls = 0;
    let oscCount = 0;
    let ctxConstructs = 0;
    let deferredResumeResolve: (() => void) | null = null;
    const listeners = new Set<() => void>();
    const mockCtx = {
      state: 'interrupted' as string,
      currentTime: 5,
      destination: {},
      addEventListener(evt: string, fn: () => void) {
        if (evt === 'statechange') listeners.add(fn);
      },
      removeEventListener(evt: string, fn: () => void) {
        if (evt === 'statechange') listeners.delete(fn);
      },
      emitStateChange(next: string) {
        this.state = next;
        for (const fn of listeners) fn();
      },
      resume() {
        resumeCalls += 1;
        if (deferredResumeResolve !== null) {
          return new Promise<void>((resolve) => {
            deferredResumeResolve = () => {
              this.emitStateChange('running');
              resolve();
            };
          });
        }
        // Emit statechange BEFORE Promise resolution, matching real browser Web Audio timing
        this.emitStateChange('running');
        return Promise.resolve();
      },
      close: () => Promise.resolve(),
      createOscillator() {
        oscCount += 1;
        return {
          type: 'sine',
          onended: null,
          frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
          connect: () => {},
          disconnect: () => {},
          start: () => {},
          stop: () => {},
        };
      },
      createGain() {
        return {
          gain: {
            value: 1,
            setValueAtTime: () => {},
            linearRampToValueAtTime: () => {},
            exponentialRampToValueAtTime: () => {},
          },
          connect: () => {},
          disconnect: () => {},
        };
      },
    };
    const origWin = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {
      AudioContext: function MockAC() {
        ctxConstructs += 1;
        return mockCtx;
      },
    };
    try {
      const sfx = new ProceduralAudio();
      sfx.setVolume(0.8);
      sfx.setExternalActive(true);
      let readyCallbacks = 0;
      sfx.setOnContextReady(() => {
        readyCallbacks += 1;
      });

      // iOS 'interrupted' state must trigger resume() and fire onContextReady EXACTLY ONCE
      // even when statechange fires prior to resume() Promise resolution!
      sfx.unlock();
      await Promise.resolve();
      expect(resumeCalls).toBe(1);
      expect(readyCallbacks).toBe(1);

      // Re-calling unlock() while already running does NOT double-fire onContextReady,
      // while OS interrupt -> auto-resume statechange DOES fire onContextReady automatically!
      sfx.unlock();
      expect(readyCallbacks).toBe(1);
      mockCtx.emitStateChange('interrupted');
      mockCtx.emitStateChange('running');
      expect(readyCallbacks).toBe(2);

      // Same-tick wave_cleared + game_over(victory) suppresses wave_cleared arpeggio (only 5 victory notes, not 4+5=9)
      oscCount = 0;
      sfx.playEvents([
        { type: 'wave_cleared', tick: 100, wave: 30, baseHp: 20 },
        { type: 'game_over', tick: 100, victory: true, wave: 30, baseHp: 20 },
      ]);
      expect(oscCount).toBe(5);

      // Duplicate major cues in one batch (e.g. 4x replay step) are capped to 1 playback per type
      oscCount = 0;
      sfx.playEvents([
        { type: 'boss_skill', tick: 110, enemyId: 1, enemyType: 'boss_w5_rocklord', skillName: '石甲震山', x: 400, y: 200 },
        { type: 'boss_skill', tick: 111, enemyId: 1, enemyType: 'boss_w5_rocklord', skillName: '石甲震山', x: 400, y: 200 },
        { type: 'boss_skill', tick: 112, enemyId: 1, enemyType: 'boss_w5_rocklord', skillName: '石甲震山', x: 400, y: 200 },
      ]);
      expect(oscCount).toBe(1);

      // Destroying while playTestCue() resume() is pending must NOT play or recreate AudioContext
      mockCtx.emitStateChange('suspended');
      deferredResumeResolve = () => {};
      oscCount = 0;
      sfx.playTestCue();
      sfx.destroy();
      sfx.destroy(); // idempotent double destroy
      expect(listeners.size).toBe(0);
      expect(sfx.getContext()).toBeNull();
      deferredResumeResolve();
      await Promise.resolve();
      expect(oscCount).toBe(0);
      expect(ctxConstructs).toBe(1);
      expect(sfx.getContext()).toBeNull();
    } finally {
      if (origWin === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = origWin;
      }
    }
  });
});
