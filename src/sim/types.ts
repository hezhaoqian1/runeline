export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;
export const SIM_DEFAULT_BALANCE_VERSION = 14;
export const SIM_MAX_BALANCE_VERSION = 65535;

export const ALL_TAGS = ['焰', '霜', '锋', '盾', '星', '影'] as const;
export type Tag = (typeof ALL_TAGS)[number];

export type RuneColor = 'cyan' | 'gold' | 'vermilion';
export type TerrainType = 'highland' | 'choke' | 'spring';

export type HeroId =
  | 'jinge'
  | 'chizhu'
  | 'linyan'
  | 'yanzhui'
  | 'luodun'
  | 'jinsha'
  | 'hanfeng'
  | 'bingzhang'
  | 'shuangxing'
  | 'xingren'
  | 'yingfeng'
  | 'xuanpan'
  | 'moyu'
  | 'yexing'
  | 'shuangzhu'
  | 'chiwei'
  | 'qingsuo'
  | 'xueya'
  | 'moxiao'
  | 'chigang'
  | 'xuanshu';

export type HeroSilhouette =
  | 'halberd'
  | 'lantern'
  | 'brush'
  | 'spear'
  | 'shield'
  | 'fan'
  | 'blade'
  | 'bell'
  | 'mirror'
  | 'bow'
  | 'needle'
  | 'drum'
  | 'censer'
  | 'orb'
  | 'gourd'
  | 'shuttle'
  | 'feather'
  | 'flute'
  | 'brazier'
  | 'astrolabe';

export type HeroStar = 1 | 2 | 3;

export type EnemyId =
  | 'ink_runner'
  | 'stone_brute'
  | 'gale_moth'
  | 'mist_shade'
  | 'scroll_summoner'
  | 'ink_slime'
  | 'lotus_mender'
  | 'ward_turtle'
  | 'ember_mite'
  | 'elite_warden'
  | 'boss_w5_rocklord'
  | 'boss_w10_mistqueen'
  | 'boss_w15_frostgale'
  | 'boss_w20_healer_king'
  | 'boss_w25_ember_titan'
  | 'boss_w30_ink_sovereign'
  | 'banner_spirit'
  | 'horn_charger';
export type GamePhase = 'draft' | 'prep' | 'wave' | 'reward' | 'victory' | 'defeat';
export type DamageSource = 'basic' | 'splash' | 'burn' | 'ult' | 'synergy';
export type ZoneKind = 'gold_slash_flash' | 'ult_telegraph_fire' | 'frost_seal' | 'shadow_seal';
export type UltTimingGrade = 'perfect' | 'good' | 'early';
export type TerrainFitLevel = 'ideal' | 'good' | 'neutral';
export type RuneCategory = 'stat' | 'mechanic' | 'economy' | 'synergy';
export type RuneRarity = 'common' | 'rare' | 'epic';

export type RuneId =
  | 'rune_ult_tri_refund'
  | 'rune_perfect_echo'
  | 'rune_overcharge_amp'
  | 'rune_combo_chain'
  | 'rune_highland_crown'
  | 'rune_choke_furnace'
  | 'rune_spring_surge'
  | 'rune_splash_edge'
  | 'rune_burn_spread'
  | 'rune_shatter_chill'
  | 'rune_keen_blade'
  | 'rune_gate_bastion'
  | 'rune_emblem_flame'
  | 'rune_emblem_frost'
  | 'rune_emblem_blade'
  | 'rune_emblem_shield'
  | 'rune_emblem_star'
  | 'rune_emblem_shadow'
  | 'rune_ink_weight'
  | 'rune_rapid_brush'
  | 'rune_long_sight'
  | 'rune_wide_seal'
  | 'rune_pierce_stone'
  | 'rune_crit_edge'
  | 'rune_ult_power'
  | 'rune_star_resonance'
  | 'rune_cinder_oil'
  | 'rune_deep_frost'
  | 'rune_first_strike'
  | 'rune_mercy_cut'
  | 'rune_execute_seal'
  | 'rune_ult_shield'
  | 'rune_wave_charge'
  | 'rune_kill_siphon'
  | 'rune_choke_knock'
  | 'rune_tri_terrain'
  | 'rune_scroll_reroll'
  | 'rune_jade_repair'
  | 'rune_blood_pact'
  | 'rune_vanguard_oath'
  | 'rune_sky_hunter'
  | 'rune_ink_breaker'
  | 'rune_debuff_surge'
  | 'rune_boss_slayer'
  | 'rune_shield_bulwark'
  | 'rune_burn_catalyst'
  | 'rune_combo_tempo'
  | 'rune_craft_ledger'
  | 'rune_interrupt_surge'
  | 'rune_mirror_harmony'
  | 'rune_pierce_afterburn'
  | 'rune_echo_reservoir';

export interface RuneEffectPatch {
  readonly attackSpeedMult?: number;
  readonly burnDamageMult?: number;
  readonly controlDurationMult?: number;
  readonly waveStartShield?: number;
  readonly maxGateShield?: number;
  readonly critChance?: number;
  readonly critDamageBonus?: number;
  readonly armorPenetration?: number;
  readonly aoeRadiusMult?: number;
  readonly ultTriHitRefundRatio?: number;
  readonly perfectUltExtraMult?: number;
  readonly highlandDamageBonus?: number;
  readonly highlandExtraRange?: number;
  readonly chokeExtraAoe?: number;
  readonly springExtraEnergy?: number;
  readonly extraOvercharge?: number;
  readonly vsControlledDamageMult?: number;
  readonly vsControlledArmorPen?: number;
  readonly extraBurnExplodeRatio?: number;
  readonly knockbackMult?: number;
  readonly overchargeAmpPer10?: number;
  readonly perfectUltAllyEnergy?: number;
  readonly splashSecondaryBonus?: number;
  readonly nearGateDamageMult?: number;
  readonly grantRerolls?: number;
  readonly healBaseHp?: number;
  readonly bonusTag?: Tag;
  readonly globalDamageMult?: number;
  readonly globalRangeMult?: number;
  readonly ultDamageMult?: number;
  readonly energyGainMult?: number;
  readonly vsArmoredDamageMult?: number;
  readonly vsHighHpDamageMult?: number;
  readonly vsLowHpDamageMult?: number;
  readonly highStarDamageMult?: number;
  readonly executeThreshold?: number;
  readonly perfectUltShield?: number;
  readonly waveStartEnergy?: number;
  readonly killEnergyBonus?: number;
  readonly lowGateHpDamageMult?: number;
  readonly vsFlyingDamageMult?: number;
  readonly vsStealthDamageMult?: number;
  readonly shieldDamageBonus?: number;
  readonly vsDebuffedDamageMult?: number;
  readonly vsBossEliteDamageMult?: number;
  readonly shieldedDamageMult?: number;
  readonly vsBurningDamageMult?: number;
  readonly vsUltSetupDamageMult?: number;
  readonly damagePerRuneBonus?: number;
  readonly bossInterruptTeamEnergy?: number;
  readonly bossInterruptVulnSec?: number;
  readonly vsBossEliteCritChance?: number;
  readonly highSynergyDmgBonus?: number;
  readonly highSynergyAtkSpdBonus?: number;
  readonly singleCritArmorPen?: number;
  readonly singleCritShieldBreakRatio?: number;
  readonly perfectUltEchoBuffSec?: number;
}

export interface RuneDef {
  readonly id: RuneId;
  readonly name: string;
  readonly category: RuneCategory;
  readonly rarity: RuneRarity;
  readonly color: RuneColor;
  readonly shortEffect: string;
  readonly desc: string;
  readonly effects: RuneEffectPatch;
}

export interface RuneBonuses {
  readonly attackSpeedMult: number;
  readonly burnDamageMult: number;
  readonly controlDurationMult: number;
  readonly waveStartShield: number;
  readonly maxGateShield: number;
  readonly critChance: number;
  readonly critDamageBonus: number;
  readonly armorPenetration: number;
  readonly aoeRadiusMult: number;
  readonly ultTriHitRefundRatio: number;
  readonly perfectUltExtraMult: number;
  readonly highlandDamageBonus: number;
  readonly highlandExtraRange: number;
  readonly chokeExtraAoe: number;
  readonly springExtraEnergy: number;
  readonly extraOvercharge: number;
  readonly vsControlledDamageMult: number;
  readonly vsControlledArmorPen: number;
  readonly extraBurnExplodeRatio: number;
  readonly knockbackMult: number;
  readonly overchargeAmpPer10: number;
  readonly perfectUltAllyEnergy: number;
  readonly splashSecondaryBonus: number;
  readonly nearGateDamageMult: number;
  readonly bonusTagCounts: Readonly<Record<Tag, number>>;
  readonly globalDamageMult: number;
  readonly globalRangeMult: number;
  readonly ultDamageMult: number;
  readonly energyGainMult: number;
  readonly vsArmoredDamageMult: number;
  readonly vsHighHpDamageMult: number;
  readonly vsLowHpDamageMult: number;
  readonly highStarDamageMult: number;
  readonly executeThreshold: number;
  readonly perfectUltShield: number;
  readonly waveStartEnergy: number;
  readonly killEnergyBonus: number;
  readonly lowGateHpDamageMult: number;
  readonly vsFlyingDamageMult: number;
  readonly vsStealthDamageMult: number;
  readonly shieldDamageBonus: number;
  readonly vsDebuffedDamageMult: number;
  readonly vsBossEliteDamageMult: number;
  readonly shieldedDamageMult: number;
  readonly vsBurningDamageMult: number;
  readonly vsUltSetupDamageMult: number;
  readonly runeCountDamageMult: number;
  readonly bossInterruptTeamEnergy: number;
  readonly bossInterruptVulnSec: number;
  readonly vsBossEliteCritChance: number;
  readonly highSynergyDmgBonus: number;
  readonly highSynergyAtkSpdBonus: number;
  readonly singleCritArmorPen: number;
  readonly singleCritShieldBreakRatio: number;
  readonly perfectUltEchoBuffSec: number;
}

export interface SynergyDeltaPreview {
  readonly tag: Tag;
  readonly fromCount: number;
  readonly toCount: number;
  readonly activatesTier: 0 | 2 | 4 | 6;
  readonly missingForNext: number;
}

export interface RewardChoice {
  readonly index: number;
  readonly kind: 'rune' | 'hero' | 'pact';
  readonly runeId?: RuneId;
  readonly heroId?: HeroId;
  readonly pactId?: EndlessPactId;
  readonly title: string;
  readonly badge: string;
  readonly color: RuneColor;
  readonly headline: string;
  readonly subline: string;
  readonly willStarUp: HeroStar | null;
  readonly synergyDeltas: readonly SynergyDeltaPreview[];
}

export interface DraftState {
  readonly candidates: readonly HeroId[];
  readonly picked: readonly HeroId[];
  readonly picksNeeded: number;
}

export interface UltPreview {
  readonly slotIndex: number;
  readonly heroId: HeroId;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly hitCount: number;
  readonly effectiveHitCount?: number;
  readonly comboCount: number;
  readonly effectiveComboCount?: number;
  readonly maxDangerRatio: number;
  readonly grade: UltTimingGrade;
  readonly damageMult: number;
  readonly refundEnergy: number;
  readonly label: string;
  readonly ultConflict?: boolean;
  readonly willInterruptBoss?: boolean;
  readonly crossfireRelay?: boolean;
}

export interface HeroTerrainFit {
  readonly fit: TerrainFitLevel;
  readonly reason: string;
}

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export interface PathSample {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
}

export interface TerrainBonus {
  readonly rangeMult: number;
  readonly aoeDamageMult: number;
  readonly energyRateMult: number;
  readonly label: string;
  readonly desc: string;
}

export interface RuneSlotDef {
  readonly index: number;
  readonly hotkey: number;
  readonly x: number;
  readonly y: number;
  readonly terrain: TerrainType;
  readonly label: string;
}

export interface HeroDef {
  readonly id: HeroId;
  readonly name: string;
  readonly title: string;
  readonly tags: readonly [Tag, Tag];
  readonly color: RuneColor;
  readonly silhouette: HeroSilhouette;
  readonly range: number;
  readonly damage: number;
  readonly attackInterval: number;
  readonly splashRadius: number;
  readonly projectileSpeed: number;
  readonly maxEnergy: number;
  readonly energyPerAttack: number;
  readonly passiveEnergyPerSec: number;
  readonly canDetectStealth: boolean;
  readonly passiveName: string;
  readonly passiveDesc: string;
  readonly ultName: string;
  readonly ultDesc: string;
  readonly ultRadius: number;
}

export interface SynergyTierDef {
  readonly tier: 2 | 4 | 6;
  readonly label: string;
  readonly desc: string;
}

export interface SynergyDef {
  readonly tag: Tag;
  readonly name: string;
  readonly color: RuneColor;
  readonly tiers: readonly [SynergyTierDef, SynergyTierDef, SynergyTierDef];
}

export interface SynergyBonuses {
  // 焰
  readonly burnDamageMult: number;
  readonly burnDeathExplodeRatio: number;
  readonly burnArmorIgnore: number;
  readonly vsBurningDamageMult: number;
  readonly burnMaxHpDpsRatio: number;
  // 霜
  readonly controlDurationMult: number;
  readonly vsControlledDamageMult: number;
  readonly frozenExtraVuln: number;
  readonly basicBrittleChance: number;
  readonly frostUltRadiusMult: number;
  readonly controlledHitCurrentHpRatio: number;
  // 锋
  readonly attackSpeedMult: number;
  readonly armorPenetration: number;
  readonly fourthHitBonusRatio: number;
  readonly critCleaveRatio: number;
  readonly critChance: number;
  readonly critMult: number;
  // 盾
  readonly waveStartShield: number;
  readonly knockbackMult: number;
  readonly ultGateShieldGain: number;
  readonly maxGateShield: number;
  readonly nearGateDamageMult: number;
  readonly shieldedTeamDamageMult: number;
  readonly halveLeakDamage: boolean;
  // 星
  readonly energyRateMult: number;
  readonly ultAllyEnergyGrant: number;
  readonly ultDamageMult: number;
  readonly ultMultiHitRefundRatio: number;
  // 影
  readonly teamStealthDetect: boolean;
  readonly lowHpDamageMult: number;
  readonly killEnergyGrant: number;
  readonly executeThreshold: number;
}

export interface EnemyDef {
  readonly id: EnemyId;
  readonly name: string;
  readonly maxHp: number;
  readonly speed: number;
  readonly armor: number;
  readonly leakDamage: number;
  readonly radius: number;
  readonly isFlying?: boolean;
  readonly isStealth?: boolean;
  readonly isElite?: boolean;
  readonly isBoss?: boolean;
  readonly shieldRatio?: number;
  readonly ccResist?: number;
  readonly kbResist?: number;
  readonly summonInterval?: number;
  readonly summonCount?: number;
  readonly maxSummons?: number;
  readonly splitCount?: number;
  readonly healInterval?: number;
  readonly healRadius?: number;
  readonly healRatio?: number;
  readonly explodeRadius?: number;
  readonly bannerInterval?: number;
  readonly bannerRadius?: number;
  readonly bannerShieldRatio?: number;
  readonly bannerHasteSec?: number;
  readonly chargeInterval?: number;
  readonly chargeDuration?: number;
  readonly bossSkillInterval?: number;
  readonly bossSkillName?: string;
}

export interface WaveSpawnGroup {
  readonly enemyId: EnemyId;
  readonly count: number;
  readonly startTime: number;
  readonly interval: number;
  readonly hpScale: number;
  /** Optional march-speed multiplier for late-campaign/endless pacing (omitted / 1.0 preserves baseline speed). */
  readonly speedScale?: number;
}

export interface WaveDef {
  readonly wave: number;
  readonly name: string;
  readonly groups: readonly WaveSpawnGroup[];
}

export type SimCommand =
  | { readonly type: 'pick_draft_hero'; readonly heroId: HeroId }
  | { readonly type: 'start_wave' }
  | { readonly type: 'swap_slot'; readonly fromSlot: number; readonly toSlot: number }
  | { readonly type: 'deploy_bench'; readonly benchIndex: number; readonly slotIndex: number }
  | { readonly type: 'move_to_bench'; readonly slotIndex: number }
  | { readonly type: 'recruit_hero'; readonly heroId: HeroId }
  | { readonly type: 'pick_reward'; readonly choiceIndex: number }
  | { readonly type: 'reroll_reward' }
  | { readonly type: 'skip_reward' }
  | { readonly type: 'enter_endless' }
  | { readonly type: 'cast_ult'; readonly slotIndex: number };

export interface RecordedCommand {
  readonly tick: number;
  readonly command: SimCommand;
}

export interface SimReplay {
  readonly seed: number;
  readonly totalTicks: number;
  readonly commands: readonly RecordedCommand[];
  readonly options?: RunelineSimOptions;
}

export type WaveSetId = 'm0' | 'm1_trial' | 'm1_full' | 'stress_400';

export type MapId =
  | 'qingya_trail'
  | 'youjian_ravine'
  | 'star_summit'
  | 'ink_spiral'
  | 'mirror_crossing';

export type MapLeylineId =
  | 'leyline_tri_balance'
  | 'leyline_spring_echo'
  | 'leyline_highland_pierce'
  | 'leyline_spiral_vortex'
  | 'leyline_mirror_tide';

export interface MapLeylineDef {
  readonly id: MapLeylineId;
  readonly name: string;
  readonly color: RuneColor;
  readonly shortTag: string;
  readonly desc: string;
  readonly counterHint: string;
}

export type DifficultyId = 'normal' | 'ink_tribulation' | 'abyss_seal';

export type AscensionAffixId =
  | 'shielded_vanguard'
  | 'frost_resilience'
  | 'veiled_raiders'
  | 'deathward_pulse';

export interface AscensionAffixDef {
  readonly id: AscensionAffixId;
  readonly name: string;
  readonly shortTag: string;
  readonly counterHint: string;
  readonly desc: string;
}

export type EndlessAffixId =
  | 'shield_tide'
  | 'frost_heart'
  | 'swift_ink'
  | 'shroud_mist'
  | 'spirit_surge'
  | 'lotus_symbiosis'
  | 'banner_vanguard'
  | 'resonance_flux';

export interface EndlessAffixDef {
  readonly id: EndlessAffixId;
  readonly name: string;
  readonly shortTag: string;
  readonly counterHint: string;
  readonly desc: string;
}

export type EndlessPactId =
  | 'pact_star_ascend'
  | 'pact_tag_imprint'
  | 'pact_overdrive_ult'
  | 'pact_gate_fortify'
  | 'pact_spirit_reforge'
  | 'pact_ember_frenzy'
  | 'pact_frost_shatter'
  | 'pact_terrain_resonance'
  | 'pact_dual_echo'
  | 'pact_blood_forge';

export type WeeklyMutatorId =
  | 'mut_turbo_energy'
  | 'mut_glass_cannon'
  | 'mut_choke_mastery'
  | 'mut_overclock_boss'
  | 'mut_rich_reroll'
  | 'mut_horde_surge'
  | 'mut_resonance_surge'
  | 'mut_iron_vanguard'
  | 'mut_status_amplify'
  | 'mut_ascendant_stars'
  | 'mut_aftershock_pulse'
  | 'mut_bastion_fervor'
  | 'mut_overcharge_tide'
  | 'mut_ideal_resonance'
  | 'mut_chain_detonation'
  | 'mut_execution_window'
  | 'mut_crossfire_tempo'
  | 'mut_gate_crescendo';

export type PuzzleTrialId =
  | 'pz_01_highland_antiair'
  | 'pz_02_frost_flame_combo'
  | 'pz_03_boss_interrupt'
  | 'pz_04_aoe_stealth_reveal'
  | 'pz_05_spiral_choke'
  | 'pz_06_resonance_exempt'
  | 'pz_07_shield_shatter'
  | 'pz_08_ember_freeze'
  | 'pz_09_charge_breaker'
  | 'pz_10_banner_snipe'
  | 'pz_11_moxiao_crescendo'
  | 'pz_12_dual_spirits_finale'
  | 'pz_13_mirror_crossing_link'
  | 'pz_14_tri_balance_bastion'
  | 'pz_15_highland_pierce_siege'
  | 'pz_16_mirror_twin_boss_finale'
  | 'pz_17_xuanshu_spring_echo'
  | 'pz_18_vortex_aftershock'
  | 'pz_19_bastion_fervor_hold'
  | 'pz_20_xuanshu_abyss_finale'
  | 'pz_21_interrupt_surge_twin'
  | 'pz_22_mirror_harmony_tri'
  | 'pz_23_pierce_afterburn_shatter'
  | 'pz_24_echo_reservoir_crescendo'
  | 'pz_25_overcharge_tide_spring'
  | 'pz_26_mirror_ideal_rescue'
  | 'pz_27_mirror_overcharge_twin'
  | 'pz_28_mirror_dual_resonance_finale'
  | 'pz_29_mirror_chain_detonation'
  | 'pz_30_mirror_execution_grand_finale'
  | 'pz_31_crossfire_tempo_relay'
  | 'pz_32_gate_crescendo_ambush'
  | 'pz_33_v14_spring_shatter'
  | 'pz_34_abyss_twin_interrupt';

export interface PuzzleHeroPlacement {
  readonly slotIndex: number;
  readonly heroId: HeroId;
  readonly star?: HeroStar;
  readonly initialEnergy?: number;
}

export interface PuzzleBenchHero {
  readonly heroId: HeroId;
  readonly star?: HeroStar;
}

export interface PuzzleTrialDef {
  readonly id: PuzzleTrialId;
  readonly index: number;
  readonly title: string;
  readonly subtitle: string;
  readonly tagLabel: string;
  readonly seed: number;
  readonly mapId: MapId;
  readonly difficulty: DifficultyId;
  readonly baseHp: number;
  readonly enableMapLeyline?: boolean;
  readonly enableBridgeRapids?: boolean;
  readonly weeklyMutators?: readonly WeeklyMutatorId[];
  readonly placements: readonly PuzzleHeroPlacement[];
  readonly benchHeroes?: readonly PuzzleBenchHero[];
  readonly starterRunes: readonly RuneId[];
  readonly bonusTagCounts?: Readonly<Partial<Record<Tag, number>>>;
  readonly waves: readonly WaveDef[];
  readonly objectiveText: string;
  readonly tacticalHint: string;
  readonly rewardShards: number;
}

export interface EndlessPactDef {
  readonly id: EndlessPactId;
  readonly name: string;
  readonly color: RuneColor;
  readonly headline: string;
  readonly subline: string;
}

export interface RunelineSimOptions {
  readonly starterHeroes?: readonly HeroId[];
  readonly starterRunes?: readonly RuneId[];
  readonly unlockedHeroes?: readonly HeroId[];
  readonly unlockedRunes?: readonly RuneId[];
  readonly featuredHeroes?: readonly HeroId[];
  readonly featuredRunes?: readonly RuneId[];
  readonly bonusTagCounts?: Readonly<Partial<Record<Tag, number>>>;
  readonly enableDraft?: boolean;
  readonly enableRewards?: boolean;
  readonly waveSet?: WaveSetId;
  readonly mapId?: MapId;
  readonly difficulty?: DifficultyId;
  readonly startWave?: number;
  readonly weeklyMutators?: readonly WeeklyMutatorId[];
  readonly puzzleId?: PuzzleTrialId;
  /** Optional combat balance version for deterministic replay/restore of legacy rulesets (defaults to SIM_DEFAULT_BALANCE_VERSION). */
  readonly balanceVersion?: number;
}

export interface ReplayVerifyResult {
  readonly ok: boolean;
  readonly stateHash: string;
  readonly phase: GamePhase;
  readonly wave: number;
  readonly totalWaves: number;
  readonly baseHp: number;
  readonly perfectUlts?: number;
  readonly victory: boolean;
  readonly endlessMode?: boolean;
  readonly hashMatched: boolean;
  readonly isStandardRules?: boolean;
  readonly error?: string;
}

export type SimEvent =
  | {
      readonly type: 'attack';
      readonly tick: number;
      readonly heroId: HeroId;
      readonly slotIndex: number;
      readonly targetId: number;
      readonly x: number;
      readonly y: number;
      readonly targetX: number;
      readonly targetY: number;
      readonly color: RuneColor;
    }
  | {
      readonly type: 'damage';
      readonly tick: number;
      readonly heroId: HeroId;
      readonly enemyId: number;
      readonly x: number;
      readonly y: number;
      readonly amount: number;
      readonly source: DamageSource;
      readonly color: RuneColor;
      readonly isCrit?: boolean;
    }
  | {
      readonly type: 'ult_cast';
      readonly tick: number;
      readonly heroId: HeroId;
      readonly slotIndex: number;
      readonly x: number;
      readonly y: number;
      readonly targetX: number;
      readonly targetY: number;
      readonly radius: number;
      readonly color: RuneColor;
      readonly ultName: string;
    }
  | {
      readonly type: 'ult_impact';
      readonly tick: number;
      readonly heroId: HeroId;
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly hitCount: number;
      readonly color: RuneColor;
      readonly timingGrade: UltTimingGrade;
      readonly energyRefund: number;
      readonly ultConflict?: boolean;
    }
  | {
      readonly type: 'hero_starred_up';
      readonly tick: number;
      readonly heroId: HeroId;
      readonly newStar: HeroStar;
      readonly slotIndex: number | null;
    }
  | {
      readonly type: 'enemy_killed';
      readonly tick: number;
      readonly enemyId: number;
      readonly enemyType: EnemyId;
      readonly x: number;
      readonly y: number;
      readonly killerHeroId: HeroId;
    }
  | {
      readonly type: 'enemy_leaked';
      readonly tick: number;
      readonly enemyId: number;
      readonly enemyType: EnemyId;
      readonly x: number;
      readonly y: number;
      readonly damage: number;
      readonly remainingHp: number;
      readonly remainingShield: number;
    }
  | {
      readonly type: 'wave_started';
      readonly tick: number;
      readonly wave: number;
      readonly totalWaves: number;
      readonly name: string;
    }
  | {
      readonly type: 'wave_cleared';
      readonly tick: number;
      readonly wave: number;
      readonly baseHp: number;
    }
  | {
      readonly type: 'rune_acquired';
      readonly tick: number;
      readonly runeId: RuneId;
      readonly name: string;
    }
  | {
      readonly type: 'boss_skill';
      readonly tick: number;
      readonly enemyId: number;
      readonly enemyType: EnemyId;
      readonly x: number;
      readonly y: number;
      readonly skillName: string;
      readonly gateShieldShock?: number;
      readonly gateHpShock?: number;
    }
  | {
      readonly type: 'boss_interrupted';
      readonly tick: number;
      readonly enemyId: number;
      readonly enemyType: EnemyId;
      readonly heroId: HeroId;
      readonly x: number;
      readonly y: number;
      readonly skillName: string;
    }
  | {
      readonly type: 'deathward_pulse';
      readonly tick: number;
      readonly enemyId: number;
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly shieldedCount: number;
    }
  | {
      readonly type: 'game_over';
      readonly tick: number;
      readonly victory: boolean;
      readonly wave: number;
      readonly baseHp: number;
    };

export interface HeroState {
  readonly instanceId: number;
  readonly id: HeroId;
  readonly star: HeroStar;
  readonly slotIndex: number;
  readonly x: number;
  readonly y: number;
  readonly terrain: TerrainType;
  readonly effectiveRange: number;
  readonly energy: number;
  readonly maxEnergy: number;
  readonly maxOvercharge: number;
  readonly attackCooldown: number;
  readonly facingAngle: number;
  readonly totalDamage: number;
  readonly kills: number;
  readonly ultCasts: number;
}

export interface BenchHeroState {
  readonly instanceId: number;
  readonly id: HeroId;
  readonly star: HeroStar;
  readonly totalDamage?: number;
  readonly kills?: number;
  readonly ultCasts?: number;
}

export interface EnemyState {
  readonly id: number;
  readonly type: EnemyId;
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly progress: number;
  readonly dangerRatio: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly shield: number;
  readonly maxShield: number;
  readonly speed: number;
  readonly armor: number;
  readonly effectiveArmor: number;
  readonly leakDamage: number;
  readonly radius: number;
  readonly isFlying: boolean;
  readonly isStealth: boolean;
  readonly revealedTimer: number;
  readonly isElite: boolean;
  readonly isBoss: boolean;
  readonly isSummon?: boolean;
  readonly hasteTimer: number;
  readonly bossTelegraphTimer: number;
  readonly bossSkillName: string;
  readonly slowRatio: number;
  readonly slowTimer: number;
  readonly freezeTimer: number;
  readonly burnDps: number;
  readonly burnTimer: number;
  readonly armorBreakTimer: number;
  readonly vulnRatio: number;
  readonly vulnTimer: number;
  readonly ultSetupTimer?: number;
  readonly ccResist?: number;
  readonly veiledTimer?: number;
  readonly hasDeathward?: boolean;
}

export interface ProjectileState {
  readonly id: number;
  readonly heroId: HeroId;
  readonly heroInstanceId: number;
  readonly slotIndex: number;
  readonly color: RuneColor;
  readonly x: number;
  readonly y: number;
  readonly targetId: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly speed: number;
  readonly damage: number;
  readonly splashRadius: number;
  readonly aoeDamageMult: number;
}

export interface ActiveZoneState {
  readonly id: number;
  readonly kind: ZoneKind;
  readonly heroId: HeroId;
  readonly color: RuneColor;
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly radius: number;
  readonly remaining: number;
  readonly duration: number;
}

export interface SynergyStatus {
  readonly tag: Tag;
  readonly count: number;
  readonly activeTier: 0 | 2 | 4 | 6;
  readonly nextTier: 2 | 4 | 6 | null;
}

export interface SimStats {
  readonly enemiesKilled: number;
  readonly enemiesLeaked: number;
  readonly totalDamage: number;
  readonly ultCasts: number;
  readonly perfectUlts: number;
  readonly earlyUlts: number;
}

export interface SimSnapshot {
  readonly seed: number;
  readonly tick: number;
  readonly mapId: MapId;
  readonly difficulty: DifficultyId;
  readonly activeMapLeyline?: MapLeylineDef;
  readonly triBalanceLeylineActive?: boolean;
  readonly mirrorLinkedSlots?: readonly number[];
  readonly puzzleId?: PuzzleTrialId;
  readonly phase: GamePhase;
  readonly wave: number;
  readonly totalWaves: number;
  readonly endlessMode: boolean;
  readonly isTwinBossWave?: boolean;
  readonly endlessAffixes: readonly EndlessAffixId[];
  readonly nextEndlessAffixes: readonly EndlessAffixId[];
  readonly endlessPacts: readonly EndlessPactId[];
  readonly weeklyMutators: readonly WeeklyMutatorId[];
  readonly waveTime: number;
  readonly pendingSpawns: number;
  readonly baseHp: number;
  readonly maxBaseHp: number;
  readonly gateShield: number;
  readonly ultResonanceTimer: number;
  readonly ultResonanceComboUsed?: boolean;
  readonly mutCrossfireWindowTimer?: number;
  readonly mutCrossfireLastHeroId?: HeroId | null;
  readonly mutCrossfireAsBuffTimer?: number;
  readonly anyLeakDanger: boolean;
  readonly anyBossTelegraph: boolean;
  readonly activeBoss?: EnemyState | null;
  readonly slots: readonly (HeroState | null)[];
  readonly heroes: readonly HeroState[];
  readonly bench: readonly BenchHeroState[];
  readonly enemies: readonly EnemyState[];
  readonly projectiles: readonly ProjectileState[];
  readonly zones: readonly ActiveZoneState[];
  readonly synergies: readonly SynergyStatus[];
  readonly synergyBonuses: SynergyBonuses;
  readonly runes: readonly RuneId[];
  readonly runeBonuses: RuneBonuses;
  readonly rerolls: number;
  readonly draft: DraftState | null;
  readonly rewardChoices: readonly RewardChoice[];
  readonly stats: SimStats;
}
