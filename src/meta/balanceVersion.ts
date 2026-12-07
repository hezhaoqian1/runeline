/**
 * Deterministic combat balance version stamped into replay share codes (`RL2-`),
 * replay JSON bundles, and saved local run records.
 *
 * History (ONLY incremented when existing replays can actually diverge!):
 * - v1 (LEGACY_BALANCE_VERSION): M0–M14-3 pre-Block-1 baseline (any legacy code/record without an explicit tag).
 * - v2: Block 1 balance tuning (9520347 / 14dd5e4 — Flame/Shield/Frost synergies, Boss ult timing, W13-30 tuning).
 * - v3: Block 2B balance tuning (084ab60 — Ascension frost control-chain resonance fix,
 *   Shield/Flame/Blade/Star retuning & setup-gated shield melt).
 * - v4: 20-hero post-roster tuning (8a6e9be — qingsuo/chigang/xueya/moxiao
 *   numbers & canSetup pre-burning ult payoff; 16 original heroes untouched).
 * - v5: Block 5 two new mountain-spirit enemies (21ad7b0 — banner_spirit &
 *   horn_charger integrated into W12-29 campaign waves & endless wave pool).
 * - v6: Audit fix pass (cd3af7b — yanzhui burn detonation non-direct-hit fix,
 *   Block 7 mutator rebalance, banner_spirit 0.18->0.14 shield & rune_burn_catalyst +9% tuning).
 * - v7: Block 8 four Ascension map-signature leylines (57130cc —
 *   leyline_tri_balance / leyline_spring_echo / leyline_highland_pierce / leyline_spiral_vortex
 *   on tier >= 2 non-puzzle runs; Normal & all 12 puzzles unchanged).
 * - v8: Tier-3 abyss_seal balance calibration (a128eb7 —
 *   abyss_seal HP/armor/perfectUltBonusMult/veiled/deathward tuning & pz_06/pz_12 hpScale parity;
 *   Normal, Ink Tribulation, and the other 10 puzzles unchanged).
 * - v9: Block 10 Endless mode deepening (4cfb7f2 —
 *   2 new Endless affixes banner_vanguard/resonance_flux, 2 new Endless pacts pact_dual_echo/pact_blood_forge,
 *   W31+ scaling 1.19->1.135 & W50+ staggered Twin-Boss waves; W1-30 campaign & all 12 puzzles unchanged).
 * - v10: Strict 4-axis audit fix pass — unified 焰(4)/mut_chain_detonation
 *   single 16/tick budget & anti-double-Gen0 state machine, dynamic overcharge post-cast refund headroom,
 *   mut_execution_window/mut_bastion_fervor & Normal early-ult timing parity, single-target overkill
 *   75px retarget, 影(6) Boss <=30% HP payoff, and Map #5 abyss_seal bridge shield calibration (0.14->0.08).
 * - v11: Strict 4-axis audit R5 fix pass —
 *   triggerDualEchoAftershock keys off pre-shatter direct ult damage (no 2.0x-4.63x shield-shatter or
 *   collateral death-explosion double-dip), interruptBossTelegraph routes caster interrupt energy through
 *   capped applyPostCastRefund (<100) with once-per-cast team energy, leyline_mirror_tide preserves its
 *   +4 cross-bank cap delta under 星(4)/ally-chargers, leading-style hasArmored requires heavy armor (>=40)
 *   / elite / boss & >=2 hits at 0.58 danger (0.78 clutch save kept), and early/ultConflict casts forfeit
 *   overcharge amp & retained overcharge energy.
 * - v12: Strict 4-axis audit R6 fix pass —
 *   yanzhui ult burn detonation normalizes baked Ascension ultBurnTimingScale (no evalRes.damageMult^2
 *   quadratic double-dip), excludes detonation from Dual Echo & mut_ascendant_stars ult direct-hit bonus,
 *   caps detonation burn timer (4.5s) & pact_ember_frenzy duration (+105% / excluded once maxBaseHp<=5),
 *   fixes 霜(4) mid-flight splash 60%->100% phantom damage bug, disables re-arming aura zone canSetup once
 *   consumed by a combo payoff ult, adds frost-control solo-Boss/elite 0.78 clutch-save 破阵绝机 window,
 *   and caps pact_blood_forge Twin-Boss heal/energy per cast.
 * - v13: Strict 4-axis audit R7 fix pass —
 *   routes Endless spirit_surge (+3/kill) through grantCappedKillEnergy (enforcing 10/1.5s & <100 post-cast
 *   anti-loop ceiling), tracks chizhu reservedResonanceCombo so detonateFireUlt observes mid-fuse
 *   ultResonanceComboUsed (forbidding 2 combo-exempt ults in one Ascension window), and tracks
 *   ultSetupSourceZoneId on enemies so knockback payoff ults cannot re-arm the exact same aura seal.
 * - v14 (CURRENT_BALANCE_VERSION): Block 35 Map #2 youjian_ravine Ascension leyline (leyline_spring_echo)
 *   calibration — direct hits against controlled/setup-marked enemies gain +30% shield shatter (1.30x,
 *   excluded from Dual Echo/Aftershock Pulse base dmg) and +4% ravine wind speed now exempts Bosses
 *   (!def.isBoss). Version-gated inside RunelineSim so v13 and older replays/saves reproduce bit-identically.
 *
 * Bumping policy:
 * - DO increment (+1) when changes alter existing deterministic replays: existing hero/rune/synergy/enemy/boss
 *   numbers or combat formulas, existing wave spawn tables (e.g. inserting new enemies into W1-30), or appending
 *   new endless pacts (endless W36+ shuffles `ALL_ENDLESS_PACT_IDS` directly without a pinned pact pool).
 * - DO NOT increment for purely additive content that preserves all prior replays bit-identically: appending new
 *   heroes, new runes, or new weekly mutators (all game modes explicitly pin `unlockedHeroes`, `unlockedRunes`,
 *   and `weeklyMutators` in `replay.options` / `RL2-v3` bitmasks), or UI/render/audio/meta changes.
 */
export const LEGACY_BALANCE_VERSION = 1;
export const CURRENT_BALANCE_VERSION = 14;
export const MAX_BALANCE_VERSION = 65535;

export type BalanceVersionRelation = 'match' | 'older' | 'newer';

export function isValidBalanceVersion(v: unknown): v is number {
  return (
    typeof v === 'number' &&
    Number.isInteger(v) &&
    v >= 1 &&
    v <= MAX_BALANCE_VERSION
  );
}

export function resolveBalanceVersion(v?: number): number {
  return isValidBalanceVersion(v) ? v : LEGACY_BALANCE_VERSION;
}

export function compareBalanceVersion(
  replayVersion?: number,
  currentVersion = CURRENT_BALANCE_VERSION,
): BalanceVersionRelation {
  const resolved = resolveBalanceVersion(replayVersion);
  if (resolved === currentVersion) return 'match';
  return resolved < currentVersion ? 'older' : 'newer';
}

export function formatBalanceVersionNotice(
  replayVersion?: number,
  currentVersion = CURRENT_BALANCE_VERSION,
): string | null {
  const resolved = resolveBalanceVersion(replayVersion);
  if (resolved === currentVersion) return null;
  if (resolved < currentVersion) {
    return `此回放来自旧版本，结果可能不同（平衡 v${resolved} → 当前 v${currentVersion}）`;
  }
  return `此回放来自更新版本，结果可能不同（平衡 v${resolved} ≠ 当前 v${currentVersion}）`;
}

export function formatImportedReplayVersionSuffix(
  replayBalanceVersion: number,
  verify: {
    readonly ok: boolean;
    readonly hashMatched?: boolean;
    readonly totalWaves: number;
    readonly stateHash: string;
  },
  currentVersion = CURRENT_BALANCE_VERSION,
): string {
  const resolved = resolveBalanceVersion(replayBalanceVersion);
  const versionNotice = formatBalanceVersionNotice(resolved, currentVersion);
  if (!versionNotice) return '';
  if (verify.ok && verify.hashMatched === true) {
    return ` · ✓ 兼容一致 (v${resolved})`;
  }
  if (verify.totalWaves > 0 && verify.stateHash.length > 0) {
    return ` · ⚠ ${versionNotice}`;
  }
  return '';
}
