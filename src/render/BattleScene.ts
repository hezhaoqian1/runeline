import Phaser from 'phaser';
import {
  DEFAULT_MAP_ID,
  ENEMY_DEFS,
  HERO_DEFS,
  LEAK_DANGER_RATIO,
  MIRROR_CROSSING_PAIRS,
  computeProjectedHeroRange,
  getDifficultyDef,
  getHeroTerrainFit,
  getMapDef,
  getMapExitGateCenter,
  getMapMirrorPartnerSlot,
  sampleMapPathInto,
  type HeroId,
  type MapId,
  type RuneSlotDef,
  type SimEvent,
  type SimSnapshot,
  type UltPreview,
} from '../sim';
import {
  buildReticleMetaKey,
  classifyUltVisualUrgency,
  computeForfeitedOverchargeEnergy,
  computeMirrorLinkPreview,
  computeOverchargeBonusPct,
  describeSlotMirrorLink,
  evaluateBossInterruptReserve,
  evaluateLiveCrossfireUltState,
  evaluateLiveUltTactics,
  formatUltReticleDisplay,
  getMirrorCordControlOffset,
  getTerrainResonanceExtraRatio,
  getUpcomingWaveTerrainMask,
  hasUpcomingStealthWave,
  pickSpotlightUltSlot,
  predictMirrorLinkBreaksAfterMove,
  predictTriBalanceAfterMove,
  resolveCanvasBannerPosition,
  shouldHoldUltForBossReserve,
  shouldUploadReticleText,
  summarizeComboAndResonanceWindow,
  type BossInterruptReserveSummary,
  type ComboAndResonanceSummary,
  type LiveCrossfireVerdict,
  type LiveUltTactics,
  type MirrorLinkPreview,
  type UltVisualUrgency,
} from '../ui/tacticalFeedback';
import type { GraphicsQuality } from '../meta/settings';
import {
  RUNE_PALETTE,
  enemyTextureKey,
  ensureStaticMapTexture,
  generateProceduralTextures,
  heroTextureKey,
  projectileTextureKey,
  slotTextureKey,
  uiDotTextureKey,
} from './textures';
import {
  BATTLE_SCENE_POOL_PREWARM,
  computeEnemyRimBudget,
  computeSealStampPosition,
  computeSealStampTransform,
  sealStampTextureKey,
  selectUltSealStamp,
  type SealStampKind,
} from './combatFeel';

export { LEAK_DANGER_RATIO };

const SCRATCH_ROAD_PT = { x: 0, y: 0, angle: 0 };

interface SealStampVfx {
  kind: SealStampKind;
  x: number;
  y: number;
  age: number;
  duration: number;
  rotation: number;
  tick: number;
}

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
  isPriority: boolean;
  lastLabel: string;
  lastColor: string;
  lastSize: number;
}

interface PooledSpriteEntry {
  sprite: Phaser.GameObjects.Image;
  lastSeen: number;
  lastAngle: number;
  kindKey: string;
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
const MAX_SEAL_STAMPS = 3;

export class BattleScene extends Phaser.Scene {
  private readonly callbacks: BattleSceneCallbacks;

  private isCreated = false;
  private pendingSnapshot: SimSnapshot | null = null;
  private pendingPreviews: readonly (UltPreview | null)[] = [];
  private selectedSlot: number | null = null;
  private hoveredSlot: number | null = null;
  private selectedHeroId: HeroId | null = null;
  private pulseTime = 0;
  private enemyFrameStamp = 0;
  private projFrameStamp = 0;
  private lastSyncedWaveTick = -1;
  private lastSyncedWaveQuality: GraphicsQuality = 'high';
  private lastSyncedWaveMap: MapId = DEFAULT_MAP_ID;
  private currentMapId: MapId = DEFAULT_MAP_ID;
  private mapStaticObjects: Phaser.GameObjects.GameObject[] = [];

  private slotImages: Phaser.GameObjects.Image[] = [];
  private slotHotkeyTexts: Phaser.GameObjects.Text[] = [];
  private slotHotkeyLabels: string[] = ['1', '2', '3', '4', '5', '6', '7', '8'];
  private heroSprites = new Map<number, Phaser.GameObjects.Image>();
  private heroAttackKick = new Map<number, number>();

  // Pooled sprite collections for 400-enemy @ 60fps (zero per-frame destroy/create or Graphics.strokeCircle churn)
  private enemyMap = new Map<number, PooledSpriteEntry>();
  private enemyFreePools: Record<30 | 31 | 32, Phaser.GameObjects.Image[]> = {
    30: [],
    31: [],
    32: [],
  };
  private enemyEntryFreePool: PooledSpriteEntry[] = [];
  private projectileMap = new Map<number, PooledSpriteEntry>();
  private projectileFreePool: Phaser.GameObjects.Image[] = [];

  private heroStarAuraPool: Phaser.GameObjects.Image[] = [];
  private heroRingTrackPool: Phaser.GameObjects.Image[] = [];
  private heroDotPool: Phaser.GameObjects.Image[] = [];
  private shieldRimPool: Phaser.GameObjects.Image[] = [];
  private freezeRimPool: Phaser.GameObjects.Image[] = [];
  private burnRimPool: Phaser.GameObjects.Image[] = [];
  private dangerRingPool: Phaser.GameObjects.Image[] = [];
  private armorBreakRingPool: Phaser.GameObjects.Image[] = [];
  private vulnTriPool: Phaser.GameObjects.Image[] = [];
  private burstSpritePool: Phaser.GameObjects.Image[] = [];
  private stampPool: Phaser.GameObjects.Image[] = [];
  private chargeWakePool: Phaser.GameObjects.Image[] = [];
  private bannerAuraPool: Phaser.GameObjects.Image[] = [];
  private bannerPulsePool: Phaser.GameObjects.Image[] = [];

  private prevHeroStarAuraCount = 0;
  private prevHeroRingCount = 0;
  private prevHeroDotCount = 0;
  private prevShieldRimCount = 0;
  private prevFreezeRimCount = 0;
  private prevBurnRimCount = 0;
  private prevDangerCount = 0;
  private prevArmorBreakCount = 0;
  private prevVulnCount = 0;
  private prevBurstCount = 0;
  private prevStampCount = 0;
  private prevChargeWakeCount = 0;
  private prevBannerAuraCount = 0;
  private prevBannerPulseCount = 0;

  private barBgBuf: number[] = [];
  private barNormBuf: number[] = [];
  private barExecBuf: number[] = [];
  private barBossBuf: number[] = [];
  private barDangerBuf: number[] = [];
  private barArmorBuf: number[] = [];
  private barShieldBuf: number[] = [];
  private setupMarkBuf: number[] = [];
  private execMarkBuf: number[] = [];
  private activeChargerBuf: number[] = [];
  private cachedPrepCueKey = '';
  private cachedPrepCueMask = 0;

  private gateCrescendoGraphics!: Phaser.GameObjects.Graphics;
  private gate42Label!: Phaser.GameObjects.Text;
  private gate60Label!: Phaser.GameObjects.Text;
  private lastGateOverlayMapId: MapId | null = null;
  private lastGateOverlayActive = false;
  private prevCrossfireWindowTimer = 0;
  private prevCrossfireLastHeroId: HeroId | null = null;
  private prevCrossfireTick = 0;
  private readonly reusableCrossfireCtx: { windowTimer: number; lastHeroId: HeroId | null } = {
    windowTimer: 0,
    lastHeroId: null,
  };
  private readonly reusableReservedSlots: boolean[] = [
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
  ];
  private readonly reusableComboPayoffSlots: boolean[] = [
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
  ];
  private readonly reusableSpotlightOpts: {
    reservedSlots: boolean[];
    comboPayoffSlots: boolean[];
    primerSlot: number | null;
  } = {
    reservedSlots: this.reusableReservedSlots,
    comboPayoffSlots: this.reusableComboPayoffSlots,
    primerSlot: null,
  };
  private lastWaveUrgencyTick = -1;
  private lastWaveUrgencySig = -1;
  private lastWaveUrgencyPreviews: readonly (UltPreview | null)[] | null = null;
  private cachedWaveBossReserve: BossInterruptReserveSummary | null = null;
  private cachedWaveComboSummary: ComboAndResonanceSummary | null = null;
  private lastSlotUrgencyTick = -1;
  private lastSlotUrgencyPreviews: readonly (UltPreview | null)[] | null = null;
  private lastSlotUrgencyTactics: readonly (LiveUltTactics | null)[] | null = null;
  private lastSlotUrgencyBossReserve: BossInterruptReserveSummary | null = null;
  private lastSlotUrgencyCombo: ComboAndResonanceSummary | null = null;
  private readonly cachedSlotUrgencies: (UltVisualUrgency | null)[] = [
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ];
  private readonly cachedSlotCrossfires: (LiveCrossfireVerdict | undefined)[] = [
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ];
  private readonly cachedSlotPreviewRefs: (UltPreview | null)[] = [
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ];
  private readonly cachedSlotTacticsRefs: (LiveUltTactics | null)[] = [
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ];
  private readonly reusableUrgencyOpts: {
    isBossReserveHold: boolean;
    isRecommendedPrimer: boolean;
    liveCrossfire?: LiveCrossfireVerdict;
  } = {
    isBossReserveHold: false,
    isRecommendedPrimer: false,
  };
  private lastReticleEvalTick = -1;
  private lastReticleEvalSlot = -1;
  private lastReticleEvalHotkey = '';
  private lastReticleEvalPreviews: readonly (UltPreview | null)[] | null = null;
  private lastReticleEvalTactics: readonly (LiveUltTactics | null)[] | null = null;
  private lastReticleEvalPreview: UltPreview | null = null;
  private lastReticleEvalTacticsItem: LiveUltTactics | null = null;
  private lastReticleEvalCombo: ComboAndResonanceSummary | null = null;
  private lastReticleEvalReserveHold = false;
  private lastReticleEvalDisp: ReturnType<typeof formatUltReticleDisplay> | null = null;
  private lastReticleEvalMetaKey = '';
  private lastMirrorShareSlot = -1;
  private lastMirrorShareTick = -1;
  private lastMirrorShareResult: ReturnType<typeof describeSlotMirrorLink> = null;
  private mirrorLinkGraphics!: Phaser.GameObjects.Graphics;
  private rangeGraphics!: Phaser.GameObjects.Graphics;
  private zoneGraphics!: Phaser.GameObjects.Graphics;
  private gateGraphics!: Phaser.GameObjects.Graphics;
  private projectileTrailGraphics!: Phaser.GameObjects.Graphics;
  private enemyBarGraphics!: Phaser.GameObjects.Graphics;
  private reticleGraphics!: Phaser.GameObjects.Graphics;

  private bursts: BurstVfx[] = [];
  private sealStamps: SealStampVfx[] = [];
  private attackFlashes: AttackFlashVfx[] = [];
  private floatingLabels: FloatingLabel[] = [];
  private floatingMetricsCache = new Map<number, Phaser.Types.GameObjects.Text.TextMetrics>();
  private lastBasicDmgLabelTime = -1;
  private lastCritDmgLabelTime = -1;
  private lastLeakTextTime = -1;
  private lastDeathwardTextTime = -1;
  private reticleLabel!: Phaser.GameObjects.Text;
  private lastReticleText = '';
  private lastReticleColor = '';
  private lastReticleMetaKey = '';
  private lastReticleUploadTime = -1;
  private bannerText!: Phaser.GameObjects.Text;
  private lastBannerText = '';
  private bannerRemaining = 0;
  private textUploadsThisFrame = 0;
  private quality: GraphicsQuality = 'high';
  private screenShakeEnabled = true;

  constructor(callbacks: BattleSceneCallbacks) {
    super('battle');
    this.callbacks = callbacks;
  }

  setSlotHotkeyLabels(labels: readonly string[]): void {
    let changed = false;
    for (let i = 0; i < 8; i++) {
      const next = labels[i]?.trim() || String(i + 1);
      if (this.slotHotkeyLabels[i] !== next) {
        this.slotHotkeyLabels[i] = next;
        changed = true;
      }
      const txt = this.slotHotkeyTexts[i];
      if (txt && txt.scene && txt.text !== next) {
        txt.setText(next);
      }
    }
    if (changed) {
      this.lastReticleMetaKey = '';
    }
  }

  setRenderSettings(quality: GraphicsQuality, screenShake: boolean): void {
    this.quality = quality;
    this.screenShakeEnabled = screenShake;
    if (quality === 'low') {
      this.attackFlashes.length = 0;
      if (this.projectileTrailGraphics) {
        this.projectileTrailGraphics.clear();
      }
      // Keep only priority/danger bursts so low-end switches take effect immediately
      let w = 0;
      for (let i = 0; i < this.bursts.length; i++) {
        const b = this.bursts[i]!;
        if (b.isPriority || b.isDanger) this.bursts[w++] = b;
      }
      this.bursts.length = Math.min(w, 10);
    }
  }

  private arcSegs(baseSegs: number): number {
    if (this.quality === 'low') return Math.max(10, Math.round(baseSegs * 0.5));
    if (this.quality === 'medium') return Math.max(14, Math.round(baseSegs * 0.75));
    return baseSegs;
  }

  private triggerShake(durationMs: number, intensity: number): void {
    if (!this.isCreated || !this.screenShakeEnabled) return;
    this.cameras?.main?.shake(durationMs, intensity, false);
  }

  create(): void {
    generateProceduralTextures(this);
    this.buildMapStaticLayer(this.currentMapId);

    this.gateCrescendoGraphics = this.add.graphics().setDepth(11);
    this.gate42Label = this.add
      .text(0, 0, '42% 减伤界(-20%)', {
        fontFamily: '"Noto Serif SC", "Microsoft YaHei", sans-serif',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#344f70',
        backgroundColor: 'rgba(246, 241, 230, 0.92)',
        padding: { left: 4, right: 4, top: 1, bottom: 1 },
      })
      .setOrigin(0.5, 0.5)
      .setDepth(13)
      .setVisible(false);
    this.gate60Label = this.add
      .text(0, 0, '60% 绝斩界(+20%·1.5×盾)', {
        fontFamily: '"Noto Serif SC", "Microsoft YaHei", sans-serif',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#a12516',
        backgroundColor: 'rgba(255, 246, 236, 0.94)',
        padding: { left: 5, right: 5, top: 1, bottom: 1 },
      })
      .setOrigin(0.5, 0.5)
      .setDepth(13)
      .setVisible(false);
    this.lastGateOverlayMapId = null;
    this.lastGateOverlayActive = false;
    this.prevCrossfireWindowTimer = 0;
    this.prevCrossfireLastHeroId = null;
    this.prevCrossfireTick = 0;
    this.lastMirrorShareSlot = -1;
    this.lastMirrorShareTick = -1;
    this.lastMirrorShareResult = null;

    this.mirrorLinkGraphics = this.add.graphics().setDepth(15);
    this.rangeGraphics = this.add.graphics().setDepth(18);
    this.zoneGraphics = this.add.graphics().setDepth(22);
    this.gateGraphics = this.add.graphics().setDepth(24);
    this.projectileTrailGraphics = this.add.graphics().setDepth(35);
    this.enemyBarGraphics = this.add.graphics().setDepth(43);
    this.reticleGraphics = this.add.graphics().setDepth(46);

    // Pre-allocate reusable floating text pool (zero Text create/destroy churn during combat)
    this.floatingLabels = [];
    this.floatingMetricsCache.clear();
    this.lastBasicDmgLabelTime = -1;
    this.lastCritDmgLabelTime = -1;
    this.lastLeakTextTime = -1;
    this.lastDeathwardTextTime = -1;
    this.lastReticleText = '';
    this.lastReticleColor = '';
    this.lastReticleMetaKey = '';
    this.lastReticleUploadTime = -1;
    for (let i = 0; i < MAX_FLOATING_LABELS; i++) {
      const text = this.add
        .text(0, 0, '', {
          fontFamily: '"Noto Serif SC", "Microsoft YaHei", "Segoe UI Symbol", sans-serif',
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
        isPriority: false,
        lastLabel: '',
        lastColor: '#25211e',
        lastSize: 14,
      });
    }

    // Pre-warm TextMetrics cache for all combat font sizes so first crit/ult never triggers double gl.texImage2D
    const warmText = this.floatingLabels[0]?.text;
    if (warmText) {
      const warmSizes = [12, 14, 15, 16, 17, 18, 20];
      for (let i = 0; i < warmSizes.length; i++) {
        const sz = warmSizes[i]!;
        warmText.style.setStyle({ fontSize: `${sz}px` }, true, false);
        this.floatingMetricsCache.set(sz, warmText.style.getTextMetrics());
      }
      const defaultMetrics = this.floatingMetricsCache.get(14);
      warmText.style.setStyle(
        defaultMetrics ? { fontSize: '14px', metrics: defaultMetrics } : { fontSize: '14px' },
        false,
        false,
      );
    }

    this.reticleLabel = this.add
      .text(0, 0, '', {
        fontFamily: '"Noto Serif SC", "Microsoft YaHei", "Segoe UI Symbol", sans-serif',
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
        fontFamily: '"Noto Serif SC", "Songti SC", "Microsoft YaHei", "Segoe UI Symbol", serif',
        fontSize: '19px',
        fontStyle: 'bold',
        color: '#25211e',
        backgroundColor: 'rgba(247, 240, 224, 0.94)',
        padding: { left: 16, right: 16, top: 5, bottom: 5 },
      })
      .setOrigin(0.5, 0.5)
      .setDepth(60)
      .setAlpha(0);

    // Pre-warm CJK + tactical symbol canvas font fallback & backing textures once at scene init so the first ult never stalls DirectWrite/WebGL
    this.reticleLabel.setText('✦★⚡◇⚑符');
    this.lastReticleText = '✦★⚡◇⚑符';
    this.bannerText.setText('⚡符');
    this.lastBannerText = '⚡符';

    // Pre-allocate enemy, projectile & high-density status/burst pools at fixed depths so 200-400 enemy waves & AoE ults trigger 0 DisplayList cliffs
    this.prewarmImagePool(
      this.enemyFreePools[30],
      BATTLE_SCENE_POOL_PREWARM.groundEnemies,
      enemyTextureKey('ink_runner'),
      30,
    );
    this.prewarmImagePool(
      this.enemyFreePools[31],
      BATTLE_SCENE_POOL_PREWARM.flyingEnemies,
      enemyTextureKey('gale_moth'),
      31,
    );
    this.prewarmImagePool(
      this.enemyFreePools[32],
      BATTLE_SCENE_POOL_PREWARM.bossEnemies,
      enemyTextureKey('boss_w5_rocklord'),
      32,
    );
    this.prewarmImagePool(
      this.projectileFreePool,
      BATTLE_SCENE_POOL_PREWARM.projectiles,
      projectileTextureKey('gold'),
      36,
    );
    this.prewarmImagePool(this.heroStarAuraPool, 8, 'hero_star2_aura', 16);
    this.prewarmImagePool(this.bannerAuraPool, 4, 'vfx_banner_aura', 21);
    this.prewarmImagePool(this.bannerPulsePool, 4, 'vfx_ring', 21);
    this.prewarmImagePool(this.shieldRimPool, 96, 'vfx_shield_rim', 33);
    this.prewarmImagePool(this.chargeWakePool, 6, 'vfx_charge_wake', 34);
    this.prewarmImagePool(this.burstSpritePool, MAX_BURSTS, 'vfx_ring', 37);
    this.prewarmImagePool(this.freezeRimPool, 96, 'vfx_freeze_rim', 38);
    this.prewarmImagePool(this.burnRimPool, 96, 'vfx_burn_rim', 39);
    this.prewarmImagePool(this.dangerRingPool, 96, 'vfx_danger_ring', 40);
    this.prewarmImagePool(this.armorBreakRingPool, 96, 'vfx_armor_break_ring', 41);
    this.prewarmImagePool(this.vulnTriPool, 96, 'vfx_vuln_tri', 44);
    this.prewarmImagePool(this.stampPool, MAX_SEAL_STAMPS, 'vfx_seal_perfect', 52);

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
      this.sealStamps = [];
      this.attackFlashes = [];
      this.floatingLabels = [];
      this.floatingMetricsCache.clear();
      this.lastBasicDmgLabelTime = -1;
      this.lastCritDmgLabelTime = -1;
      this.lastLeakTextTime = -1;
      this.lastDeathwardTextTime = -1;
      this.lastReticleText = '';
      this.lastReticleColor = '';
      this.lastReticleMetaKey = '';
      this.lastReticleUploadTime = -1;
      this.lastBannerText = '';
      this.bannerRemaining = 0;
      this.textUploadsThisFrame = 0;
      this.heroSprites.clear();
      this.heroAttackKick.clear();
      this.enemyMap.clear();
      this.enemyFreePools = { 30: [], 31: [], 32: [] };
      this.enemyEntryFreePool = [];
      this.projectileMap.clear();
      this.projectileFreePool = [];
      this.heroStarAuraPool = [];
      this.heroRingTrackPool = [];
      this.heroDotPool = [];
      this.shieldRimPool = [];
      this.freezeRimPool = [];
      this.burnRimPool = [];
      this.dangerRingPool = [];
      this.armorBreakRingPool = [];
      this.vulnTriPool = [];
      this.burstSpritePool = [];
      this.stampPool = [];
      this.chargeWakePool = [];
      this.bannerAuraPool = [];
      this.bannerPulsePool = [];
      this.prevHeroStarAuraCount = 0;
      this.prevHeroRingCount = 0;
      this.prevHeroDotCount = 0;
      this.prevShieldRimCount = 0;
      this.prevFreezeRimCount = 0;
      this.prevBurnRimCount = 0;
      this.prevDangerCount = 0;
      this.prevArmorBreakCount = 0;
      this.prevVulnCount = 0;
      this.prevBurstCount = 0;
      this.prevStampCount = 0;
      this.prevChargeWakeCount = 0;
      this.prevBannerAuraCount = 0;
      this.prevBannerPulseCount = 0;
      this.barBgBuf = [];
      this.barNormBuf = [];
      this.barExecBuf = [];
      this.barBossBuf = [];
      this.barDangerBuf = [];
      this.barArmorBuf = [];
      this.barShieldBuf = [];
      this.setupMarkBuf = [];
      this.execMarkBuf = [];
      this.activeChargerBuf = [];
      this.cachedPrepCueKey = '';
      this.cachedPrepCueMask = 0;
      this.lastGateOverlayMapId = null;
      this.lastGateOverlayActive = false;
      this.prevCrossfireWindowTimer = 0;
      this.prevCrossfireLastHeroId = null;
      this.prevCrossfireTick = 0;
      this.lastMirrorShareSlot = -1;
      this.lastMirrorShareTick = -1;
      this.lastMirrorShareResult = null;
      this.lastWaveUrgencyTick = -1;
      this.lastWaveUrgencySig = -1;
      this.lastWaveUrgencyPreviews = null;
      this.cachedWaveBossReserve = null;
      this.cachedWaveComboSummary = null;
      this.lastSyncedWaveTick = -1;
      this.clearFrameUltCaches();
      this.slotImages = [];
      this.slotHotkeyTexts = [];
      this.mapStaticObjects = [];
    });

    this.isCreated = true;
    if (this.pendingSnapshot) {
      this.syncState(this.pendingSnapshot, [], 0, this.pendingPreviews);
      this.pendingSnapshot = null;
      this.pendingPreviews = [];
    }
  }

  private releaseActiveEntityPools(): void {
    for (const entry of this.enemyMap.values()) {
      const spr = entry.sprite;
      if (!spr.scene) continue;
      spr.setVisible(false);
      if (spr.alpha !== 1) spr.setAlpha(1);
      if (spr.scaleX !== 1 || spr.scaleY !== 1) spr.setScale(1);
      if (spr.tintTopLeft !== 0xffffff) spr.clearTint();
      const bucket: 30 | 31 | 32 = spr.depth === 32 ? 32 : spr.depth === 31 ? 31 : 30;
      this.enemyFreePools[bucket].push(spr);
    }
    this.enemyMap.clear();
    for (const entry of this.projectileMap.values()) {
      const spr = entry.sprite;
      if (!spr.scene) continue;
      spr.setVisible(false);
      if (spr.alpha !== 1) spr.setAlpha(1);
      if (spr.scaleX !== 1 || spr.scaleY !== 1) spr.setScale(1);
      if (spr.tintTopLeft !== 0xffffff) spr.clearTint();
      this.projectileFreePool.push(spr);
    }
    this.projectileMap.clear();
  }

  private clearFrameUltCaches(): void {
    this.lastSlotUrgencyTick = -1;
    this.lastSlotUrgencyPreviews = null;
    this.lastSlotUrgencyTactics = null;
    this.lastSlotUrgencyBossReserve = null;
    this.lastSlotUrgencyCombo = null;
    for (let i = 0; i < this.cachedSlotUrgencies.length; i++) {
      this.cachedSlotUrgencies[i] = null;
      this.cachedSlotCrossfires[i] = undefined;
      this.cachedSlotPreviewRefs[i] = null;
      this.cachedSlotTacticsRefs[i] = null;
    }
    this.lastReticleEvalTick = -1;
    this.lastReticleEvalSlot = -1;
    this.lastReticleEvalHotkey = '';
    this.lastReticleEvalPreviews = null;
    this.lastReticleEvalTactics = null;
    this.lastReticleEvalPreview = null;
    this.lastReticleEvalTacticsItem = null;
    this.lastReticleEvalCombo = null;
    this.lastReticleEvalReserveHold = false;
    this.lastReticleEvalDisp = null;
    this.lastReticleEvalMetaKey = '';
  }

  resetEffects(): void {
    this.releaseActiveEntityPools();
    this.bursts = [];
    this.sealStamps = [];
    this.attackFlashes = [];
    this.heroAttackKick.clear();
    this.lastBasicDmgLabelTime = -1;
    this.lastCritDmgLabelTime = -1;
    this.lastLeakTextTime = -1;
    this.lastDeathwardTextTime = -1;
    this.lastReticleMetaKey = '';
    this.lastReticleUploadTime = -1;
    for (let i = 0; i < this.floatingLabels.length; i++) {
      const item = this.floatingLabels[i]!;
      item.active = false;
      item.isPriority = false;
      if (item.text.scene) item.text.setVisible(false);
    }
    this.hideUnused(this.burstSpritePool, 0, this.prevBurstCount);
    this.prevBurstCount = 0;
    this.hideUnused(this.stampPool, 0, this.prevStampCount);
    this.prevStampCount = 0;
    this.hideUnused(this.heroStarAuraPool, 0, this.prevHeroStarAuraCount);
    this.prevHeroStarAuraCount = 0;
    this.hideUnused(this.heroRingTrackPool, 0, this.prevHeroRingCount);
    this.prevHeroRingCount = 0;
    this.hideUnused(this.heroDotPool, 0, this.prevHeroDotCount);
    this.prevHeroDotCount = 0;
    this.hideUnused(this.shieldRimPool, 0, this.prevShieldRimCount);
    this.prevShieldRimCount = 0;
    this.hideUnused(this.freezeRimPool, 0, this.prevFreezeRimCount);
    this.prevFreezeRimCount = 0;
    this.hideUnused(this.burnRimPool, 0, this.prevBurnRimCount);
    this.prevBurnRimCount = 0;
    this.hideUnused(this.dangerRingPool, 0, this.prevDangerCount);
    this.prevDangerCount = 0;
    this.hideUnused(this.armorBreakRingPool, 0, this.prevArmorBreakCount);
    this.prevArmorBreakCount = 0;
    this.hideUnused(this.vulnTriPool, 0, this.prevVulnCount);
    this.prevVulnCount = 0;
    this.hideUnused(this.chargeWakePool, 0, this.prevChargeWakeCount);
    this.prevChargeWakeCount = 0;
    this.hideUnused(this.bannerAuraPool, 0, this.prevBannerAuraCount);
    this.prevBannerAuraCount = 0;
    this.hideUnused(this.bannerPulsePool, 0, this.prevBannerPulseCount);
    this.prevBannerPulseCount = 0;
    this.activeChargerBuf.length = 0;
    this.cachedPrepCueKey = '';
    this.cachedPrepCueMask = 0;
    this.prevCrossfireWindowTimer = 0;
    this.prevCrossfireLastHeroId = null;
    this.prevCrossfireTick = 0;
    this.lastMirrorShareSlot = -1;
    this.lastMirrorShareTick = -1;
    this.lastMirrorShareResult = null;
    this.lastWaveUrgencyTick = -1;
    this.lastWaveUrgencySig = -1;
    this.lastWaveUrgencyPreviews = null;
    this.cachedWaveBossReserve = null;
    this.cachedWaveComboSummary = null;
    this.lastSyncedWaveTick = -1;
    this.clearFrameUltCaches();
    if (this.mirrorLinkGraphics && this.mirrorLinkGraphics.scene) {
      this.mirrorLinkGraphics.clear();
    }
    if (this.rangeGraphics && this.rangeGraphics.scene) {
      this.rangeGraphics.clear();
    }
    if (this.zoneGraphics && this.zoneGraphics.scene) {
      this.zoneGraphics.clear();
    }
    if (this.gateGraphics && this.gateGraphics.scene) {
      this.gateGraphics.clear();
    }
    if (this.projectileTrailGraphics && this.projectileTrailGraphics.scene) {
      this.projectileTrailGraphics.clear();
    }
    if (this.enemyBarGraphics && this.enemyBarGraphics.scene) {
      this.enemyBarGraphics.clear();
    }
    if (this.reticleGraphics && this.reticleGraphics.scene) {
      this.reticleGraphics.clear();
    }
    if (this.reticleLabel && this.reticleLabel.scene) {
      this.reticleLabel.setVisible(false);
    }
    this.bannerRemaining = 0;
    if (this.bannerText && this.bannerText.scene) {
      // Keep alpha(0) without setText('') or setVisible(false) (avoids empty texImage2D and keeps showBanner visible)
      this.bannerText.setAlpha(0);
    }
  }

  setSelection(
    selectedSlot: number | null,
    hoveredSlot: number | null,
    selectedHeroId: HeroId | null = null,
  ): void {
    this.selectedSlot = selectedSlot;
    this.hoveredSlot = hoveredSlot;
    this.selectedHeroId = selectedHeroId;
  }

  syncState(
    snapshot: SimSnapshot,
    events: readonly SimEvent[],
    dtSec: number,
    ultPreviews: readonly (UltPreview | null)[] = [],
    ultTactics?: readonly (LiveUltTactics | null)[],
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
    this.syncGateCrescendoOverlay(snapshot);

    this.textUploadsThisFrame = 0;
    this.consumeEvents(events, snapshot);
    this.syncHeroes(snapshot, dtSec);
    // On 120Hz+ display-refresh frames where sim steps === 0 (identical wave tick & zero events),
    // skip redundant 400-enemy sprite/health-bar rebuilds and idle projectile redraws while keeping VFX smooth.
    const isSameWaveTick =
      snapshot.phase === 'wave' &&
      events.length === 0 &&
      snapshot.tick === this.lastSyncedWaveTick &&
      this.quality === this.lastSyncedWaveQuality &&
      snapshot.mapId === this.lastSyncedWaveMap;
    if (!isSameWaveTick) {
      this.syncEnemies(snapshot);
      this.syncProjectiles(snapshot, dtSec);
    } else if (this.attackFlashes.length > 0) {
      this.syncProjectiles(snapshot, dtSec);
    }
    let waveBossReserve: BossInterruptReserveSummary | null = null;
    let waveComboSummary: ComboAndResonanceSummary | null = null;
    if (snapshot.phase === 'wave' && snapshot.enemies.length > 0) {
      let hasReadyPreview = false;
      for (let i = 0; i < ultPreviews.length; i++) {
        if (ultPreviews[i]) {
          hasReadyPreview = true;
          break;
        }
      }
      if (hasReadyPreview) {
        const hasBoss = snapshot.activeBoss !== null;
        const urgencySig =
          (hasBoss ? 1 : 0) |
          (snapshot.anyBossTelegraph ? 2 : 0) |
          (snapshot.ultResonanceTimer > 0 ? 4 : 0) |
          (snapshot.ultResonanceComboUsed ? 8 : 0);
        // Throttle dense-wave scans to ultPreviews refresh cadence, instant state flips, or 6-tick resonance/boss cadence
        const needsRefresh =
          ultPreviews !== this.lastWaveUrgencyPreviews ||
          urgencySig !== this.lastWaveUrgencySig ||
          ((hasBoss || snapshot.ultResonanceTimer > 0) &&
            Math.abs(snapshot.tick - this.lastWaveUrgencyTick) >= 6);
        if (needsRefresh) {
          this.lastWaveUrgencyTick = snapshot.tick;
          this.lastWaveUrgencySig = urgencySig;
          this.lastWaveUrgencyPreviews = ultPreviews;
          this.cachedWaveBossReserve = hasBoss ? evaluateBossInterruptReserve(snapshot) : null;
          this.cachedWaveComboSummary = summarizeComboAndResonanceWindow(snapshot, ultPreviews);
        }
        waveBossReserve = this.cachedWaveBossReserve;
        waveComboSummary = this.cachedWaveComboSummary;
      } else if (this.lastWaveUrgencyTick !== -1) {
        this.lastWaveUrgencyTick = -1;
        this.lastWaveUrgencySig = -1;
        this.lastWaveUrgencyPreviews = null;
        this.cachedWaveBossReserve = null;
        this.cachedWaveComboSummary = null;
        this.clearFrameUltCaches();
      }
    } else if (this.lastWaveUrgencyTick !== -1) {
      this.lastWaveUrgencyTick = -1;
      this.lastWaveUrgencySig = -1;
      this.lastWaveUrgencyPreviews = null;
      this.cachedWaveBossReserve = null;
      this.cachedWaveComboSummary = null;
      this.clearFrameUltCaches();
    }
    this.drawRangeAndSlotOverlays(snapshot, ultPreviews, ultTactics, waveBossReserve, waveComboSummary);
    this.drawZonesAndBursts(snapshot, dtSec);
    if (!isSameWaveTick) {
      this.drawGateAndEnemyOverlays(snapshot);
      this.lastSyncedWaveTick = snapshot.phase === 'wave' ? snapshot.tick : -1;
      this.lastSyncedWaveQuality = this.quality;
      this.lastSyncedWaveMap = snapshot.mapId;
    }
    this.drawUltPreviewReticles(snapshot, ultPreviews, ultTactics, waveBossReserve, waveComboSummary);
    this.updateFloatingLabels(dtSec);

    if (this.bannerRemaining > 0) {
      if (snapshot.phase === 'prep' && this.lastBannerText.includes('选符整备')) {
        this.bannerRemaining = 0;
        this.bannerText.setAlpha(0);
      } else {
        const hasBoss =
          snapshot.phase === 'wave' &&
          (snapshot.activeBoss !== undefined
            ? snapshot.activeBoss !== null
            : snapshot.enemies.some((e) => e.isBoss));
        const hasTopModeStrip =
          snapshot.puzzleId !== undefined ||
          snapshot.weeklyMutators.length > 0 ||
          snapshot.endlessMode;
        const { x: targetX, y: targetY } = resolveCanvasBannerPosition(hasBoss, hasTopModeStrip);
        if (this.bannerText.x !== targetX || this.bannerText.y !== targetY) {
          this.bannerText.setPosition(targetX, targetY);
        }
        this.bannerRemaining = Math.max(0, this.bannerRemaining - dtSec);
        const alpha = this.bannerRemaining < 0.35 ? this.bannerRemaining / 0.35 : 1;
        this.bannerText.setAlpha(alpha);
      }
    }
  }

  private rebuildMapStaticLayer(mapId: MapId): void {
    this.releaseActiveEntityPools();
    this.lastSyncedWaveTick = -1;
    this.clearFrameUltCaches();
    for (let i = 0; i < this.mapStaticObjects.length; i++) {
      this.mapStaticObjects[i]!.destroy();
    }
    this.mapStaticObjects = [];
    this.slotImages = [];
    this.slotHotkeyTexts = [];
    for (const sprite of this.heroSprites.values()) {
      sprite.destroy();
    }
    this.heroSprites.clear();
    this.heroAttackKick.clear();
    this.currentMapId = mapId;
    this.lastGateOverlayMapId = null;
    this.lastGateOverlayActive = false;
    this.buildMapStaticLayer(mapId);
  }

  private syncGateCrescendoOverlay(snapshot: SimSnapshot): void {
    const hasGate = snapshot.weeklyMutators.includes('mut_gate_crescendo');
    if (snapshot.mapId === this.lastGateOverlayMapId && hasGate === this.lastGateOverlayActive) {
      return;
    }
    this.lastGateOverlayMapId = snapshot.mapId;
    this.lastGateOverlayActive = hasGate;

    const g = this.gateCrescendoGraphics;
    g.clear();
    if (!hasGate) {
      this.gate42Label.setVisible(false);
      this.gate60Label.setVisible(false);
      return;
    }

    const mapDef = getMapDef(snapshot.mapId);
    const totalLen = mapDef.totalLength;
    const len42 = totalLen * 0.42;
    const len60 = totalLen * 0.6;
    const pt = { x: 0, y: 0, angle: 0 };
    const ptNext = { x: 0, y: 0, angle: 0 };

    // Outer entry zone [0, 42%): subtle cool-slate dashed edge rails indicating -20% direct hit band
    g.lineStyle(2.0, 0x4c6584, 0.36);
    for (let d = 16; d < len42 - 10; d += 26) {
      const dEnd = Math.min(len42 - 4, d + 14);
      sampleMapPathInto(snapshot.mapId, d, pt);
      sampleMapPathInto(snapshot.mapId, dEnd, ptNext);
      const nx1 = -Math.sin(pt.angle);
      const ny1 = Math.cos(pt.angle);
      const nx2 = -Math.sin(ptNext.angle);
      const ny2 = Math.cos(ptNext.angle);
      g.beginPath();
      g.moveTo(pt.x + nx1 * 24, pt.y + ny1 * 24);
      g.lineTo(ptNext.x + nx2 * 24, ptNext.y + ny2 * 24);
      g.moveTo(pt.x - nx1 * 24, pt.y - ny1 * 24);
      g.lineTo(ptNext.x - nx2 * 24, ptNext.y - ny2 * 24);
      g.strokePath();
    }

    // Inner ambush zone [60%, 100%]: warm vermilion + gold double rails indicating +20% direct / 1.50x shield shatter
    for (let d = len60 + 4; d < totalLen - 22; d += 22) {
      const dEnd = Math.min(totalLen - 18, d + 16);
      sampleMapPathInto(snapshot.mapId, d, pt);
      sampleMapPathInto(snapshot.mapId, dEnd, ptNext);
      const nx1 = -Math.sin(pt.angle);
      const ny1 = Math.cos(pt.angle);
      const nx2 = -Math.sin(ptNext.angle);
      const ny2 = Math.cos(ptNext.angle);
      g.lineStyle(2.4, 0xc5422c, 0.44);
      g.beginPath();
      g.moveTo(pt.x + nx1 * 24, pt.y + ny1 * 24);
      g.lineTo(ptNext.x + nx2 * 24, ptNext.y + ny2 * 24);
      g.moveTo(pt.x - nx1 * 24, pt.y - ny1 * 24);
      g.lineTo(ptNext.x - nx2 * 24, ptNext.y - ny2 * 24);
      g.strokePath();
      g.lineStyle(1.3, 0xf0c762, 0.42);
      g.beginPath();
      g.moveTo(pt.x + nx1 * 20.5, pt.y + ny1 * 20.5);
      g.lineTo(ptNext.x + nx2 * 20.5, ptNext.y + ny2 * 20.5);
      g.moveTo(pt.x - nx1 * 20.5, pt.y - ny1 * 20.5);
      g.lineTo(ptNext.x - nx2 * 20.5, ptNext.y - ny2 * 20.5);
      g.strokePath();
    }

    const placeMarker = (
      dist: number,
      label: Phaser.GameObjects.Text,
      strokeColor: number,
      doubleLine: boolean,
    ): void => {
      sampleMapPathInto(snapshot.mapId, dist, pt);
      const cos = Math.cos(pt.angle);
      const sin = Math.sin(pt.angle);
      const nx = -sin;
      const ny = cos;
      const halfSpan = doubleLine ? 30 : 28;
      g.lineStyle(doubleLine ? 2.6 : 2.2, strokeColor, 0.86);
      g.beginPath();
      g.moveTo(pt.x - nx * halfSpan, pt.y - ny * halfSpan);
      g.lineTo(pt.x + nx * halfSpan, pt.y + ny * halfSpan);
      g.strokePath();
      if (doubleLine) {
        g.lineStyle(1.6, 0xf0c762, 0.82);
        g.beginPath();
        g.moveTo(pt.x + cos * 3.5 - nx * (halfSpan - 2), pt.y + sin * 3.5 - ny * (halfSpan - 2));
        g.lineTo(pt.x + cos * 3.5 + nx * (halfSpan - 2), pt.y + sin * 3.5 + ny * (halfSpan - 2));
        g.strokePath();
      }
      let lx = pt.x + nx * 28;
      let ly = pt.y + ny * 28;
      if (pt.y < 170) {
        lx = pt.x;
        ly = pt.y + 34;
      } else if (pt.y > 495) {
        lx = pt.x;
        ly = pt.y - 34;
      }
      const halfW = Math.ceil((label.width || 100) * 0.5) + 6;
      label.setPosition(
        Math.max(halfW + 12, Math.min(1060 - halfW, lx)),
        Math.max(134, Math.min(556, ly)),
      );
      label.setVisible(true);
    };

    placeMarker(len42, this.gate42Label, 0x3b5575, false);
    placeMarker(len60, this.gate60Label, 0xc5422c, true);
  }

  private buildMapStaticLayer(mapId: MapId): void {
    const bgKey = ensureStaticMapTexture(this, mapId);
    const bgImage = this.add.image(0, 0, bgKey).setOrigin(0, 0).setDepth(0);
    this.mapStaticObjects.push(bgImage);
    this.createRuneSlots(mapId);
  }

  private createRuneSlots(mapId: MapId): void {
    const slots = getMapDef(mapId).slots;
    this.slotImages = [];
    this.slotHotkeyTexts = [];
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

      const hkLabel = this.slotHotkeyLabels[i] ?? `${slot.hotkey}`;
      const hk = this.add
        .text(slot.x - 35, slot.y - 33, hkLabel, {
          fontFamily: '"Noto Serif SC", monospace',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#f7f1e3',
          backgroundColor: '#3a332c',
          padding: { left: 5, right: 5, top: 1, bottom: 1 },
        })
        .setOrigin(0.5, 0.5)
        .setDepth(26);
      this.slotHotkeyTexts.push(hk);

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

  private pushSealStamp(kind: SealStampKind, x: number, y: number, tick: number): void {
    if (kind !== 'interrupt') {
      // If a Boss-interrupt seal was already emitted on this exact tick, keep 破招 as the sole focal chop
      for (let i = 0; i < this.sealStamps.length; i++) {
        const s = this.sealStamps[i]!;
        if (s.tick === tick && s.kind === 'interrupt') {
          return;
        }
      }
    } else {
      // Let Boss-interrupt chop supersede any non-interrupt seal emitted on the exact same tick
      for (let i = this.sealStamps.length - 1; i >= 0; i--) {
        const s = this.sealStamps[i]!;
        if (s.tick === tick && s.kind !== 'interrupt') {
          this.sealStamps.splice(i, 1);
        }
      }
    }
    const pos = computeSealStampPosition(kind, x, y);
    const rotation = (((tick * 17) % 15) - 7) * 0.011;
    const duration = kind === 'interrupt' ? 0.64 : 0.56;
    if (this.sealStamps.length >= MAX_SEAL_STAMPS) {
      const evictIdx = this.sealStamps.findIndex((s) => s.kind !== 'interrupt');
      if (evictIdx >= 0) {
        this.sealStamps.splice(evictIdx, 1);
      } else {
        this.sealStamps.shift();
      }
    }
    this.sealStamps.push({
      kind,
      x: pos.x,
      y: pos.y,
      age: 0,
      duration,
      rotation,
      tick,
    });
  }

  private pushBurst(burst: BurstVfx): void {
    if (this.quality === 'low' && !burst.isPriority && !burst.isDanger) return;
    const cap = this.quality === 'low' ? 10 : this.quality === 'medium' ? 20 : MAX_BURSTS;
    if (this.bursts.length >= cap) {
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

  private consumeEvents(events: readonly SimEvent[], snapshot: SimSnapshot): void {
    const enemyCount = snapshot.enemies.length;
    const hasCrossfireMut = snapshot.weeklyMutators.includes('mut_crossfire_tempo');
    let cfWindow = hasCrossfireMut ? this.prevCrossfireWindowTimer : 0;
    let cfLastHero = hasCrossfireMut ? this.prevCrossfireLastHeroId : null;
    let cfTick = snapshot.tick >= this.prevCrossfireTick ? this.prevCrossfireTick : snapshot.tick;
    let damageLabelsThisCall = 0;
    let ultDamageLabelsThisCall = 0;
    let critLabelsThisCall = 0;
    let basicLabelsThisCall = 0;
    let killBurstsThisCall = 0;
    let hadUltImpactCallout = false;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      if (ev.type === 'ult_impact' && ev.hitCount > 0) {
        hadUltImpactCallout = true;
        break;
      }
    }
    const isLow = this.quality === 'low';
    const isMed = this.quality === 'medium';
    const highDensity = enemyCount > 120 || (isMed && enemyCount > 24);
    const ultraDensity = enemyCount > 200 || isLow;
    const maxDamageLabels = isLow ? 0 : highDensity ? 2 : 3;
    const maxUltDamageLabels = isLow || hadUltImpactCallout ? 0 : highDensity ? 1 : 2;
    const maxAttackFlashes = isLow ? 0 : isMed ? 10 : MAX_ATTACK_FLASHES;
    const maxNonBossKillBursts = isLow ? 0 : enemyCount > 60 ? 6 : isMed ? 12 : MAX_BURSTS;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      switch (ev.type) {
        case 'attack': {
          const color = RUNE_PALETTE[ev.color].hex;
          if (this.attackFlashes.length < maxAttackFlashes) {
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
          if (!isLow) {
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
          }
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
          const isConflict = Boolean(ev.ultConflict);
          this.pushBurst({
            x: ev.x,
            y: ev.y,
            maxRadius: ev.radius,
            color: isConflict ? 0x766c5f : isPerfect ? GOLD_PERFECT : RUNE_PALETTE[ev.color].hex,
            age: 0,
            duration: isPerfect && !isConflict ? 0.58 : 0.46,
            isDanger: false,
            isPriority: true,
            filled: true,
          });
          if (isPerfect && !isConflict) {
            // Crisp secondary ivory-gold shockring for unmistakable 破阵绝机 impact punch
            this.pushBurst({
              x: ev.x,
              y: ev.y,
              maxRadius: ev.radius * 1.18,
              color: 0xfff0c2,
              age: 0,
              duration: 0.4,
              isDanger: false,
              isPriority: true,
              filled: false,
            });
          }
          const sealKind = selectUltSealStamp(ev.timingGrade, ev.hitCount, isConflict);
          if (sealKind) {
            this.pushSealStamp(sealKind, ev.x, ev.y, ev.tick);
          }
          const isPerfectClean = isPerfect && !isConflict;
          if (hasCrossfireMut) {
            if (ev.tick > cfTick && cfWindow > 0) {
              cfWindow = Math.max(0, cfWindow - (ev.tick - cfTick) * (1 / 60));
              if (cfWindow <= 1e-9) {
                cfWindow = 0;
                cfLastHero = null;
              }
            }
            cfTick = ev.tick;
          }
          const triggeredCrossfireRelay =
            hasCrossfireMut &&
            isPerfectClean &&
            cfWindow > 0 &&
            cfLastHero !== null &&
            cfLastHero !== ev.heroId;
          const brokeCrossfireWindow = hasCrossfireMut && !isPerfectClean && cfWindow > 0;
          if (hasCrossfireMut) {
            if (isPerfectClean) {
              cfWindow = 4.5;
              cfLastHero = ev.heroId;
            } else {
              cfWindow = 0;
              cfLastHero = null;
            }
          }
          if (ev.hitCount > 0) {
            const refundText = ev.energyRefund >= 1 ? ` +${Math.round(ev.energyRefund)}能` : '';
            const callout = isConflict
              ? brokeCrossfireWindow
                ? `灵脉冲突·断窗 ×${ev.hitCount}`
                : `灵脉冲突 ×${ev.hitCount}`
              : triggeredCrossfireRelay
                ? `⇄连阵绝机 ×${ev.hitCount}${refundText} · 速+12%`
                : brokeCrossfireWindow
                  ? `⚠断交锋窗(-15%) ×${ev.hitCount}`
                  : isPerfect
                    ? `破阵绝机 ×${ev.hitCount}${refundText}`
                    : isEarly
                      ? `过早散阵 ×${ev.hitCount}（降伤）`
                      : `命中 ${ev.hitCount}`;
            const textColor = isConflict
              ? '#6a6156'
              : triggeredCrossfireRelay
                ? '#0e6b6d'
                : brokeCrossfireWindow
                  ? '#9e2d1b'
                  : isPerfect
                    ? '#b8760b'
                    : isEarly
                      ? '#6e6559'
                      : RUNE_PALETTE[ev.color].css;
            this.spawnFloatingText(ev.x, ev.y - 30, callout, textColor, isPerfect && !isConflict ? 17 : 14, true);
            if (isPerfect && !isConflict) {
              this.triggerShake(90, 0.0026);
            }
          }
          break;
        }
        case 'damage': {
          const color = RUNE_PALETTE[ev.color].hex;
          if (!isLow && ev.source === 'basic') {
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
          if (damageLabelsThisCall < maxDamageLabels) {
            let allowLabel = false;
            if (ev.source === 'ult') {
              if (ultDamageLabelsThisCall < maxUltDamageLabels) {
                ultDamageLabelsThisCall += 1;
                allowLabel = true;
              }
            } else if (ev.isCrit) {
              if (
                !highDensity ||
                (critLabelsThisCall < 1 && this.pulseTime - this.lastCritDmgLabelTime >= 0.09)
              ) {
                critLabelsThisCall += 1;
                this.lastCritDmgLabelTime = this.pulseTime;
                allowLabel = true;
              }
            } else if (!ultraDensity && ev.amount >= 42) {
              if (
                !highDensity ||
                (basicLabelsThisCall < 1 && this.pulseTime - this.lastBasicDmgLabelTime >= 0.18)
              ) {
                basicLabelsThisCall += 1;
                this.lastBasicDmgLabelTime = this.pulseTime;
                allowLabel = true;
              }
            }
            if (allowLabel) {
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
          }
          break;
        }
        case 'enemy_killed': {
          const kDef = ENEMY_DEFS[ev.enemyType];
          if (!kDef.isBoss) {
            if (killBurstsThisCall >= maxNonBossKillBursts) break;
            killBurstsThisCall += 1;
          }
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
          const isMajorLeak = ev.damage >= 5 || ev.remainingHp === 0;
          const canShowLeakFx =
            isMajorLeak ||
            this.lastLeakTextTime < 0 ||
            this.pulseTime - this.lastLeakTextTime >= 0.12;
          if (!canShowLeakFx) break;
          this.lastLeakTextTime = this.pulseTime;
          const gatePos = getMapExitGateCenter(this.currentMapId);
          this.pushBurst({
            x: gatePos.x,
            y: gatePos.y,
            maxRadius: blocked ? 44 : 56,
            color: blocked ? 0xc88a1c : DANGER_RED,
            age: 0,
            duration: blocked ? 0.42 : 0.55,
            isDanger: !blocked,
            isPriority: true,
            filled: true,
          });
          this.spawnFloatingText(
            gatePos.x,
            gatePos.y - 28,
            blocked ? '盾挡' : `-${ev.damage}`,
            blocked ? '#c88a1c' : '#d92626',
            blocked ? 15 : 18,
            true,
          );
          if (!blocked) {
            this.triggerShake(130, 0.0042);
          }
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
            const gatePos = getMapExitGateCenter(this.currentMapId);
            const isHpShock = Boolean(ev.gateHpShock);
            const shockCallout =
              ev.gateShieldShock && ev.gateHpShock
                ? `破盾-${ev.gateShieldShock} · 伤${ev.gateHpShock}命`
                : isHpShock
                  ? `震伤阵眼 -${ev.gateHpShock}命`
                  : `震盾 -${ev.gateShieldShock}`;
            this.pushBurst({
              x: gatePos.x,
              y: gatePos.y,
              maxRadius: isHpShock ? 64 : 50,
              color: isHpShock ? DANGER_RED : GOLD_PERFECT,
              age: 0,
              duration: 0.58,
              isDanger: isHpShock,
              isPriority: true,
              filled: true,
            });
            this.spawnFloatingText(
              gatePos.x - 28,
              gatePos.y - 34,
              shockCallout,
              isHpShock ? '#d92626' : '#c88a1c',
              isHpShock ? 17 : 15,
              true,
            );
          }
          break;
        }
        case 'boss_interrupted': {
          this.showBanner(`⚡ 破招打断 · ${ev.skillName}!`);
          this.spawnFloatingText(ev.x, ev.y - 62, '⚡ 破招打断!', '#b81d18', 20, true);
          this.pushSealStamp('interrupt', ev.x, ev.y, ev.tick);
          this.triggerShake(125, 0.004);
          this.pushBurst({
            x: ev.x,
            y: ev.y,
            maxRadius: 92,
            color: DANGER_RED,
            age: 0,
            duration: 0.45,
            isDanger: true,
            isPriority: true,
            filled: false,
          });
          this.pushBurst({
            x: ev.x,
            y: ev.y,
            maxRadius: 72,
            color: GOLD_PERFECT,
            age: 0,
            duration: 0.58,
            isDanger: false,
            isPriority: true,
            filled: true,
          });
          this.pushBurst({
            x: ev.x,
            y: ev.y,
            maxRadius: 112,
            color: 0xfff3cc,
            age: 0,
            duration: 0.36,
            isDanger: false,
            isPriority: true,
            filled: false,
          });
          break;
        }
        case 'deathward_pulse': {
          this.pushBurst({
            x: ev.x,
            y: ev.y,
            maxRadius: ev.radius,
            color: 0x1f8a8c,
            age: 0,
            duration: 0.42,
            isDanger: false,
            isPriority: false,
            filled: false,
          });
          if (
            this.lastDeathwardTextTime < 0 ||
            this.pulseTime - this.lastDeathwardTextTime >= 0.22
          ) {
            this.lastDeathwardTextTime = this.pulseTime;
            this.spawnFloatingText(ev.x, ev.y - 26, `亡语传盾 ×${ev.shieldedCount}`, '#126466', 14, true);
          }
          break;
        }
        case 'game_over': {
          this.showBanner(ev.victory ? '青崖无恙 · 守关成功' : '封山阵破 · 墨潮覆径');
          break;
        }
      }
    }
    this.prevCrossfireWindowTimer = hasCrossfireMut ? (snapshot.mutCrossfireWindowTimer ?? 0) : 0;
    this.prevCrossfireLastHeroId = hasCrossfireMut ? (snapshot.mutCrossfireLastHeroId ?? null) : null;
    this.prevCrossfireTick = snapshot.tick;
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
    this.enemyFrameStamp += 1;
    const stamp = this.enemyFrameStamp;
    const isLow = this.quality === 'low';
    const denseLow = isLow && snapshot.enemies.length > 80;
    const ultraLow = isLow && snapshot.enemies.length > 150;
    for (let i = 0; i < snapshot.enemies.length; i++) {
      const enemy = snapshot.enemies[i]!;
      const drawY = enemy.isFlying ? enemy.y - 6 : enemy.y;
      const targetDepth: 30 | 31 | 32 = enemy.isBoss ? 32 : enemy.isFlying ? 31 : 30;
      let entry = this.enemyMap.get(enemy.id);
      if (!entry) {
        const texKey = enemyTextureKey(enemy.type);
        const sprite =
          this.enemyFreePools[targetDepth].pop() ??
          this.add.image(enemy.x, drawY, texKey).setDepth(targetDepth);
        if (sprite.texture.key !== texKey) {
          sprite.setTexture(texKey);
        }
        sprite.setVisible(true);
        sprite.x = enemy.x;
        sprite.y = drawY;
        const recycled = this.enemyEntryFreePool.pop();
        if (recycled) {
          recycled.sprite = sprite;
          recycled.lastSeen = stamp;
          recycled.lastAngle = Number.NaN;
          recycled.kindKey = enemy.type;
          entry = recycled;
        } else {
          entry = { sprite, lastSeen: stamp, lastAngle: Number.NaN, kindKey: enemy.type };
        }
        this.enemyMap.set(enemy.id, entry);
      } else {
        if (entry.kindKey !== enemy.type) {
          const texKey = enemyTextureKey(enemy.type);
          if (entry.sprite.texture.key !== texKey) {
            entry.sprite.setTexture(texKey);
          }
          entry.kindKey = enemy.type;
          entry.lastAngle = Number.NaN;
        }
        entry.lastSeen = stamp;
        entry.sprite.x = enemy.x;
        entry.sprite.y = drawY;
      }
      const sprite = entry.sprite;
      if (sprite.depth !== targetDepth) {
        sprite.setDepth(targetDepth);
      }
      if (
        Number.isNaN(entry.lastAngle) ||
        (denseLow ? Math.abs(entry.lastAngle - enemy.angle) > 0.04 : entry.lastAngle !== enemy.angle)
      ) {
        entry.lastAngle = enemy.angle;
        sprite.setRotation(enemy.angle);
      }
      const targetAlpha = enemy.isStealth ? 0.36 : 1.0;
      if (sprite.alpha !== targetAlpha) {
        sprite.setAlpha(targetAlpha);
      }
      const isChargingHorn = enemy.type === 'horn_charger' && enemy.hasteTimer > 0;
      const telegraphScale =
        enemy.bossTelegraphTimer > 0
          ? 1 + 0.06 * Math.sin(this.pulseTime * 18)
          : isChargingHorn
            ? 1.06 + 0.04 * Math.sin(this.pulseTime * 18)
            : 1.0;
      if (sprite.scaleX !== telegraphScale) {
        sprite.setScale(telegraphScale);
      }
      const isMajor = enemy.isBoss || enemy.isElite;
      const targetTint =
        ultraLow && !isMajor
          ? enemy.freezeTimer > 0
            ? 0x7be8e3
            : isChargingHorn
              ? 0xffa447
              : 0xffffff
          : enemy.freezeTimer > 0
            ? 0x7be8e3
            : isChargingHorn
              ? 0xffa447
              : enemy.burnTimer > 0
                ? 0xff9f85
                : enemy.hasteTimer > 0
                  ? 0xffd27d
                  : enemy.slowRatio > 0
                    ? 0xa7dfdd
                    : 0xffffff;
      if (sprite.tintTopLeft !== targetTint) {
        if (targetTint === 0xffffff) {
          sprite.clearTint();
        } else {
          sprite.setTint(targetTint);
        }
      }
    }

    if (this.enemyMap.size > snapshot.enemies.length) {
      for (const [id, entry] of this.enemyMap) {
        if (entry.lastSeen !== stamp) {
          const spr = entry.sprite;
          spr.setVisible(false);
          if (spr.alpha !== 1) spr.setAlpha(1);
          if (spr.scaleX !== 1) spr.setScale(1);
          const bucket: 30 | 31 | 32 = spr.depth === 32 ? 32 : spr.depth === 31 ? 31 : 30;
          this.enemyFreePools[bucket].push(spr);
          this.enemyMap.delete(id);
          if (this.enemyEntryFreePool.length < 512) {
            this.enemyEntryFreePool.push(entry);
          }
        }
      }
    }
  }

  private syncProjectiles(snapshot: SimSnapshot, dtSec: number): void {
    this.projFrameStamp += 1;
    const stamp = this.projFrameStamp;
    const trails = this.projectileTrailGraphics;
    const drawTrails = this.quality !== 'low';
    const drawInnerGlow = this.quality === 'high';
    trails.clear();

    // Draw crisp calligraphic rune-light attack streaks (in-place compaction)
    if (drawTrails) {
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
          if (drawInnerGlow) {
            trails.lineStyle(2.2 * t, 0xfffaf0, 0.82 * t);
            trails.beginPath();
            trails.moveTo(f.fromX, f.fromY);
            trails.lineTo(endX, endY);
            trails.strokePath();
          }
        }
      }
      this.attackFlashes.length = writeFlash;
    } else {
      this.attackFlashes.length = 0;
    }

    // Pooled projectile sprites + luminous ribbon trails
    for (let i = 0; i < snapshot.projectiles.length; i++) {
      const proj = snapshot.projectiles[i]!;
      const angle = Math.atan2(proj.targetY - proj.y, proj.targetX - proj.x);
      let entry = this.projectileMap.get(proj.id);

      if (drawTrails) {
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const tailLen = entry ? 38 : 22;
        const tailX = proj.x - cos * tailLen;
        const tailY = proj.y - sin * tailLen;

        const colorHex = RUNE_PALETTE[proj.color].hex;
        trails.lineStyle(drawInnerGlow ? 6.0 : 4.2, colorHex, drawInnerGlow ? 0.3 : 0.48);
        trails.beginPath();
        trails.moveTo(tailX, tailY);
        trails.lineTo(proj.x, proj.y);
        trails.strokePath();

        if (drawInnerGlow) {
          trails.lineStyle(2.4, 0xfffaf0, 0.82);
          trails.beginPath();
          trails.moveTo(proj.x - cos * 18, proj.y - sin * 18);
          trails.lineTo(proj.x, proj.y);
          trails.strokePath();
        }
      }

      if (!entry) {
        const texKey = projectileTextureKey(proj.color);
        const sprite =
          this.projectileFreePool.pop() ?? this.add.image(proj.x, proj.y, texKey).setDepth(36);
        if (sprite.texture.key !== texKey) {
          sprite.setTexture(texKey);
        }
        sprite.setVisible(true);
        sprite.x = proj.x;
        sprite.y = proj.y;
        entry = { sprite, lastSeen: stamp, lastAngle: Number.NaN, kindKey: proj.color };
        this.projectileMap.set(proj.id, entry);
      } else {
        if (entry.kindKey !== proj.color) {
          const texKey = projectileTextureKey(proj.color);
          if (entry.sprite.texture.key !== texKey) {
            entry.sprite.setTexture(texKey);
          }
          entry.kindKey = proj.color;
          entry.lastAngle = Number.NaN;
        }
        entry.lastSeen = stamp;
        entry.sprite.x = proj.x;
        entry.sprite.y = proj.y;
      }
      if (entry.lastAngle !== angle) {
        entry.lastAngle = angle;
        entry.sprite.setRotation(angle);
      }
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

  private strokeQuadCurve(
    g: Phaser.GameObjects.Graphics,
    x0: number,
    y0: number,
    cx: number,
    cy: number,
    x1: number,
    y1: number,
    tStart: number,
    tEnd: number,
    steps: number,
  ): void {
    const segs = Math.max(4, steps);
    g.beginPath();
    for (let s = 0; s <= segs; s++) {
      const t = tStart + ((tEnd - tStart) * s) / segs;
      const omt = 1 - t;
      const px = omt * omt * x0 + 2 * omt * t * cx + t * t * x1;
      const py = omt * omt * y0 + 2 * omt * t * cy + t * t * y1;
      if (s === 0) {
        g.moveTo(px, py);
      } else {
        g.lineTo(px, py);
      }
    }
    g.strokePath();
  }

  private drawMirrorDiamond(
    g: Phaser.GameObjects.Graphics,
    mx: number,
    my: number,
    radius: number,
    fillHex: number,
    strokeHex: number,
    alpha: number,
  ): void {
    g.fillStyle(fillHex, alpha);
    g.fillTriangle(mx, my - radius, mx + radius, my, mx, my + radius);
    g.fillTriangle(mx, my - radius, mx, my + radius, mx - radius, my);
    g.lineStyle(1.4, strokeHex, Math.min(1, alpha + 0.12));
    g.beginPath();
    g.moveTo(mx, my - radius);
    g.lineTo(mx + radius, my);
    g.lineTo(mx, my + radius);
    g.lineTo(mx - radius, my);
    g.closePath();
    g.strokePath();
  }

  private drawMirrorLinkCords(
    snapshot: SimSnapshot,
    mapSlots: readonly RuneSlotDef[],
    activePrepHeroId: HeroId | null,
    isHoveringSwapTarget: boolean,
    destMirrorPreview: MirrorLinkPreview | null,
    focusSlot: number | null,
  ): void {
    const mg = this.mirrorLinkGraphics;
    mg.clear();
    if (snapshot.mapId !== 'mirror_crossing') return;

    const linkedSlots = snapshot.mirrorLinkedSlots;
    const leylineActive = snapshot.activeMapLeyline?.id === 'leyline_mirror_tide';
    const pulse = 0.5 + 0.5 * Math.sin(this.pulseTime * 3.8);
    const segs = this.quality === 'low' ? 10 : this.quality === 'medium' ? 14 : 18;
    const haloSegs = this.arcSegs(24);

    // Determine which mirror pairs will be activated by the current prep hover deploy/swap
    let previewMask = 0;
    const hoveredSlot = isHoveringSwapTarget ? this.hoveredSlot : null;
    if (activePrepHeroId !== null && hoveredSlot !== null) {
      if (destMirrorPreview && destMirrorPreview.linkedPartnerSlot !== null) {
        for (let i = 0; i < MIRROR_CROSSING_PAIRS.length; i++) {
          const [aIdx, bIdx] = MIRROR_CROSSING_PAIRS[i]!;
          if (
            (aIdx === hoveredSlot && bIdx === destMirrorPreview.linkedPartnerSlot) ||
            (bIdx === hoveredSlot && aIdx === destMirrorPreview.linkedPartnerSlot)
          ) {
            previewMask |= 1 << i;
          }
        }
      }
      const hoveredHero = snapshot.slots[hoveredSlot] ?? null;
      if (this.selectedSlot !== null && hoveredHero) {
        const revPrev = computeMirrorLinkPreview(
          snapshot,
          hoveredHero.id,
          this.selectedSlot,
          hoveredSlot,
          activePrepHeroId,
        );
        if (revPrev.linkedPartnerSlot !== null) {
          for (let i = 0; i < MIRROR_CROSSING_PAIRS.length; i++) {
            const [aIdx, bIdx] = MIRROR_CROSSING_PAIRS[i]!;
            if (
              (aIdx === this.selectedSlot && bIdx === revPrev.linkedPartnerSlot) ||
              (bIdx === this.selectedSlot && aIdx === revPrev.linkedPartnerSlot)
            ) {
              previewMask |= 1 << i;
            }
          }
        }
      }
    }

    for (let i = 0; i < MIRROR_CROSSING_PAIRS.length; i++) {
      const [aIdx, bIdx] = MIRROR_CROSSING_PAIRS[i]!;
      const isLinked =
        linkedSlots !== undefined && linkedSlots.includes(aIdx) && linkedSlots.includes(bIdx);
      const isPreview = (previewMask & (1 << i)) !== 0;
      if (!isLinked && !isPreview) continue;

      const sa = mapSlots[aIdx]!;
      const sb = mapSlots[bIdx]!;
      const cx = (sa.x + sb.x) * 0.5;
      const cy = (sa.y + sb.y) * 0.5 + getMirrorCordControlOffset(i);
      const dist = Math.max(1, Math.hypot(sb.x - sa.x, sb.y - sa.y));
      const padT = Math.min(0.22, 40 / dist);
      const mx = 0.25 * sa.x + 0.5 * cx + 0.25 * sb.x;
      const my = 0.25 * sa.y + 0.5 * cy + 0.25 * sb.y;

      // Dim an existing link slightly if the hovered swap would move one of its heroes away without keeping the link
      const wouldBreakOnHover =
        isLinked &&
        !isPreview &&
        isHoveringSwapTarget &&
        (aIdx === this.selectedSlot ||
          bIdx === this.selectedSlot ||
          aIdx === hoveredSlot ||
          bIdx === hoveredSlot);

      if (isPreview && !isLinked) {
        // Luminous golden-cyan preview cord showing a new Mirror Link that will light up on click
        mg.lineStyle(8.5, GOLD_PERFECT, 0.22 + 0.12 * pulse);
        this.strokeQuadCurve(mg, sa.x, sa.y, cx, cy, sb.x, sb.y, padT, 1 - padT, segs);
        mg.lineStyle(2.8, 0x38d2c6, 0.86 + 0.12 * pulse);
        this.strokeQuadCurve(mg, sa.x, sa.y, cx, cy, sb.x, sb.y, padT, 1 - padT, segs);
        this.drawMirrorDiamond(mg, mx, my, 6.2 + pulse * 0.9, 0xfff3c4, 0x1f8a8c, 0.94);
        if (this.quality !== 'low') {
          mg.lineStyle(2.0, 0x38d2c6, 0.72 + 0.2 * pulse);
          this.strokeArcPoly(mg, sa.x, sa.y, 43.5, 0, Math.PI * 2, haloSegs, true);
          this.strokeArcPoly(mg, sb.x, sb.y, 43.5, 0, Math.PI * 2, haloSegs, true);
        }
        continue;
      }

      if (wouldBreakOnHover) {
        // Explicit vermilion severed cord + midpoint '×' cut mark so players never miss a broken Mirror Link
        mg.lineStyle(7.5, 0xc5422c, 0.22 + 0.08 * pulse);
        this.strokeQuadCurve(mg, sa.x, sa.y, cx, cy, sb.x, sb.y, padT, 1 - padT, segs);
        mg.lineStyle(2.4, 0xc5422c, 0.84);
        const cutDashes = 8;
        for (let d = 0; d < cutDashes; d++) {
          const t0 = padT + ((1 - 2 * padT) * d) / cutDashes;
          const t1 = padT + ((1 - 2 * padT) * (d + 0.56)) / cutDashes;
          this.strokeQuadCurve(mg, sa.x, sa.y, cx, cy, sb.x, sb.y, t0, t1, 2);
        }
        mg.fillStyle(0xfff5f0, 0.96);
        this.fillDiscPoly(mg, mx, my, 8.5, 12);
        mg.lineStyle(1.8, 0xc5422c, 0.95);
        this.strokeArcPoly(mg, mx, my, 8.5, 0, Math.PI * 2, 12, true);
        mg.lineStyle(2.4, 0xb82414, 1);
        mg.beginPath();
        mg.moveTo(mx - 4.2, my - 4.2);
        mg.lineTo(mx + 4.2, my + 4.2);
        mg.moveTo(mx + 4.2, my - 4.2);
        mg.lineTo(mx - 4.2, my + 4.2);
        mg.strokePath();
        continue;
      }

      const focused = focusSlot === aIdx || focusSlot === bIdx || isPreview;
      const outerHex = leylineActive ? 0xd99b26 : 0x1f8a8c;
      const coreHex = leylineActive ? 0xf2c652 : 0x34c6bc;
      const nodeFill = leylineActive ? 0xfff3c4 : 0xdafaf7;
      const nodeStroke = leylineActive ? 0x9c6509 : 0x156c6e;

      mg.lineStyle(
        focused ? 8.5 : 6.2,
        outerHex,
        (focused ? 0.26 : 0.16) + 0.08 * pulse,
      );
      this.strokeQuadCurve(mg, sa.x, sa.y, cx, cy, sb.x, sb.y, padT, 1 - padT, segs);

      mg.lineStyle(
        focused ? 2.8 : 2.1,
        coreHex,
        (focused ? 0.88 : 0.72) + 0.14 * pulse,
      );
      this.strokeQuadCurve(mg, sa.x, sa.y, cx, cy, sb.x, sb.y, padT, 1 - padT, segs);

      this.drawMirrorDiamond(
        mg,
        mx,
        my,
        focused ? 6.0 + pulse * 0.6 : 4.8 + pulse * 0.4,
        nodeFill,
        nodeStroke,
        0.92,
      );

      if (this.quality !== 'low') {
        mg.lineStyle(
          focused ? 2.1 : 1.5,
          coreHex,
          (focused ? 0.7 : 0.46) + 0.16 * pulse,
        );
        this.strokeArcPoly(mg, sa.x, sa.y, 42.5, 0, Math.PI * 2, haloSegs, true);
        this.strokeArcPoly(mg, sb.x, sb.y, 42.5, 0, Math.PI * 2, haloSegs, true);
      }
    }
  }

  private drawRangeAndSlotOverlays(
    snapshot: SimSnapshot,
    ultPreviews?: readonly (UltPreview | null)[],
    ultTactics?: readonly (LiveUltTactics | null)[],
    bossReserve?: BossInterruptReserveSummary | null,
    comboSummary?: ComboAndResonanceSummary | null,
  ): void {
    const g = this.rangeGraphics;
    g.clear();

    const mapSlots = getMapDef(snapshot.mapId).slots;
    const activePrepHeroId: HeroId | null =
      snapshot.phase === 'prep'
        ? (this.selectedHeroId ??
          (this.selectedSlot !== null ? (snapshot.slots[this.selectedSlot]?.id ?? null) : null))
        : null;
    const isHoveringSwapTarget =
      activePrepHeroId !== null &&
      this.hoveredSlot !== null &&
      this.hoveredSlot !== this.selectedSlot &&
      this.hoveredSlot >= 0 &&
      this.hoveredSlot < mapSlots.length;
    const destMirrorPreview =
      isHoveringSwapTarget && activePrepHeroId !== null && this.hoveredSlot !== null
        ? computeMirrorLinkPreview(
            snapshot,
            activePrepHeroId,
            this.hoveredSlot,
            this.selectedSlot,
            snapshot.slots[this.hoveredSlot]?.id ?? null,
          )
        : null;

    const focusSlot = this.selectedSlot ?? this.hoveredSlot;
    this.drawMirrorLinkCords(
      snapshot,
      mapSlots,
      activePrepHeroId,
      isHoveringSwapTarget,
      destMirrorPreview,
      focusSlot,
    );
    if (focusSlot !== null && focusSlot >= 0 && focusSlot < mapSlots.length) {
      const slotDef = mapSlots[focusSlot]!;
      const hero = snapshot.slots[focusSlot];
      if (hero) {
        const def = HERO_DEFS[hero.id];
        const pal = RUNE_PALETTE[def.color];
        // Dim the source hero's current range circle slightly when projecting a hover ghost range at a swap destination
        const dimFactor = isHoveringSwapTarget && focusSlot === this.selectedSlot ? 0.45 : 1.0;
        g.fillStyle(pal.hex, 0.075 * dimFactor);
        this.fillDiscPoly(g, hero.x, hero.y, hero.effectiveRange, 36);
        g.lineStyle(2.0, pal.hex, 0.62 * dimFactor);
        this.strokeArcPoly(g, hero.x, hero.y, hero.effectiveRange, 0, Math.PI * 2, 36, true);
        // On highland or mirror-shared highland, also show base unboosted range so player sees exact terrain/mirror expansion
        const heroBaseRange = def.range * snapshot.runeBonuses.globalRangeMult;
        const mirrorPartnerSlot =
          hero.terrain !== 'highland' && snapshot.mirrorLinkedSlots?.includes(hero.slotIndex)
            ? getMapMirrorPartnerSlot(snapshot.mapId, hero.slotIndex)
            : null;
        const hasMirrorSharedHighland =
          mirrorPartnerSlot !== null && mapSlots[mirrorPartnerSlot]?.terrain === 'highland';
        if (
          (hero.terrain === 'highland' || hasMirrorSharedHighland) &&
          hero.effectiveRange > heroBaseRange + 4
        ) {
          g.lineStyle(1.3, 0x5c5347, 0.38 * dimFactor);
          this.strokeArcPoly(g, hero.x, hero.y, heroBaseRange, 0, Math.PI * 2, 32, true);
        }
      }
      g.lineStyle(2.8, this.selectedSlot === focusSlot ? 0x25211e : 0x8b7e68, 0.85);
      this.strokeArcPoly(g, slotDef.x, slotDef.y, 40, 0, Math.PI * 2, 28, true);
    }

    if (snapshot.phase === 'prep') {
      const prepKey = `${snapshot.puzzleId ?? ''}|${snapshot.endlessMode ? 1 : 0}|${snapshot.totalWaves}|${snapshot.wave}`;
      if (prepKey !== this.cachedPrepCueKey) {
        this.cachedPrepCueKey = prepKey;
        this.cachedPrepCueMask = getUpcomingWaveTerrainMask(snapshot);
      }
      const cueMask = this.cachedPrepCueMask;
      if ((cueMask & 3) !== 0) {
        let hasHeroOnHighland = false;
        if ((cueMask & 1) !== 0) {
          for (let i = 0; i < snapshot.heroes.length; i++) {
            if (snapshot.heroes[i]!.terrain === 'highland') {
              hasHeroOnHighland = true;
              break;
            }
          }
        }
        const cuePulse = 0.5 + 0.5 * Math.sin(this.pulseTime * 4.8);
        for (let i = 0; i < mapSlots.length; i++) {
          const s = mapSlots[i]!;
          const isEmpty = !snapshot.slots[i];
          if ((cueMask & 1) !== 0 && s.terrain === 'highland') {
            if (activePrepHeroId === null && isEmpty) {
              if (!hasHeroOnHighland) {
                g.fillStyle(0x2c9aa0, 0.06 + 0.04 * cuePulse);
                this.fillDiscPoly(g, s.x, s.y, 38, 24);
                g.lineStyle(1.4, 0x52c2c8, 0.36 + 0.24 * cuePulse);
                this.strokeArcPoly(g, s.x, s.y, 43 + cuePulse * 2.5, 0, Math.PI * 2, 24, true);
              }
              g.lineStyle(
                hasHeroOnHighland ? 1.8 : 2.6,
                0x2c9aa0,
                hasHeroOnHighland ? 0.36 + 0.16 * cuePulse : 0.62 + 0.28 * cuePulse,
              );
              this.strokeArcPoly(g, s.x, s.y, 39, 0, Math.PI * 2, 24, true);
            }
            // Crisp upward anti-air chevron ^ at (s.x, s.y - 46) — compact during active swap so gold/cyan/red fit rings stay primary
            const chevAlpha =
              activePrepHeroId !== null ? 0.78 : hasHeroOnHighland ? 0.62 : 0.84 + 0.16 * cuePulse;
            const chevY =
              s.y - 46 - (activePrepHeroId === null && !hasHeroOnHighland && isEmpty ? cuePulse * 2 : 0);
            g.lineStyle(2.2, 0x2c9aa0, chevAlpha);
            g.beginPath();
            g.moveTo(s.x - 7, chevY + 4);
            g.lineTo(s.x, chevY - 3);
            g.lineTo(s.x + 7, chevY + 4);
            g.strokePath();
          } else if (activePrepHeroId === null && (cueMask & 2) !== 0 && s.terrain === 'choke' && isEmpty) {
            g.lineStyle(1.8, 0xc88a1c, 0.36 + 0.18 * cuePulse);
            this.strokeArcPoly(g, s.x, s.y, 39, 0, Math.PI * 2, 24, true);
          }
        }
      }
    }

    if (activePrepHeroId !== null) {
      const pulse = 0.5 + 0.5 * Math.sin(this.pulseTime * 5.5);
      const ascMisMult = getDifficultyDef(snapshot.difficulty).mismatchedTerrainDamageMult;
      const hasIdealResMut = snapshot.weeklyMutators.includes('mut_ideal_resonance');
      for (let i = 0; i < mapSlots.length; i++) {
        if (i === this.selectedSlot) continue;
        const s = mapSlots[i]!;
        const fit = getHeroTerrainFit(activePrepHeroId, s.terrain).fit;
        const isHovered = i === this.hoveredSlot;
        const partnerHero = snapshot.slots[i];
        const swappedPartnerId = this.selectedSlot !== null ? (partnerHero?.id ?? null) : null;
        const candMirrorPrev = hasIdealResMut
          ? computeMirrorLinkPreview(snapshot, activePrepHeroId, i, this.selectedSlot, swappedPartnerId)
          : null;
        const mirrorRescued = Boolean(candMirrorPrev?.sharedIdealTerrain);
        const effMisMult =
          fit === 'neutral' ? ascMisMult * (hasIdealResMut && !mirrorRescued ? 0.85 : 1) : 1;
        if (fit === 'ideal' || (hasIdealResMut && mirrorRescued && effMisMult >= 1)) {
          g.fillStyle(GOLD_PERFECT, isHovered ? 0.16 : 0.08 + 0.04 * pulse);
          this.fillDiscPoly(g, s.x, s.y, 38, 24);
          g.lineStyle(isHovered ? 3.2 : 2.3, GOLD_PERFECT, 0.72 + 0.24 * pulse);
          this.strokeArcPoly(g, s.x, s.y, 40, 0, Math.PI * 2, 28, true);
          g.lineStyle(1.4, 0xf5c85c, 0.45 + 0.25 * pulse);
          this.strokeArcPoly(g, s.x, s.y, 44 + pulse * 2.5, 0, Math.PI * 2, 28, true);
        } else if (fit === 'good') {
          if (isHovered) {
            g.fillStyle(0x1f8a8c, 0.1);
            this.fillDiscPoly(g, s.x, s.y, 38, 24);
          }
          g.lineStyle(isHovered ? 2.6 : 1.7, 0x1f8a8c, isHovered ? 0.88 : 0.46 + 0.16 * pulse);
          this.strokeArcPoly(g, s.x, s.y, 39, 0, Math.PI * 2, 28, true);
        } else {
          const ringCol = effMisMult < 1 ? DANGER_RED : 0x8b7e68;
          g.lineStyle(isHovered ? 2.3 : 1.5, ringCol, isHovered ? 0.8 : effMisMult < 1 ? 0.58 : 0.36);
          const dashCount = 10;
          const step = (Math.PI * 2) / dashCount;
          for (let d = 0; d < dashCount; d++) {
            this.strokeArcPoly(g, s.x, s.y, 39, d * step, d * step + step * 0.58, 3, false);
          }
        }
        // Dashed vermilion outer caution arc when swapping here creates a hidden trap (partner mismatch, broken tri-balance, or broken Mirror Link)
        let hasTrapRisk =
          predictTriBalanceAfterMove(snapshot, activePrepHeroId, i, this.selectedSlot, swappedPartnerId) ===
            'breaks' ||
          predictMirrorLinkBreaksAfterMove(
            snapshot,
            activePrepHeroId,
            i,
            this.selectedSlot,
            swappedPartnerId,
          ).length > 0;
        if (
          !hasTrapRisk &&
          this.selectedSlot !== null &&
          this.selectedSlot >= 0 &&
          this.selectedSlot < mapSlots.length &&
          partnerHero
        ) {
          const srcTerrain = mapSlots[this.selectedSlot]!.terrain;
          if (getHeroTerrainFit(partnerHero.id, srcTerrain).fit === 'neutral') {
            const pMirrorRescued = hasIdealResMut
              ? computeMirrorLinkPreview(snapshot, partnerHero.id, this.selectedSlot, i, activePrepHeroId)
                  .sharedIdealTerrain
              : false;
            const pMisMult = ascMisMult * (hasIdealResMut && !pMirrorRescued ? 0.85 : 1);
            if (pMisMult < 1) hasTrapRisk = true;
          }
        }
        if (hasTrapRisk) {
          g.lineStyle(isHovered ? 2.4 : 1.8, DANGER_RED, isHovered ? 0.92 : 0.68);
          const warnDashes = 12;
          const warnStep = (Math.PI * 2) / warnDashes;
          for (let d = 0; d < warnDashes; d++) {
            this.strokeArcPoly(g, s.x, s.y, 46.5, d * warnStep, d * warnStep + warnStep * 0.5, 2, false);
          }
        }
      }

      // Live ghost range projection + swap guide line on hovered candidate slot
      if (isHoveringSwapTarget && this.hoveredSlot !== null) {
        const targetSlot = mapSlots[this.hoveredSlot]!;
        const targetFit = getHeroTerrainFit(activePrepHeroId, targetSlot.terrain).fit;
        const targetMirrorRescued = Boolean(destMirrorPreview?.sharedIdealTerrain);
        const targetEffMisMult =
          targetFit === 'neutral'
            ? ascMisMult * (hasIdealResMut && !targetMirrorRescued ? 0.85 : 1)
            : 1;
        const projColor =
          targetFit === 'ideal' || (hasIdealResMut && targetMirrorRescued && targetEffMisMult >= 1)
            ? GOLD_PERFECT
            : targetFit === 'good'
              ? 0x1f8a8c
              : targetEffMisMult < 1
                ? DANGER_RED
                : 0x7c705d;
        const sharedHighland = Boolean(destMirrorPreview?.sharedHighland);
        const projRange = computeProjectedHeroRange(
          activePrepHeroId,
          targetSlot.terrain,
          snapshot.runeBonuses,
          snapshot.weeklyMutators,
          getTerrainResonanceExtraRatio(snapshot.endlessPacts),
          sharedHighland,
        );
        const baseRange = HERO_DEFS[activePrepHeroId].range * snapshot.runeBonuses.globalRangeMult;

        g.fillStyle(projColor, 0.095);
        this.fillDiscPoly(g, targetSlot.x, targetSlot.y, projRange, 36);
        g.lineStyle(2.3, projColor, 0.82);
        const rangeDashes = 24;
        const rangeStep = (Math.PI * 2) / rangeDashes;
        for (let d = 0; d < rangeDashes; d++) {
          this.strokeArcPoly(
            g,
            targetSlot.x,
            targetSlot.y,
            projRange,
            d * rangeStep,
            d * rangeStep + rangeStep * 0.65,
            2,
            false,
          );
        }
        // When hovering Highland or mirror-shared Highland, draw the inner unboosted range so player sees exact reach gain live!
        if ((targetSlot.terrain === 'highland' || sharedHighland) && projRange > baseRange + 4) {
          g.lineStyle(1.3, 0x5c5347, 0.44);
          this.strokeArcPoly(g, targetSlot.x, targetSlot.y, baseRange, 0, Math.PI * 2, 32, true);
        }
        // Highlight covered road segments inside projected range (violet tint for anti-stealth on stealth waves)
        const mapDef = getMapDef(snapshot.mapId);
        const roadHighlightHex =
          HERO_DEFS[activePrepHeroId].canDetectStealth && hasUpcomingStealthWave(snapshot)
            ? 0x7a4cd9
            : projColor;
        const projRSq = projRange * projRange;
        const roadSamples = 48;
        const strokeCoveredRoad = (width: number, alpha: number) => {
          g.lineStyle(width, roadHighlightHex, alpha);
          let drawing = false;
          for (let sIdx = 0; sIdx <= roadSamples; sIdx++) {
            sampleMapPathInto(
              snapshot.mapId,
              (sIdx / roadSamples) * mapDef.totalLength,
              SCRATCH_ROAD_PT,
            );
            const rdx = SCRATCH_ROAD_PT.x - targetSlot.x;
            const rdy = SCRATCH_ROAD_PT.y - targetSlot.y;
            const inside = rdx * rdx + rdy * rdy <= projRSq;
            if (inside) {
              if (!drawing) {
                g.beginPath();
                g.moveTo(SCRATCH_ROAD_PT.x, SCRATCH_ROAD_PT.y);
                drawing = true;
              } else {
                g.lineTo(SCRATCH_ROAD_PT.x, SCRATCH_ROAD_PT.y);
              }
            } else if (drawing) {
              g.strokePath();
              drawing = false;
            }
          }
          if (drawing) g.strokePath();
        };
        strokeCoveredRoad(8.0, 0.16);
        strokeCoveredRoad(2.6, 0.68);

        // When swapping with an occupied slot, also draw Partner B's projected range at selectedSlot
        const hoveredPartner = snapshot.slots[this.hoveredSlot];
        if (
          hoveredPartner &&
          this.selectedSlot !== null &&
          this.selectedSlot >= 0 &&
          this.selectedSlot < mapSlots.length
        ) {
          const srcSlot = mapSlots[this.selectedSlot]!;
          const pMirror = computeMirrorLinkPreview(
            snapshot,
            hoveredPartner.id,
            this.selectedSlot,
            this.hoveredSlot,
            activePrepHeroId,
          );
          const pRange = computeProjectedHeroRange(
            hoveredPartner.id,
            srcSlot.terrain,
            snapshot.runeBonuses,
            snapshot.weeklyMutators,
            getTerrainResonanceExtraRatio(snapshot.endlessPacts),
            pMirror.sharedHighland,
          );
          const pCol = RUNE_PALETTE[HERO_DEFS[hoveredPartner.id].color].hex;
          g.lineStyle(1.7, pCol, 0.54);
          const pDashes = 18;
          const pStep = (Math.PI * 2) / pDashes;
          for (let d = 0; d < pDashes; d++) {
            this.strokeArcPoly(
              g,
              srcSlot.x,
              srcSlot.y,
              pRange,
              d * pStep,
              d * pStep + pStep * 0.48,
              2,
              false,
            );
          }
        }

        // Connecting swap guide line from selected board slot <-> hovered destination slot
        if (this.selectedSlot !== null && this.selectedSlot >= 0 && this.selectedSlot < mapSlots.length) {
          const srcSlot = mapSlots[this.selectedSlot]!;
          const dx = targetSlot.x - srcSlot.x;
          const dy = targetSlot.y - srcSlot.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 82) {
            const ux = dx / dist;
            const uy = dy / dist;
            const sx = srcSlot.x + ux * 42;
            const sy = srcSlot.y + uy * 42;
            const ex = targetSlot.x - ux * 42;
            const ey = targetSlot.y - uy * 42;
            g.lineStyle(2.2, projColor, 0.78);
            g.beginPath();
            g.moveTo(sx, sy);
            g.lineTo(ex, ey);
            const headLen = 10;
            const px = -uy;
            const py = ux;
            g.moveTo(ex, ey);
            g.lineTo(ex - ux * headLen + px * 5, ey - uy * headLen + py * 5);
            g.moveTo(ex, ey);
            g.lineTo(ex - ux * headLen - px * 5, ey - uy * headLen - py * 5);
            // Bidirectional arrowhead back to source slot when swapping two deployed heroes
            if (hoveredPartner) {
              g.moveTo(sx, sy);
              g.lineTo(sx + ux * headLen + px * 5, sy + uy * headLen + py * 5);
              g.moveTo(sx, sy);
              g.lineTo(sx + ux * headLen - px * 5, sy + uy * headLen - py * 5);
            }
            g.strokePath();
          }
        }
      }
    }

    const slotUrgencyDirty =
      snapshot.phase === 'wave' &&
      (snapshot.tick !== this.lastSlotUrgencyTick ||
        (ultPreviews ?? null) !== this.lastSlotUrgencyPreviews ||
        (ultTactics ?? null) !== this.lastSlotUrgencyTactics ||
        (bossReserve ?? null) !== this.lastSlotUrgencyBossReserve ||
        (comboSummary ?? null) !== this.lastSlotUrgencyCombo);
    if (slotUrgencyDirty) {
      this.lastSlotUrgencyTick = snapshot.tick;
      this.lastSlotUrgencyPreviews = ultPreviews ?? null;
      this.lastSlotUrgencyTactics = ultTactics ?? null;
      this.lastSlotUrgencyBossReserve = bossReserve ?? null;
      this.lastSlotUrgencyCombo = comboSummary ?? null;
      for (let s = 0; s < this.cachedSlotUrgencies.length; s++) {
        this.cachedSlotUrgencies[s] = null;
        this.cachedSlotCrossfires[s] = undefined;
        this.cachedSlotPreviewRefs[s] = null;
        this.cachedSlotTacticsRefs[s] = null;
      }
    }

    let starAuraIdx = 0;
    let ringIdx = 0;
    let dotIdx = 0;
    for (let i = 0; i < snapshot.heroes.length; i++) {
      const hero = snapshot.heroes[i]!;
      const def = HERO_DEFS[hero.id];
      const pal = RUNE_PALETTE[def.color];
      const energyRatio = Math.min(1, hero.energy / hero.maxEnergy);

      // Pooled 2★ / 3★ prestige plinth halo strictly below hero_ring_track (depth 16 < 17)
      if (hero.star >= 2) {
        const auraKey = hero.star === 3 ? 'hero_star3_aura' : 'hero_star2_aura';
        const aura = this.acquirePooledImage(this.heroStarAuraPool, starAuraIdx++, auraKey, 16);
        if (aura.texture.key !== auraKey) aura.setTexture(auraKey);
        aura.x = hero.x;
        aura.y = hero.y;
        const targetRot = hero.star === 3 ? this.pulseTime * 0.45 : 0;
        if (aura.rotation !== targetRot) aura.setRotation(targetRot);
        const auraAlpha =
          hero.star === 3
            ? 0.86 + 0.14 * Math.sin(this.pulseTime * 3.8)
            : 0.8 + 0.12 * Math.sin(this.pulseTime * 2.8);
        aura.setAlpha(auraAlpha);
        if (!aura.visible) aura.setVisible(true);
      }

      // Pooled pre-colored hero ring track strictly below rangeGraphics (depth 17 < 18)
      const track = this.acquirePooledImage(this.heroRingTrackPool, ringIdx++, 'hero_ring_track', 17);
      track.x = hero.x;
      track.y = hero.y;
      if (!track.visible) track.setVisible(true);

      if (energyRatio > 0.01) {
        const isFull = energyRatio >= 0.999;
        const span = isFull ? Math.PI * 2 : Math.PI * 2 * energyRatio;
        const fullSegs = this.arcSegs(28);
        const segs = isFull ? fullSegs : Math.max(4, Math.ceil((span / (Math.PI * 2)) * fullSegs));
        g.lineStyle(3.4, pal.hex, 0.92);
        this.strokeArcPoly(g, hero.x, hero.y, 35, -Math.PI / 2, -Math.PI / 2 + span, segs, isFull);
      }

      // Outer golden overcharge arc when holding >100 energy
      let isFullOvercharge = false;
      if (hero.energy > hero.maxEnergy + 0.5 && hero.maxOvercharge > hero.maxEnergy) {
        const ocRatio = Math.min(
          1,
          (hero.energy - hero.maxEnergy) / (hero.maxOvercharge - hero.maxEnergy),
        );
        isFullOvercharge = ocRatio >= 0.999 || hero.energy >= hero.maxOvercharge - 2;
        const ocSpan = isFullOvercharge ? Math.PI * 2 : Math.PI * 2 * ocRatio;
        const fullOcSegs = this.arcSegs(28);
        const ocSegs = isFullOvercharge
          ? fullOcSegs
          : Math.max(4, Math.ceil((ocSpan / (Math.PI * 2)) * fullOcSegs));
        g.lineStyle(2.6, GOLD_PERFECT, 0.92);
        this.strokeArcPoly(
          g,
          hero.x,
          hero.y,
          39.5,
          -Math.PI / 2,
          -Math.PI / 2 + ocSpan,
          ocSegs,
          isFullOvercharge,
        );
      }

      // Star pips under 2★ / 3★ heroes (pooled pre-colored dots at depth 19, zero Earcut)
      if (hero.star > 1) {
        const count = hero.star;
        const startX = hero.x - (count - 1) * 5;
        for (let s = 0; s < count; s++) {
          const dot = this.acquirePooledImage(this.heroDotPool, dotIdx++, 'ui_dot_star', 19);
          if (dot.texture.key !== 'ui_dot_star') dot.setTexture('ui_dot_star');
          dot.x = startX + s * 10;
          dot.y = hero.y + 27;
          if (!dot.visible) dot.setVisible(true);
        }
      }

      const fx = hero.x + Math.cos(hero.facingAngle) * 30;
      const fy = hero.y + Math.sin(hero.facingAngle) * 30;
      const faceDotKey = uiDotTextureKey(def.color);
      const faceDot = this.acquirePooledImage(this.heroDotPool, dotIdx++, faceDotKey, 19);
      if (faceDot.texture.key !== faceDotKey) faceDot.setTexture(faceDotKey);
      faceDot.x = fx;
      faceDot.y = fy;
      if (!faceDot.visible) faceDot.setVisible(true);

      if (snapshot.phase === 'wave' && hero.energy >= hero.maxEnergy) {
        const preview = ultPreviews?.[hero.slotIndex] ?? null;
        const tacticsItem = ultTactics?.[hero.slotIndex] ?? null;
        let urgency = this.cachedSlotUrgencies[hero.slotIndex] ?? null;
        if (
          slotUrgencyDirty ||
          preview !== this.cachedSlotPreviewRefs[hero.slotIndex] ||
          tacticsItem !== this.cachedSlotTacticsRefs[hero.slotIndex]
        ) {
          const tactics = preview
            ? (tacticsItem ?? evaluateLiveUltTactics(snapshot, preview))
            : null;
          const isReserveHold = Boolean(
            bossReserve &&
              preview &&
              tactics &&
              shouldHoldUltForBossReserve(bossReserve, hero, preview, tactics, snapshot),
          );
          const isPrimer = Boolean(comboSummary && hero.slotIndex === comboSummary.recommendedPrimerSlot);
          const liveCf =
            preview && tactics?.hasCrossfireMut
              ? evaluateLiveCrossfireUltState(snapshot, preview)
              : undefined;
          this.cachedSlotCrossfires[hero.slotIndex] = liveCf;
          if (preview && tactics) {
            this.reusableUrgencyOpts.isBossReserveHold = isReserveHold;
            this.reusableUrgencyOpts.isRecommendedPrimer = isPrimer;
            this.reusableUrgencyOpts.liveCrossfire = liveCf;
            urgency = classifyUltVisualUrgency(preview, tactics, pal.hex, this.reusableUrgencyOpts);
          } else {
            urgency = null;
          }
          this.cachedSlotUrgencies[hero.slotIndex] = urgency;
          this.cachedSlotPreviewRefs[hero.slotIndex] = preview;
          this.cachedSlotTacticsRefs[hero.slotIndex] = tacticsItem;
        }
        if (urgency?.isHold) {
          // Muted dashed plinth ring for HOLD ults (early/conflict/warn/reserve) — immediately distinct from pulsing CAST NOW rings
          g.lineStyle(2.0, urgency.ringColorHex, 0.62);
          const holdDashes = 12;
          const holdStep = (Math.PI * 2) / holdDashes;
          for (let d = 0; d < holdDashes; d++) {
            this.strokeArcPoly(g, hero.x, hero.y, 41, d * holdStep, d * holdStep + holdStep * 0.52, 2, false);
          }
        } else {
          const pulse = 40 + 5.5 * (0.5 + 0.5 * Math.sin(this.pulseTime * 7));
          const ringHex =
            urgency && urgency.tier !== 'normal'
              ? urgency.ringColorHex
              : isFullOvercharge
                ? 0xe88a1e
                : pal.hex;
          // Switch the single ready pulse ring by urgency tier (or crisp warm amber-gold when at full overcharge 满蓄)
          g.lineStyle(
            urgency?.tier === 'interrupt' || isFullOvercharge ? 2.8 : 2.4,
            ringHex,
            urgency?.tier === 'interrupt' ? 0.94 : isFullOvercharge ? 0.88 : 0.82,
          );
          this.strokeArcPoly(g, hero.x, hero.y, pulse, 0, Math.PI * 2, this.arcSegs(28), true);
        }
      }
    }

    this.hideUnused(this.heroStarAuraPool, starAuraIdx, this.prevHeroStarAuraCount);
    this.hideUnused(this.heroRingTrackPool, ringIdx, this.prevHeroRingCount);
    this.hideUnused(this.heroDotPool, dotIdx, this.prevHeroDotCount);
    this.prevHeroStarAuraCount = starAuraIdx;
    this.prevHeroRingCount = ringIdx;
    this.prevHeroDotCount = dotIdx;

    for (let i = 0; i < this.slotImages.length; i++) {
      const img = this.slotImages[i]!;
      const targetScale = this.hoveredSlot === i || this.selectedSlot === i ? 1.04 : 1.0;
      if (img.scaleX !== targetScale) img.setScale(targetScale);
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
        this.fillDiscPoly(g, zone.x, zone.y, zone.radius, 32);
        g.lineStyle(2.8, pal.hex, 0.95);
        this.strokeArcPoly(g, zone.x, zone.y, zone.radius, 0, Math.PI * 2, 32, true);
        g.lineStyle(2.4, 0xfff0cc, 0.92);
        this.strokeArcPoly(
          g,
          zone.x,
          zone.y,
          Math.max(10, zone.radius * (1 - progress * 0.88)),
          0,
          Math.PI * 2,
          28,
          true,
        );
      } else if (zone.kind === 'frost_seal' || zone.kind === 'shadow_seal') {
        const fade = Math.min(1, zone.remaining * 1.4);
        const segs = this.arcSegs(32);
        g.fillStyle(pal.hex, 0.17 * fade);
        this.fillDiscPoly(g, zone.x, zone.y, zone.radius, segs);
        g.lineStyle(2.4, pal.hex, 0.8 * fade);
        this.strokeArcPoly(g, zone.x, zone.y, zone.radius, 0, Math.PI * 2, segs, true);
        if (this.quality !== 'low') {
          g.lineStyle(1.5, zone.kind === 'shadow_seal' ? 0x2b2622 : 0x7be8e3, 0.7 * fade);
          for (let k = 0; k < 8; k++) {
            const a = this.pulseTime * 0.4 + (k * Math.PI) / 4;
            g.beginPath();
            g.moveTo(zone.x + Math.cos(a) * 18, zone.y + Math.sin(a) * 18);
            g.lineTo(zone.x + Math.cos(a) * zone.radius, zone.y + Math.sin(a) * zone.radius);
            g.strokePath();
          }
        }
      } else if (zone.kind === 'gold_slash_flash') {
        const fade = ratio;
        g.fillStyle(pal.hex, 0.22 * fade);
        this.fillDiscPoly(g, zone.x, zone.y, zone.radius * (0.9 + 0.15 * (1 - fade)), 32);
        g.lineStyle(5, 0xf6d475, 0.94 * fade);
        this.strokeArcPoly(
          g,
          zone.x,
          zone.y,
          zone.radius * 0.82,
          zone.angle - 1.1,
          zone.angle + 1.1,
          14,
          false,
        );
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
      spr.x = b.x;
      spr.y = b.y;
      const burstScale = Math.max(0.05, r / 58);
      if (spr.scaleX !== burstScale) spr.setScale(burstScale);
      if (spr.tintTopLeft !== b.color) spr.setTint(b.color);
      spr.setAlpha(alpha);
      if (!spr.visible) spr.setVisible(true);
      writeBurst += 1;
    }
    this.bursts.length = writeBurst;
    this.hideUnused(this.burstSpritePool, writeBurst, this.prevBurstCount);
    this.prevBurstCount = writeBurst;

    // Prebaked ink-wash impact chop seals (绝机 / 破招 / 冲突, pooled at depth 52, 2 tris/seal)
    let writeStamp = 0;
    for (let i = 0; i < this.sealStamps.length; i++) {
      const s = this.sealStamps[i]!;
      s.age += dtSec;
      if (s.age >= s.duration) continue;
      this.sealStamps[writeStamp] = s;

      const tr = computeSealStampTransform(s.age, s.duration);
      const texKey = sealStampTextureKey(s.kind);
      const spr = this.acquirePooledImage(this.stampPool, writeStamp, texKey, 52);
      if (spr.texture.key !== texKey) spr.setTexture(texKey);
      spr.x = s.x;
      spr.y = s.y + tr.offsetY;
      spr.setScale(tr.scale);
      spr.setRotation(s.rotation);
      spr.setAlpha(tr.alpha);
      if (!spr.visible) spr.setVisible(true);
      writeStamp += 1;
    }
    this.sealStamps.length = writeStamp;
    this.hideUnused(this.stampPool, writeStamp, this.prevStampCount);
    this.prevStampCount = writeStamp;
  }

  private drawGateAndEnemyOverlays(snapshot: SimSnapshot): void {
    const gate = this.gateGraphics;
    gate.clear();

    this.barBgBuf.length = 0;
    this.barNormBuf.length = 0;
    this.barExecBuf.length = 0;
    this.barBossBuf.length = 0;
    this.barDangerBuf.length = 0;
    this.barArmorBuf.length = 0;
    this.barShieldBuf.length = 0;
    this.setupMarkBuf.length = 0;
    this.execMarkBuf.length = 0;
    this.activeChargerBuf.length = 0;

    let shieldRimIdx = 0;
    let freezeRimIdx = 0;
    let burnRimIdx = 0;
    let dangerIdx = 0;
    let armorBreakIdx = 0;
    let vulnIdx = 0;
    let chargeWakeIdx = 0;
    let bannerAuraIdx = 0;
    let bannerPulseIdx = 0;
    let setupMarkCount = 0;
    const dangerPulseAlpha = 0.65 + 0.35 * Math.sin(this.pulseTime * 14);
    const freezePulseAlpha = 0.78 + 0.2 * Math.sin(this.pulseTime * 6);
    const burnRot = this.pulseTime * 1.1;
    const hasExecMut = snapshot.weeklyMutators.includes('mut_execution_window');
    const setupPulse = 0.62 + 0.32 * Math.sin(this.pulseTime * 10);
    const chargeWakeScale = 0.74 + 0.08 * Math.sin(this.pulseTime * 16);
    const chargeWakeAlpha = 0.78 + 0.18 * Math.sin(this.pulseTime * 16);
    const bannerAuraScale = 145 / 120;
    const bannerAuraRot = this.pulseTime * 0.22;
    const bannerAuraAlpha = 0.56 + 0.16 * Math.sin(this.pulseTime * 3.4);
    const isLow = this.quality === 'low';
    const isMed = this.quality === 'medium';
    const enemyCount = snapshot.enemies.length;
    const highDensity = enemyCount > 150;
    const denseLow = isLow && enemyCount > 80;
    const ultraLow = isLow && enemyCount > 150;
    const maxStatusSprites = isLow ? 16 : isMed ? 48 : 96;
    const maxEffectRims = computeEnemyRimBudget(this.quality, enemyCount);
    const maxSetupMarks = isLow ? 6 : isMed ? 14 : 24;
    const maxRegularBars = highDensity ? (isLow ? 50 : isMed ? 80 : 120) : enemyCount;
    let regularBarCount = 0;
    const maxChargeWakes = isLow ? 4 : 8;
    const maxBannerAuras = isLow ? 2 : 6;

    for (let i = 0; i < enemyCount; i++) {
      const e = snapshot.enemies[i]!;
      const isBrute = e.type === 'stone_brute';
      const isMajor = e.isBoss || e.isElite;
      const drawY = e.isFlying ? e.y - 6 : e.y;
      const visualRadius = e.isBoss ? 38 : e.isElite ? 30 : isBrute ? 28 : e.type === 'ward_turtle' ? 24 : 19;
      const barW = e.isBoss ? 70 : e.isElite ? 52 : isBrute ? 46 : e.type === 'ward_turtle' ? 40 : 30;
      const barH = e.isBoss ? 7 : 5;
      const barX = e.x - barW / 2;
      const barY = drawY - visualRadius - 10;

      // Layered pooled status rims (ward shield / crystalline freeze / ember burn) — Boss & Elite always readable
      const stealthRimAlpha = e.isStealth ? 0.5 : 1.0;

      // Active horn_charger sprint wake (depth 34) + flat XY buffer for zero-GC ult charge-shatter spotlight
      if (e.type === 'horn_charger' && e.hasteTimer > 0) {
        this.activeChargerBuf.push(e.x, e.y);
        if (chargeWakeIdx < maxChargeWakes) {
          const wake = this.acquirePooledImage(this.chargeWakePool, chargeWakeIdx++, 'vfx_charge_wake', 34);
          wake.x = e.x;
          wake.y = drawY;
          wake.setRotation(e.angle);
          wake.setScale(chargeWakeScale);
          wake.setAlpha(chargeWakeAlpha * stealthRimAlpha);
          if (!wake.visible) wake.setVisible(true);
        }
      }

      // Active unfrozen banner_spirit 145px golden shield/haste aura + expanding pulse ring (depth 21)
      if (e.type === 'banner_spirit' && e.freezeTimer <= 0 && bannerAuraIdx < maxBannerAuras) {
        const aura = this.acquirePooledImage(this.bannerAuraPool, bannerAuraIdx++, 'vfx_banner_aura', 21);
        aura.x = e.x;
        aura.y = e.y;
        if (aura.scaleX !== bannerAuraScale) aura.setScale(bannerAuraScale);
        aura.setRotation(bannerAuraRot);
        aura.setAlpha(bannerAuraAlpha * stealthRimAlpha);
        if (!aura.visible) aura.setVisible(true);
        if (!isLow) {
          const pulsePhase = (((this.pulseTime * 0.45 + (e.id % 5) * 0.2) % 1) + 1) % 1;
          const pulseFactor = 0.25 + 0.75 * pulsePhase;
          const pulseRing = this.acquirePooledImage(this.bannerPulsePool, bannerPulseIdx++, 'vfx_ring', 21);
          pulseRing.x = e.x;
          pulseRing.y = e.y;
          pulseRing.setScale((145 / 58) * pulseFactor);
          if (pulseRing.tintTopLeft !== GOLD_PERFECT) pulseRing.setTint(GOLD_PERFECT);
          pulseRing.setAlpha((1 - pulsePhase) * 0.34 * stealthRimAlpha);
          if (!pulseRing.visible) pulseRing.setVisible(true);
        }
      }

      if (e.shield > 0 && (isMajor || shieldRimIdx < maxEffectRims)) {
        const rim = this.acquirePooledImage(this.shieldRimPool, shieldRimIdx++, 'vfx_shield_rim', 33);
        rim.x = e.x;
        rim.y = drawY;
        const rimScale = (visualRadius + 4) / 40;
        if (rim.scaleX !== rimScale) rim.setScale(rimScale);
        if (rim.alpha !== stealthRimAlpha) rim.setAlpha(stealthRimAlpha);
        if (!rim.visible) rim.setVisible(true);
      }

      if (e.freezeTimer > 0 && (isMajor || freezeRimIdx < maxEffectRims)) {
        const rim = this.acquirePooledImage(this.freezeRimPool, freezeRimIdx++, 'vfx_freeze_rim', 38);
        rim.x = e.x;
        rim.y = drawY;
        const rimScale = (visualRadius + 3) / 40;
        if (rim.scaleX !== rimScale) rim.setScale(rimScale);
        rim.setAlpha(freezePulseAlpha * stealthRimAlpha);
        if (!rim.visible) rim.setVisible(true);
      }

      if (e.burnTimer > 0 && (isMajor || burnRimIdx < maxEffectRims)) {
        const rim = this.acquirePooledImage(this.burnRimPool, burnRimIdx++, 'vfx_burn_rim', 39);
        rim.x = e.x;
        rim.y = drawY;
        // Expand burn ember ring slightly when stacked with freeze so both Freeze + Burn read together
        const rimScale = (visualRadius + (e.freezeTimer > 0 ? 7 : 3)) / 40;
        if (rim.scaleX !== rimScale) rim.setScale(rimScale);
        if (rim.alpha !== stealthRimAlpha) rim.setAlpha(stealthRimAlpha);
        rim.setRotation(burnRot);
        if (!rim.visible) rim.setVisible(true);
      }

      // Red outline STRICTLY reserved for imminent leak danger or boss skill telegraph (pooled sprite, 2 tris)
      if (
        (e.dangerRatio >= LEAK_DANGER_RATIO || e.bossTelegraphTimer > 0) &&
        (isMajor || dangerIdx < maxStatusSprites)
      ) {
        const ring = this.acquirePooledImage(this.dangerRingPool, dangerIdx++, 'vfx_danger_ring', 40);
        ring.x = e.x;
        ring.y = drawY;
        const ringScale = (visualRadius + (e.bossTelegraphTimer > 0 ? 11 : 5)) / 42;
        if (ring.scaleX !== ringScale) ring.setScale(ringScale);
        ring.setAlpha(dangerPulseAlpha);
        if (!ring.visible) ring.setVisible(true);
      }

      if (e.armorBreakTimer > 0 && (isMajor || (!ultraLow && armorBreakIdx < maxStatusSprites))) {
        const ring = this.acquirePooledImage(
          this.armorBreakRingPool,
          armorBreakIdx++,
          'vfx_armor_break_ring',
          41,
        );
        ring.x = e.x;
        ring.y = drawY;
        const ringScale = (visualRadius + 2) / 40;
        if (ring.scaleX !== ringScale) ring.setScale(ringScale);
        if (!ring.visible) ring.setVisible(true);
      }

      if (e.vulnTimer > 0 && (isMajor || (!ultraLow && vulnIdx < maxStatusSprites))) {
        const tri = this.acquirePooledImage(this.vulnTriPool, vulnIdx++, 'vfx_vuln_tri', 44);
        tri.x = e.x;
        tri.y = barY - (e.shield > 0 ? 10 : 6);
        if (!tri.visible) tri.setVisible(true);
      }

      // Subtle turquoise-gold diamond marker on enemies primed by a Setup Ult (capped by quality for low-end 60fps; drawn at depth 43 above sprites & HP bars!)
      if ((e.ultSetupTimer ?? 0) > 0.05 && (isMajor || setupMarkCount < maxSetupMarks)) {
        setupMarkCount += 1;
        const mx = e.x + barW * 0.5 + 7;
        const my = barY + 2;
        const sz = e.isBoss ? 6.8 : 5.2;
        this.setupMarkBuf.push(mx, my, sz);
      }

      // Crisp vermilion-gold execution chevron on <=45% HP Bosses/Elites under mut_execution_window (zero-alloc)
      if (hasExecMut && (e.isBoss || e.isElite) && e.maxHp > 0 && e.hp / e.maxHp <= 0.45) {
        const ex = e.x - barW * 0.5 - (e.isBoss ? 10 : 7.5);
        const ey = barY + 2;
        const esz = e.isBoss ? 6.4 : 4.8;
        this.execMarkBuf.push(ex, ey, esz);
      }

      if (e.hp < e.maxHp || e.shield > 0 || e.isBoss || e.isElite || isBrute) {
        const isPriorityBar =
          isMajor || isBrute || e.dangerRatio >= LEAK_DANGER_RATIO || e.bossTelegraphTimer > 0;
        if (isPriorityBar || regularBarCount < maxRegularBars) {
          if (!isPriorityBar) regularBarCount += 1;
          const hpRatio = Math.max(0, Math.min(1, e.hp / e.maxHp));
          // On dense 150+ enemy swarms, omit outer bar frames & thin armor micro-bars on regular trash mobs to cut Graphics fillRect geometry nearly in half
          if ((!denseLow && enemyCount <= 150) || isMajor || e.dangerRatio >= LEAK_DANGER_RATIO) {
            this.barBgBuf.push(barX - 1, barY - 1, barW + 2, barH + 2);
          }

          const hpFillW = Math.max(0.5, barW * hpRatio);
          if (e.dangerRatio >= LEAK_DANGER_RATIO || e.bossTelegraphTimer > 0) {
            this.barDangerBuf.push(barX, barY, hpFillW, barH);
          } else if (e.isBoss) {
            this.barBossBuf.push(barX, barY, hpFillW, barH);
          } else if (hasExecMut && hpRatio <= 0.45) {
            this.barExecBuf.push(barX, barY, hpFillW, barH);
          } else {
            this.barNormBuf.push(barX, barY, hpFillW, barH);
          }

          if (e.shield > 0 && e.maxShield > 0) {
            const shRatio = Math.max(0, Math.min(1, e.shield / e.maxShield));
            this.barShieldBuf.push(barX, barY - 4, Math.max(1, barW * shRatio), 3);
          }

          if (
            e.effectiveArmor > 0 &&
            ((!highDensity && !denseLow && enemyCount <= 150 && !(isMed && enemyCount > 100)) || isMajor)
          ) {
            const isHeavyArmor = ENEMY_DEFS[e.type].armor >= 40 || e.isElite || e.isBoss;
            this.barArmorBuf.push(
              barX,
              barY + barH + 1,
              barW * (isHeavyArmor ? 0.72 : 0.25),
              isHeavyArmor ? 2.6 : 1.6,
            );
          }
        }
      }
    }

    // Single Graphics 6-pass batched fillRect (removes ~1,000+ DisplayList Image nodes & fixes Canvas2D tint)
    const bars = this.enemyBarGraphics;
    bars.clear();
    this.flushRectBatch(bars, this.barBgBuf, 0x23201d, 0.78);
    this.flushRectBatch(bars, this.barNormBuf, 0x5c5346, 1);
    this.flushRectBatch(bars, this.barExecBuf, 0xd97a18, 1);
    this.flushRectBatch(bars, this.barBossBuf, 0xc5422c, 1);
    this.flushRectBatch(bars, this.barDangerBuf, DANGER_RED, 1);
    this.flushRectBatch(bars, this.barArmorBuf, 0xe8b84b, 0.95);
    this.flushRectBatch(bars, this.barShieldBuf, 0x6fe6df, 0.95);
    if (this.execMarkBuf.length > 0) {
      bars.fillStyle(0xd96b08, setupPulse);
      bars.lineStyle(1.4, 0xfff3b0, 0.95);
      for (let i = 0; i < this.execMarkBuf.length; i += 3) {
        const mx = this.execMarkBuf[i]!;
        const my = this.execMarkBuf[i + 1]!;
        const sz = this.execMarkBuf[i + 2]!;
        bars.beginPath();
        bars.moveTo(mx - sz, my - sz * 0.65);
        bars.lineTo(mx + sz, my - sz * 0.65);
        bars.lineTo(mx, my + sz * 0.85);
        bars.closePath();
        bars.fillPath();
        bars.strokePath();
      }
    }
    if (this.setupMarkBuf.length > 0) {
      bars.fillStyle(GOLD_PERFECT, setupPulse);
      bars.lineStyle(1.5, 0x1f8a8c, 0.95);
      for (let i = 0; i < this.setupMarkBuf.length; i += 3) {
        const mx = this.setupMarkBuf[i]!;
        const my = this.setupMarkBuf[i + 1]!;
        const sz = this.setupMarkBuf[i + 2]!;
        bars.beginPath();
        bars.moveTo(mx, my - sz);
        bars.lineTo(mx + sz, my);
        bars.lineTo(mx, my + sz);
        bars.lineTo(mx - sz, my);
        bars.closePath();
        bars.fillPath();
        bars.strokePath();
      }
    }

    this.hideUnused(this.shieldRimPool, shieldRimIdx, this.prevShieldRimCount);
    this.hideUnused(this.freezeRimPool, freezeRimIdx, this.prevFreezeRimCount);
    this.hideUnused(this.burnRimPool, burnRimIdx, this.prevBurnRimCount);
    this.hideUnused(this.dangerRingPool, dangerIdx, this.prevDangerCount);
    this.hideUnused(this.armorBreakRingPool, armorBreakIdx, this.prevArmorBreakCount);
    this.hideUnused(this.vulnTriPool, vulnIdx, this.prevVulnCount);
    this.hideUnused(this.chargeWakePool, chargeWakeIdx, this.prevChargeWakeCount);
    this.hideUnused(this.bannerAuraPool, bannerAuraIdx, this.prevBannerAuraCount);
    this.hideUnused(this.bannerPulsePool, bannerPulseIdx, this.prevBannerPulseCount);

    this.prevShieldRimCount = shieldRimIdx;
    this.prevFreezeRimCount = freezeRimIdx;
    this.prevBurnRimCount = burnRimIdx;
    this.prevDangerCount = dangerIdx;
    this.prevArmorBreakCount = armorBreakIdx;
    this.prevVulnCount = vulnIdx;
    this.prevChargeWakeCount = chargeWakeIdx;
    this.prevBannerAuraCount = bannerAuraIdx;
    this.prevBannerPulseCount = bannerPulseIdx;

    if (snapshot.anyLeakDanger) {
      const gatePos = getMapExitGateCenter(snapshot.mapId);
      const pulse = 0.5 + 0.5 * Math.sin(this.pulseTime * 12);
      gate.lineStyle(3.4, DANGER_RED, 0.45 + 0.5 * pulse);
      this.strokeArcPoly(gate, gatePos.x, gatePos.y, 32 + pulse * 9, 0, Math.PI * 2, 28, true);
    }
  }

  private drawUltPreviewReticles(
    snapshot: SimSnapshot,
    ultPreviews: readonly (UltPreview | null)[],
    ultTactics?: readonly (LiveUltTactics | null)[],
    bossReserve?: BossInterruptReserveSummary | null,
    comboSummary?: ComboAndResonanceSummary | null,
  ): void {
    const g = this.reticleGraphics;
    g.clear();

    if (snapshot.phase !== 'wave' || snapshot.enemies.length === 0) {
      if (this.reticleLabel.visible) this.reticleLabel.setVisible(false);
      return;
    }

    // Early exit when no hero has an active preview (avoids scanning enemies before pickSpotlightUltSlot returns -1)
    let anyPreview = false;
    for (let i = 0; i < ultPreviews.length; i++) {
      if (ultPreviews[i]) {
        anyPreview = true;
        break;
      }
    }
    if (!anyPreview) {
      if (this.reticleLabel.visible) this.reticleLabel.setVisible(false);
      return;
    }

    // Populate zero-alloc reserved-slot & combo-payoff flags (handles 1-target primed Bosses & summon weights)
    const reserve =
      bossReserve ?? (snapshot.activeBoss !== null ? evaluateBossInterruptReserve(snapshot) : null);
    const combo = comboSummary ?? summarizeComboAndResonanceWindow(snapshot, ultPreviews);
    for (let i = 0; i < this.reusableReservedSlots.length; i++) {
      const p = ultPreviews[i];
      const h = snapshot.slots[i];
      if (p && h) {
        const t = ultTactics?.[i] ?? evaluateLiveUltTactics(snapshot, p);
        this.reusableComboPayoffSlots[i] = t.isComboPayoff;
        this.reusableReservedSlots[i] =
          reserve !== null && reserve.status === 'tight'
            ? shouldHoldUltForBossReserve(reserve, h, p, t, snapshot)
            : false;
      } else {
        this.reusableComboPayoffSlots[i] = false;
        this.reusableReservedSlots[i] = false;
      }
    }

    // Show hovered/selected ready hero preview first; otherwise spotlight Boss interrupt > ⚡断冲 > combo > ⇄连阵接力 > 绝机 (primer tie-break) > unreserved ◇起手!
    const focusSlot = this.hoveredSlot ?? this.selectedSlot;
    let crossfireCtx: { windowTimer: number; lastHeroId: HeroId | null } | null = null;
    if (snapshot.weeklyMutators.includes('mut_crossfire_tempo')) {
      this.reusableCrossfireCtx.windowTimer = snapshot.mutCrossfireWindowTimer ?? 0;
      this.reusableCrossfireCtx.lastHeroId = snapshot.mutCrossfireLastHeroId ?? null;
      crossfireCtx = this.reusableCrossfireCtx;
    }
    this.reusableSpotlightOpts.primerSlot = combo.recommendedPrimerSlot;
    const previewSlot = pickSpotlightUltSlot(
      ultPreviews,
      focusSlot,
      this.activeChargerBuf,
      crossfireCtx,
      this.reusableSpotlightOpts,
    );

    if (previewSlot < 0) {
      if (this.reticleLabel.visible) this.reticleLabel.setVisible(false);
      return;
    }

    const preview = ultPreviews[previewSlot]!;
    const hero = snapshot.slots[previewSlot];
    if (!hero) {
      if (this.reticleLabel.visible) this.reticleLabel.setVisible(false);
      return;
    }

    const def = HERO_DEFS[hero.id];
    const pal = RUNE_PALETTE[def.color];
    const tacticsItem = ultTactics?.[previewSlot] ?? null;
    const tactics = tacticsItem ?? evaluateLiveUltTactics(snapshot, preview);
    const isBossReserveHold = this.reusableReservedSlots[previewSlot] ?? false;
    const isRecommendedPrimer = previewSlot === combo.recommendedPrimerSlot;
    const canReuseSlotCache =
      this.lastSlotUrgencyTick === snapshot.tick &&
      this.lastSlotUrgencyPreviews === ultPreviews &&
      this.lastSlotUrgencyTactics === (ultTactics ?? null) &&
      this.lastSlotUrgencyBossReserve === (bossReserve ?? null) &&
      this.lastSlotUrgencyCombo === (comboSummary ?? null) &&
      this.cachedSlotPreviewRefs[previewSlot] === preview &&
      this.cachedSlotTacticsRefs[previewSlot] === tacticsItem &&
      this.cachedSlotUrgencies[previewSlot] !== null;
    const crossfire = canReuseSlotCache
      ? (this.cachedSlotCrossfires[previewSlot] ?? tactics.crossfire)
      : tactics.hasCrossfireMut
        ? evaluateLiveCrossfireUltState(snapshot, preview)
        : tactics.crossfire;
    let urgency: UltVisualUrgency;
    if (canReuseSlotCache) {
      urgency = this.cachedSlotUrgencies[previewSlot]!;
    } else {
      this.reusableUrgencyOpts.isBossReserveHold = isBossReserveHold;
      this.reusableUrgencyOpts.isRecommendedPrimer = isRecommendedPrimer;
      this.reusableUrgencyOpts.liveCrossfire = crossfire;
      urgency = classifyUltVisualUrgency(preview, tactics, pal.hex, this.reusableUrgencyOpts);
    }
    const isInterrupt = tactics.willInterruptBoss;
    const isConflict = Boolean(preview.ultConflict);
    const isEarly = preview.grade === 'early';
    const isPerfect = preview.grade === 'perfect' && !isConflict;
    const isChargeShatter = !isInterrupt && tactics.willBreakCharge;
    const isComboPerfect = !isInterrupt && !isChargeShatter && isPerfect && tactics.isComboPayoff;
    const isCrossfireRelay = !isInterrupt && !isChargeShatter && !isComboPerfect && crossfire.state === 'relay';
    const isCrossfireBreak = !isConflict && crossfire.state === 'break' && crossfire.willClearOpenWindow;
    const isRegularPerfect =
      !isInterrupt && !isChargeShatter && !isComboPerfect && !isCrossfireRelay && isPerfect;
    const isSetupPrime =
      !isInterrupt &&
      !isChargeShatter &&
      !isComboPerfect &&
      !isCrossfireRelay &&
      !isRegularPerfect &&
      !isCrossfireBreak &&
      !isBossReserveHold &&
      tactics.isSetupPrime;
    const pulse =
      0.5 +
      0.5 *
        Math.sin(
          this.pulseTime *
            (isInterrupt ? 14 : isChargeShatter ? 13 : isComboPerfect || isCrossfireRelay ? 11 : 9),
        );

    const ringColor = urgency.ringColorHex;
    const fillAlpha = isInterrupt
      ? 0.16 + 0.08 * pulse
      : isChargeShatter
        ? 0.15 + 0.07 * pulse
        : isComboPerfect || isCrossfireRelay
          ? 0.14 + 0.07 * pulse
          : isRegularPerfect
            ? 0.14 + 0.06 * pulse
            : urgency.tier === 'payoff'
              ? 0.12 + 0.05 * pulse
              : urgency.tier === 'warn_hold' || urgency.tier === 'reserve_hold'
                ? 0.06
                : isSetupPrime
                  ? 0.1 + 0.04 * pulse
                  : isConflict || isEarly
                    ? 0.04
                    : 0.09;
    const lineAlpha = isInterrupt
      ? 0.96
      : isChargeShatter
        ? 0.94
        : isPerfect
          ? 0.92
          : urgency.tier === 'payoff'
            ? 0.88
            : urgency.tier === 'warn_hold' || urgency.tier === 'reserve_hold'
              ? 0.72
              : isSetupPrime
                ? 0.84
                : isConflict || isEarly
                  ? 0.55
                  : 0.78;

    // Subtle dashed tether connecting caster plinth -> spotlighted targeting reticle for instant 2x-speed ownership clarity
    const tdx = preview.x - hero.x;
    const tdy = preview.y - hero.y;
    const tDist = Math.hypot(tdx, tdy);
    if (tDist > 52) {
      const ux = tdx / tDist;
      const uy = tdy / tDist;
      const startD = 42;
      const endD = tDist > preview.radius + 54 ? tDist - preview.radius : tDist - 12;
      if (endD > startD + 10) {
        g.lineStyle(1.7, ringColor, urgency.isHold ? 0.36 : 0.52);
        const dashLen = 8;
        const gapLen = 6;
        g.beginPath();
        for (let cur = startD; cur < endD; cur += dashLen + gapLen) {
          const segEnd = Math.min(endD, cur + dashLen);
          g.moveTo(hero.x + ux * cur, hero.y + uy * cur);
          g.lineTo(hero.x + ux * segEnd, hero.y + uy * segEnd);
        }
        g.strokePath();
      }
    }

    g.fillStyle(ringColor, fillAlpha);
    this.fillDiscPoly(g, preview.x, preview.y, preview.radius, 32);
    g.lineStyle(
      isInterrupt ? 3.2 : isChargeShatter ? 3.0 : isPerfect ? 2.8 : isSetupPrime ? 2.2 : 1.8,
      ringColor,
      lineAlpha,
    );
    if (urgency.isHold) {
      const holdDashes = 20;
      const holdStep = (Math.PI * 2) / holdDashes;
      for (let d = 0; d < holdDashes; d++) {
        this.strokeArcPoly(
          g,
          preview.x,
          preview.y,
          preview.radius,
          d * holdStep,
          d * holdStep + holdStep * 0.54,
          2,
          false,
        );
      }
    } else {
      this.strokeArcPoly(g, preview.x, preview.y, preview.radius, 0, Math.PI * 2, 36, true);
    }

    if (isInterrupt) {
      // Unmistakable crimson-gold pulsing break reticle for Boss red-telegraph interrupt!
      g.lineStyle(2.4, GOLD_PERFECT, 0.88);
      this.strokeArcPoly(g, preview.x, preview.y, Math.max(24, preview.radius - 6), 0, Math.PI * 2, 32, true);
      g.lineStyle(2.2, DANGER_RED, 0.85);
      this.strokeArcPoly(g, preview.x, preview.y, preview.radius + 5 + pulse * 6, 0, Math.PI * 2, 36, true);
      g.lineStyle(2.6, DANGER_RED, 0.98);
      g.beginPath();
      g.moveTo(preview.x - 14, preview.y);
      g.lineTo(preview.x + 14, preview.y);
      g.moveTo(preview.x, preview.y - 14);
      g.lineTo(preview.x, preview.y + 14);
      g.strokePath();
    } else if (isChargeShatter) {
      // Vivid amber-orange charge-shatter reticle + sharp X break mark for active horn_charger sprint!
      g.lineStyle(2.2, 0xffd27d, 0.88);
      this.strokeArcPoly(g, preview.x, preview.y, preview.radius + 5 + pulse * 5, 0, Math.PI * 2, 36, true);
      g.lineStyle(2.8, 0xe67700, 0.98);
      g.beginPath();
      g.moveTo(preview.x - 11, preview.y - 11);
      g.lineTo(preview.x + 11, preview.y + 11);
      g.moveTo(preview.x + 11, preview.y - 11);
      g.lineTo(preview.x - 11, preview.y + 11);
      g.strokePath();
    } else if (isComboPerfect || isCrossfireRelay) {
      // Distinct turquoise-gold resonance double reticle when a prior setup ult primes a 连招绝机 or ⇄接力绝机!
      g.lineStyle(2.2, GOLD_PERFECT, 0.92);
      this.strokeArcPoly(g, preview.x, preview.y, preview.radius + 5 + pulse * 5, 0, Math.PI * 2, 36, true);
      g.lineStyle(2.2, GOLD_PERFECT, 0.95);
      g.beginPath();
      g.moveTo(preview.x, preview.y - 11);
      g.lineTo(preview.x + 11, preview.y);
      g.lineTo(preview.x, preview.y + 11);
      g.lineTo(preview.x - 11, preview.y);
      g.closePath();
      g.strokePath();
    } else if (isRegularPerfect) {
      g.lineStyle(1.8, pal.hex, 0.72);
      this.strokeArcPoly(g, preview.x, preview.y, preview.radius + 4 + pulse * 4, 0, Math.PI * 2, 36, true);
      // Subtle targeting crosshair at impact center
      g.lineStyle(2, GOLD_PERFECT, 0.95);
      g.beginPath();
      g.moveTo(preview.x - 10, preview.y);
      g.lineTo(preview.x + 10, preview.y);
      g.moveTo(preview.x, preview.y - 10);
      g.lineTo(preview.x, preview.y + 10);
      g.strokePath();
    } else if (isSetupPrime) {
      // Crisp jade-teal outer ring + hollow ◇ diamond signaling ◇先手起手 combo primer
      g.lineStyle(1.6, 0x229995, 0.62 + 0.22 * pulse);
      this.strokeArcPoly(g, preview.x, preview.y, preview.radius + 4 + pulse * 3, 0, Math.PI * 2, 36, true);
      g.lineStyle(2.0, 0x229995, 0.92);
      g.beginPath();
      g.moveTo(preview.x, preview.y - 9);
      g.lineTo(preview.x + 9, preview.y);
      g.lineTo(preview.x, preview.y + 9);
      g.lineTo(preview.x - 9, preview.y);
      g.closePath();
      g.strokePath();
    }

    const hotkeyLabel = this.slotHotkeyLabels[previewSlot] ?? String(previewSlot + 1);
    const reticleEvalHit =
      this.lastReticleEvalDisp !== null &&
      this.lastReticleEvalTick === snapshot.tick &&
      this.lastReticleEvalSlot === previewSlot &&
      this.lastReticleEvalHotkey === hotkeyLabel &&
      this.lastReticleEvalPreviews === ultPreviews &&
      this.lastReticleEvalTactics === (ultTactics ?? null) &&
      this.lastReticleEvalPreview === preview &&
      this.lastReticleEvalTacticsItem === tacticsItem &&
      this.lastReticleEvalCombo === combo &&
      this.lastReticleEvalReserveHold === isBossReserveHold;
    let reticleDisp: ReturnType<typeof formatUltReticleDisplay>;
    let metaKey: string;
    if (reticleEvalHit) {
      reticleDisp = this.lastReticleEvalDisp!;
      metaKey = this.lastReticleEvalMetaKey;
    } else {
      const slotHero = snapshot.slots[previewSlot];
      const rawOcAmpPct = slotHero
        ? computeOverchargeBonusPct(snapshot, Math.max(0, slotHero.energy - slotHero.maxEnergy))
        : 0;
      const lostOc =
        slotHero && (isConflict || isEarly) ? computeForfeitedOverchargeEnergy(slotHero) : 0;
      let mirrorShare: ReturnType<typeof describeSlotMirrorLink> = null;
      if (isPerfect && !isConflict && snapshot.mapId === 'mirror_crossing') {
        if (previewSlot !== this.lastMirrorShareSlot || snapshot.tick !== this.lastMirrorShareTick) {
          this.lastMirrorShareSlot = previewSlot;
          this.lastMirrorShareTick = snapshot.tick;
          this.lastMirrorShareResult = describeSlotMirrorLink(snapshot, previewSlot);
        }
        mirrorShare = this.lastMirrorShareResult;
      }
      reticleDisp = formatUltReticleDisplay({
        hotkeyLabel,
        heroName: def.name,
        palCss: pal.css,
        preview,
        tactics,
        crossfire,
        rawOcAmpPct,
        lostOc,
        mirrorShare,
        isBossReserveHold,
        resonanceTimer: combo.resonanceTimer,
        isRecommendedPrimer,
      });
      metaKey = buildReticleMetaKey({
        previewSlot,
        hotkeyLabel,
        grade: preview.grade,
        damageMult: preview.damageMult,
        multLabel: urgency.multLabel,
        isInterrupt,
        isComboPerfect,
        crossfireState: crossfire.state,
        crossfireWillClearOpenWindow: crossfire.willClearOpenWindow,
        isConflict,
        isBossReserveHold,
        isRecommendedPrimer,
        isChargeShatter,
        isSetupPrime,
        isExecPayoff: reticleDisp.isExecPayoff,
        isShellWarn: reticleDisp.isShellWarn,
        isGateInnerPayoff: reticleDisp.isGateInnerPayoff,
        isGateInnerShatter: reticleDisp.isGateInnerShatter,
        isGateOuterWarn: reticleDisp.isGateOuterWarn,
        isClutchSave: reticleDisp.isClutchSave,
        hasAftershockLabel: reticleDisp.hasAftershockLabel,
        shownRefund: reticleDisp.shownRefund,
        hasOcAmpLabel: reticleDisp.hasOcAmpLabel,
        lostOc,
        mirrorUltShare: mirrorShare?.ultEnergyShare ?? 0,
      });
      this.lastReticleEvalTick = snapshot.tick;
      this.lastReticleEvalSlot = previewSlot;
      this.lastReticleEvalHotkey = hotkeyLabel;
      this.lastReticleEvalPreviews = ultPreviews;
      this.lastReticleEvalTactics = ultTactics ?? null;
      this.lastReticleEvalPreview = preview;
      this.lastReticleEvalTacticsItem = tacticsItem;
      this.lastReticleEvalCombo = combo;
      this.lastReticleEvalReserveHold = isBossReserveHold;
      this.lastReticleEvalDisp = reticleDisp;
      this.lastReticleEvalMetaKey = metaKey;
    }
    const { labelText, labelColor } = reticleDisp;
    const metaChanged = metaKey !== this.lastReticleMetaKey;
    const needsReticleUpload = shouldUploadReticleText(
      labelText,
      labelColor,
      metaKey,
      this.lastReticleText,
      this.lastReticleColor,
      this.lastReticleMetaKey,
      this.pulseTime,
      this.lastReticleUploadTime,
      snapshot.enemies.length,
    );
    if (needsReticleUpload) {
      // Stagger non-interrupt reticle text rasterization by 1 rAF (~8-16ms) when an ult banner + impact callout already uploaded textures this frame
      if (this.textUploadsThisFrame >= 2 && !isInterrupt) {
        if (metaChanged && this.reticleLabel.visible) {
          this.reticleLabel.setVisible(false);
        }
        return;
      }
      this.textUploadsThisFrame += 1;
      this.lastReticleMetaKey = metaKey;
      this.lastReticleUploadTime = this.pulseTime;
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
    const reticleHalfW = Math.min(
      520,
      Math.max(110, Math.ceil((this.reticleLabel.width || 220) * 0.5) + 12),
    );
    this.reticleLabel.x = Math.max(reticleHalfW, Math.min(1080 - reticleHalfW, preview.x));
    const hasExtraTopStrip =
      Boolean(snapshot.puzzleId) ||
      Boolean(snapshot.activeBoss) ||
      snapshot.weeklyMutators.length > 0 ||
      snapshot.endlessMode;
    const minReticleY = hasExtraTopStrip ? 132 : 96;
    const aboveY = preview.y - preview.radius - 14;
    this.reticleLabel.y =
      aboveY < minReticleY ? Math.min(585, preview.y + preview.radius + 14) : aboveY;
    if (!this.reticleLabel.visible) this.reticleLabel.setVisible(true);
  }

  private strokeArcPoly(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    r: number,
    startAngle: number,
    endAngle: number,
    segs: number,
    close: boolean,
  ): void {
    const n = Math.max(3, segs);
    const step = (endAngle - startAngle) / n;
    g.beginPath();
    g.moveTo(cx + Math.cos(startAngle) * r, cy + Math.sin(startAngle) * r);
    const endIdx = close ? n - 1 : n;
    for (let i = 1; i <= endIdx; i++) {
      const a = startAngle + step * i;
      g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    if (close) {
      g.closePath();
    }
    g.strokePath();
  }

  private fillDiscPoly(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    r: number,
    segs = 28,
  ): void {
    const n = Math.max(8, segs);
    const step = (Math.PI * 2) / n;
    let prevX = cx + r;
    let prevY = cy;
    for (let i = 1; i <= n; i++) {
      const a = i === n ? 0 : step * i;
      const nextX = cx + Math.cos(a) * r;
      const nextY = cy + Math.sin(a) * r;
      g.fillTriangle(cx, cy, prevX, prevY, nextX, nextY);
      prevX = nextX;
      prevY = nextY;
    }
  }

  private flushRectBatch(
    g: Phaser.GameObjects.Graphics,
    buf: number[],
    color: number,
    alpha: number,
  ): void {
    if (buf.length === 0) return;
    g.fillStyle(color, alpha);
    for (let i = 0; i < buf.length; i += 4) {
      g.fillRect(buf[i]!, buf[i + 1]!, buf[i + 2]!, buf[i + 3]!);
    }
  }

  private prewarmImagePool(
    pool: Phaser.GameObjects.Image[],
    count: number,
    textureKey: string,
    depth: number,
  ): void {
    for (let i = pool.length; i < count; i++) {
      pool[i] = this.add.image(0, 0, textureKey).setDepth(depth).setVisible(false);
    }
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
    let exactMatch: FloatingLabel | null = null;
    let firstFree: FloatingLabel | null = null;
    let oldestNonPriority: FloatingLabel | null = null;
    let oldest: FloatingLabel | null = null;
    let activeCount = 0;
    for (let i = 0; i < this.floatingLabels.length; i++) {
      const item = this.floatingLabels[i]!;
      if (item.active) {
        activeCount += 1;
        if (!oldest || item.age > oldest.age) {
          oldest = item;
        }
        if (!item.isPriority && (!oldestNonPriority || item.age > oldestNonPriority.age)) {
          oldestNonPriority = item;
        }
      } else {
        if (!firstFree) firstFree = item;
        if (
          !exactMatch &&
          item.lastLabel === label &&
          item.lastColor === color &&
          item.lastSize === size
        ) {
          exactMatch = item;
        }
      }
    }
    let slot: FloatingLabel | null = exactMatch ?? firstFree;
    if (!slot) {
      if (!priority) return;
      slot = oldestNonPriority ?? oldest;
      if (!slot) return;
    }

    const offsetX = ((activeCount % 3) - 1) * 18;
    const offsetY = -(activeCount % 2) * 14;
    slot.active = true;
    slot.isPriority = priority;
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
      this.textUploadsThisFrame += 1;
    } else {
      if (colorChanged) {
        slot.text.style.color = color;
        slot.lastColor = color;
      }
      if (textChanged) {
        slot.text.setText(label);
        slot.lastLabel = label;
        this.textUploadsThisFrame += 1;
      } else if (colorChanged) {
        slot.text.updateText();
        this.textUploadsThisFrame += 1;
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
        item.isPriority = false;
        item.text.setVisible(false);
        continue;
      }
      item.text.y += item.vy * dtSec;
      item.text.setAlpha(1 - item.age / item.duration);
    }
  }

  private showBanner(message: string): void {
    if (message !== this.lastBannerText) {
      this.bannerText.setText(message);
      this.lastBannerText = message;
      this.textUploadsThisFrame += 1;
    }
    this.bannerText.setAlpha(1);
    this.bannerRemaining = 1.65;
  }
}
