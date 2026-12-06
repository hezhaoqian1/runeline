import { describe, expect, it } from 'vitest';
import {
  ENEMY_DEFS,
  RunelineSim,
  type EnemyState,
  type SimSnapshot,
  type UltPreview,
} from '../../src/sim';
import {
  classifyUltVisualUrgency,
  evaluateBossInterruptReserve,
  formatUltDamageMult,
  formatUltReticleDisplay,
  pickSpotlightUltSlot,
  shouldHoldUltForBossReserve,
  summarizeComboAndResonanceWindow,
  type LiveCrossfireVerdict,
  type LiveUltTactics,
} from '../../src/ui/tacticalFeedback';

function makePreview(overrides: Partial<UltPreview> & { slotIndex: number }): UltPreview {
  return {
    heroId: 'jinge',
    x: 420,
    y: 260,
    radius: 120,
    hitCount: 3,
    effectiveHitCount: 3,
    comboCount: 0,
    maxDangerRatio: 0.38,
    grade: 'good',
    damageMult: 1.0,
    refundEnergy: 0,
    label: '常规施放',
    ...overrides,
  };
}

function makeBossEnemy(overrides: Partial<EnemyState> = {}): EnemyState {
  return {
    id: 501,
    type: 'boss_w5_rocklord',
    x: 360,
    y: 220,
    angle: 0,
    progress: 180,
    dangerRatio: 0.25,
    hp: 2000,
    maxHp: 2000,
    shield: 400,
    maxShield: 400,
    speed: 45,
    armor: 35,
    effectiveArmor: 35,
    leakDamage: 4,
    radius: 22,
    isFlying: false,
    isStealth: false,
    revealedTimer: 0,
    isElite: false,
    isBoss: true,
    hasteTimer: 0,
    bossTelegraphTimer: 0,
    bossSkillName: ENEMY_DEFS.boss_w5_rocklord.bossSkillName ?? '石甲震山',
    slowRatio: 0,
    slowTimer: 0,
    freezeTimer: 0,
    burnDps: 0,
    burnTimer: 0,
    armorBreakTimer: 0,
    vulnRatio: 0,
    vulnTimer: 0,
    ultSetupTimer: 0,
    ...overrides,
  };
}

const NO_CF: LiveCrossfireVerdict = {
  state: 'none',
  willClearOpenWindow: false,
  chizhuWindowExpired: false,
  lastHeroId: null,
  liveRefundEnergy: 0,
};

function makeTactics(overrides: Partial<LiveUltTactics> = {}): LiveUltTactics {
  return {
    willInterruptBoss: false,
    willBreakCharge: false,
    willHitBanner: false,
    isComboPayoff: false,
    isSetupPrime: false,
    isChigangDoubleShield: false,
    shieldedHits: 0,
    refundEnergy: 0,
    hasExecWindowMut: false,
    execHits: 0,
    shellHits: 0,
    hasGateCrescendoMut: false,
    gateInnerHits: 0,
    gateInnerShieldedHits: 0,
    gateOuterHits: 0,
    gateMidHits: 0,
    hasCrossfireMut: false,
    crossfire: NO_CF,
    willTriggerAftershock: false,
    ...overrides,
  };
}

describe('M18-18B2: Real manual ult timing UX (Boss reserve, setup/resonance clarity, cross-surface urgency)', () => {
  it('evaluates Boss interrupt reserve (none/safe/tight/empty/telegraphing/Twin Boss) and hold rules accurately', () => {
    const sim = new RunelineSim(181821, {
      mapId: 'qingya_trail',
      difficulty: 'ink_tribulation',
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
    });
    const base = sim.getSnapshot();

    // Prep / no Boss -> 'none'
    expect(evaluateBossInterruptReserve(base).status).toBe('none');

    const boss1 = makeBossEnemy({ id: 501, type: 'boss_w5_rocklord', hp: 1800, maxHp: 2000 });
    const boss2 = makeBossEnemy({
      id: 502,
      type: 'boss_w20_healer_king',
      hp: 1680,
      maxHp: 2000,
      bossSkillName: '墨莲回春',
    });

    // 1 Boss + 1 ready hero -> 'tight' (1/1)
    const tightSnap: SimSnapshot = {
      ...base,
      phase: 'wave',
      enemies: [boss1],
      heroes: base.heroes.map((h, idx) =>
        idx === 0 ? { ...h, energy: 100, maxEnergy: 100, maxOvercharge: 140 } : { ...h, energy: 40 },
      ),
    };
    const tightRes = evaluateBossInterruptReserve(tightSnap, boss1.id);
    expect(tightRes.status).toBe('tight');
    expect(tightRes.readyCount).toBe(1);
    expect(tightRes.neededReserve).toBe(1);
    expect(tightRes.chipLabel).toContain('⚠留招 1/1');

    // Hold rules on tight reserve:
    const goodPreview = makePreview({ slotIndex: 0, grade: 'good', hitCount: 3 });
    expect(
      shouldHoldUltForBossReserve(
        tightRes,
        { energy: 100, maxOvercharge: 140 },
        goodPreview,
        makeTactics(),
        { anyLeakDanger: false },
      ),
    ).toBe(true);
    // Must NOT hold on perfect, leak danger, Boss interrupt, charge shatter, ultConflict, or at overcharge cap
    expect(
      shouldHoldUltForBossReserve(
        tightRes,
        { energy: 100, maxOvercharge: 140 },
        { ...goodPreview, grade: 'perfect' },
        makeTactics(),
        { anyLeakDanger: false },
      ),
    ).toBe(false);
    expect(
      shouldHoldUltForBossReserve(
        tightRes,
        { energy: 100, maxOvercharge: 140 },
        goodPreview,
        makeTactics(),
        { anyLeakDanger: true },
      ),
    ).toBe(false);
    expect(
      shouldHoldUltForBossReserve(
        tightRes,
        { energy: 100, maxOvercharge: 140 },
        goodPreview,
        makeTactics({ willInterruptBoss: true }),
        { anyLeakDanger: false },
      ),
    ).toBe(false);
    expect(
      shouldHoldUltForBossReserve(
        tightRes,
        { energy: 100, maxOvercharge: 140 },
        goodPreview,
        makeTactics({ willBreakCharge: true }),
        { anyLeakDanger: false },
      ),
    ).toBe(false);
    expect(
      shouldHoldUltForBossReserve(
        tightRes,
        { energy: 100, maxOvercharge: 140 },
        { ...goodPreview, ultConflict: true },
        makeTactics(),
        { anyLeakDanger: false },
      ),
    ).toBe(false);
    expect(
      shouldHoldUltForBossReserve(
        tightRes,
        { energy: 139, maxOvercharge: 140 },
        goodPreview,
        makeTactics(),
        { anyLeakDanger: false },
      ),
    ).toBe(false);

    // 1 Boss + 2 ready heroes -> 'safe' (2/1)
    const safeSnap: SimSnapshot = {
      ...tightSnap,
      heroes: base.heroes.map((h, idx) =>
        idx < 2 ? { ...h, energy: 105, maxEnergy: 100 } : { ...h, energy: 40 },
      ),
    };
    const safeRes = evaluateBossInterruptReserve(safeSnap, boss1.id);
    expect(safeRes.status).toBe('safe');
    expect(safeRes.chipLabel).toContain('🛡断技 2/1');

    // 1 Boss + 0 ready + 1 hero at 88% -> 'empty' with near-ready hotkey readout
    const emptySnap: SimSnapshot = {
      ...tightSnap,
      heroes: base.heroes.map((h, idx) =>
        idx === 2 ? { ...h, energy: 88, maxEnergy: 100 } : { ...h, energy: 30 },
      ),
    };
    const emptyRes = evaluateBossInterruptReserve(emptySnap, boss1.id);
    expect(emptyRes.status).toBe('empty');
    expect(emptyRes.nearReadyPct).toBe(88);
    expect(emptyRes.nearReadyHotkey).toBe(String(base.heroes[2]!.slotIndex + 1));
    expect(emptyRes.chipLabel).toContain('✕缺断技');
    expect(emptyRes.chipLabel).toContain('88%');

    // Twin Boss (2 live bosses) + 2 ready -> still 'tight' (2/2) with secondary Boss HP%
    const twinSnap: SimSnapshot = {
      ...safeSnap,
      enemies: [boss1, boss2],
    };
    const twinRes = evaluateBossInterruptReserve(twinSnap, boss1.id);
    expect(twinRes.status).toBe('tight');
    expect(twinRes.activeBossCount).toBe(2);
    expect(twinRes.neededReserve).toBe(2);
    expect(twinRes.secondaryBossName).toBe(ENEMY_DEFS.boss_w20_healer_king.name);
    expect(twinRes.secondaryBossHpPct).toBe(84);
    expect(twinRes.chipLabel).toContain('2/2');
    expect(twinRes.chipLabel).toContain('双王84%');

    // Twin Boss secondary backfill when primaryBossId is the 2nd boss
    const twinRes2 = evaluateBossInterruptReserve(twinSnap, boss2.id);
    expect(twinRes2.secondaryBossName).toBe(ENEMY_DEFS.boss_w5_rocklord.name);
    expect(twinRes2.secondaryBossHpPct).toBe(90);

    // Telegraphing Boss -> 'telegraphing'
    const telSnap: SimSnapshot = {
      ...tightSnap,
      enemies: [{ ...boss1, bossTelegraphTimer: 0.9 }],
    };
    expect(evaluateBossInterruptReserve(telSnap, boss1.id).status).toBe('telegraphing');
  });

  it('classifies Ascension resonance conflict causes, tracks live ultSetupTimer + chizhu cutoff, and prefers setup primers first', () => {
    const sim = new RunelineSim(181822, {
      mapId: 'star_summit',
      difficulty: 'abyss_seal',
      starterHeroes: ['bingzhang', 'yanzhui', 'chizhu'],
    });
    const base = sim.getSnapshot();
    const primedBoss = makeBossEnemy({ ultSetupTimer: 0.24 });

    // 1) Under active ultResonanceTimer:
    // - slot 0 (bingzhang, frost control) with comboCount 3 + ultConflict -> 'control_not_exempt'
    // - slot 1 (yanzhui, non-control) with comboCount 2, effectiveHitCount === hitCount, ultConflict -> 'quota_spent'
    // - slot 2 (chizhu, non-control) with ultConflict: false -> listed in exemptHotkeys
    const resSnap: SimSnapshot = {
      ...base,
      phase: 'wave',
      ultResonanceTimer: 1.8,
      enemies: [primedBoss],
      heroes: base.heroes.map((h) => ({ ...h, energy: 100, maxEnergy: 100 })),
    };
    const previews: (UltPreview | null)[] = Array(8).fill(null);
    previews[base.heroes[0]!.slotIndex] = makePreview({
      slotIndex: base.heroes[0]!.slotIndex,
      heroId: 'bingzhang',
      grade: 'good',
      hitCount: 3,
      effectiveHitCount: 3,
      comboCount: 3,
      ultConflict: true,
    });
    previews[base.heroes[1]!.slotIndex] = makePreview({
      slotIndex: base.heroes[1]!.slotIndex,
      heroId: 'yanzhui',
      grade: 'good',
      hitCount: 3,
      effectiveHitCount: 3,
      comboCount: 2,
      ultConflict: true,
    });
    previews[base.heroes[2]!.slotIndex] = makePreview({
      slotIndex: base.heroes[2]!.slotIndex,
      heroId: 'chizhu',
      grade: 'perfect',
      hitCount: 4,
      effectiveHitCount: 4,
      comboCount: 3,
      ultConflict: false,
    });

    const summary = summarizeComboAndResonanceWindow(resSnap, previews);
    expect(summary.resonanceActive).toBe(true);
    expect(summary.maxSetupTimer).toBeCloseTo(0.24, 4);
    expect(summary.primedCount).toBe(1);
    expect(summary.hasPrimedBoss).toBe(true);
    expect(summary.chizhuSetupExpiring).toBe(true);
    expect(summary.conflictCauseBySlot[base.heroes[0]!.slotIndex]).toBe('control_not_exempt');
    expect(summary.conflictCauseBySlot[base.heroes[1]!.slotIndex]).toBe('quota_spent');
    expect(summary.conflictCauseBySlot[base.heroes[2]!.slotIndex]).toBe('none');
    expect(summary.exemptHotkeys.length).toBe(1);
    expect(summary.resonanceSubtitle).toContain('免冲可放');

    // [P1-1 regression] Map-wide primed Boss far away from preview reticle (comboCount === 0)
    // MUST NOT falsely classify as 'quota_spent' or 'control_not_exempt' or flip resonanceSubtitle
    const farBossSnap: SimSnapshot = {
      ...resSnap,
      enemies: [makeBossEnemy({ x: 980, y: 520, ultSetupTimer: 3.0 })],
    };
    const farPreviews: (UltPreview | null)[] = Array(8).fill(null);
    farPreviews[base.heroes[0]!.slotIndex] = makePreview({
      slotIndex: base.heroes[0]!.slotIndex,
      heroId: 'bingzhang',
      x: 200,
      y: 200,
      radius: 100,
      grade: 'good',
      hitCount: 2,
      effectiveHitCount: 2,
      comboCount: 0,
      ultConflict: true,
    });
    farPreviews[base.heroes[1]!.slotIndex] = makePreview({
      slotIndex: base.heroes[1]!.slotIndex,
      heroId: 'yanzhui',
      x: 200,
      y: 200,
      radius: 100,
      grade: 'good',
      hitCount: 2,
      effectiveHitCount: 2,
      comboCount: 0,
      ultConflict: true,
    });
    const farSummary = summarizeComboAndResonanceWindow(farBossSnap, farPreviews);
    expect(farSummary.conflictCauseBySlot[base.heroes[0]!.slotIndex]).toBe('needs_setup_or_wait');
    expect(farSummary.conflictCauseBySlot[base.heroes[1]!.slotIndex]).toBe('needs_setup_or_wait');
    expect(farSummary.resonanceSubtitle).toBe('仅连招 / 首领断技免冲突');

    // Mixed summons (effectiveHitCount < hitCount, comboCount === 2, no primed Boss) -> 'summon_or_quota'
    const summonSnap: SimSnapshot = {
      ...resSnap,
      enemies: [{ ...primedBoss, isBoss: false, type: 'ink_runner', ultSetupTimer: 2.0 }],
    };
    const summonPreviews: (UltPreview | null)[] = Array(8).fill(null);
    summonPreviews[base.heroes[1]!.slotIndex] = makePreview({
      slotIndex: base.heroes[1]!.slotIndex,
      heroId: 'yanzhui',
      grade: 'good',
      hitCount: 3,
      effectiveHitCount: 2.0,
      comboCount: 2,
      ultConflict: true,
    });
    const summonSummary = summarizeComboAndResonanceWindow(summonSnap, summonPreviews);
    expect(summonSummary.conflictCauseBySlot[base.heroes[1]!.slotIndex]).toBe('summon_or_quota');

    // 2) Setup -> Payoff sequencing when maxSetupTimer === 0:
    // Slot 0 = non-setup burst (xingren, perfect ×4), Slot 1 = setup primer (jinge, perfect ×4)
    const noSetupSnap: SimSnapshot = {
      ...base,
      phase: 'wave',
      ultResonanceTimer: 0,
      enemies: [{ ...primedBoss, ultSetupTimer: 0 }],
    };
    const tiePreviews: (UltPreview | null)[] = [
      makePreview({ slotIndex: 0, heroId: 'xingren', grade: 'perfect', hitCount: 4, comboCount: 0 }),
      makePreview({ slotIndex: 1, heroId: 'jinge', grade: 'perfect', hitCount: 4, comboCount: 0 }),
    ];
    const seqSummary = summarizeComboAndResonanceWindow(noSetupSnap, tiePreviews);
    expect(seqSummary.recommendedPrimerSlot).toBe(1);
    // pickSpotlightUltSlot breaks equal-hitCount non-combo perfect ties in favor of setup primer (slot 1 over slot 0)
    expect(pickSpotlightUltSlot(tiePreviews, null)).toBe(1);
    // Synthetic hitCount: 0 primer must NOT be selected over empty bestPerfectHits
    expect(
      pickSpotlightUltSlot(
        [makePreview({ slotIndex: 0, heroId: 'jinge', grade: 'perfect', hitCount: 0, comboCount: 0 })],
        null,
      ),
    ).toBe(-1);

    // 3) pickSpotlightUltSlot demotes reserved non-perfect setup slots below unreserved setup slots
    const setupBoth: (UltPreview | null)[] = [
      makePreview({ slotIndex: 0, heroId: 'jinge', grade: 'good', hitCount: 5, comboCount: 0 }),
      makePreview({ slotIndex: 1, heroId: 'linyan', grade: 'good', hitCount: 3, comboCount: 0 }),
    ];
    expect(
      pickSpotlightUltSlot(setupBoth, null, undefined, null, {
        reservedSlots: [true, false],
      }),
    ).toBe(1);
  });

  it('unifies cross-surface urgency tiers, ring colors, summary marks, damageMult, and reticle formatting', () => {
    const palHex = 0xc5422c;

    // 1) formatUltDamageMult boundaries
    expect(formatUltDamageMult(1.64)).toBe('1.6×');
    expect(formatUltDamageMult(0.62)).toBe('0.6×');
    expect(formatUltDamageMult(1.0)).toBe('');
    expect(formatUltDamageMult(1.2)).toBe('');
    expect(formatUltDamageMult(undefined)).toBe('');

    // 2) mut_crossfire_tempo non-perfect tax (no open window) -> warn_hold with -15% & caution hex
    const cfTaxTactics = makeTactics({
      hasCrossfireMut: true,
      crossfire: {
        state: 'break',
        willClearOpenWindow: false,
        chizhuWindowExpired: false,
        lastHeroId: null,
        liveRefundEnergy: 0,
      },
    });
    const cfTaxUrg = classifyUltVisualUrgency(
      makePreview({ slotIndex: 0, grade: 'good', damageMult: 0.85 }),
      cfTaxTactics,
      palHex,
    );
    expect(cfTaxUrg.tier).toBe('warn_hold');
    expect(cfTaxUrg.isHold).toBe(true);
    expect(cfTaxUrg.summaryMark).toContain('-15%');
    expect(cfTaxUrg.ringColorHex).not.toBe(palHex);
    expect(cfTaxUrg.multLabel).toBe('0.8×');

    // 3) perfect + isGateOuterWarn -> keeps -20% in summaryMark
    const outerGateTactics = makeTactics({
      hasGateCrescendoMut: true,
      gateOuterHits: 4,
      gateInnerHits: 0,
      gateMidHits: 0,
    });
    const perfectOuterUrg = classifyUltVisualUrgency(
      makePreview({ slotIndex: 0, grade: 'perfect', damageMult: 1.3 }),
      outerGateTactics,
      palHex,
    );
    expect(perfectOuterUrg.tier).toBe('perfect');
    expect(perfectOuterUrg.summaryMark).toContain('-20%');
    expect(perfectOuterUrg.multLabel).toBe('1.3×');

    // Non-perfect outer gate -> warn_hold with muted amber hex (NOT raw palHex)
    const goodOuterUrg = classifyUltVisualUrgency(
      makePreview({ slotIndex: 0, grade: 'good', damageMult: 0.8 }),
      outerGateTactics,
      palHex,
    );
    expect(goodOuterUrg.tier).toBe('warn_hold');
    expect(goodOuterUrg.isHold).toBe(true);
    expect(goodOuterUrg.ringColorHex).toBe(0xa67424);

    // 4) refresh_same -> summaryMark includes 续窗
    const refreshTactics = makeTactics({
      hasCrossfireMut: true,
      crossfire: {
        state: 'refresh_same',
        willClearOpenWindow: false,
        chizhuWindowExpired: false,
        lastHeroId: 'jinge',
        liveRefundEnergy: 0,
      },
    });
    const refreshUrg = classifyUltVisualUrgency(
      makePreview({ slotIndex: 0, grade: 'perfect', damageMult: 1.5 }),
      refreshTactics,
      palHex,
    );
    expect(refreshUrg.summaryMark).toContain('续窗');

    // 5) Exec / GateInner payoff -> vermilion-gold hex
    const execTactics = makeTactics({ hasExecWindowMut: true, execHits: 3 });
    const execUrg = classifyUltVisualUrgency(
      makePreview({ slotIndex: 0, grade: 'perfect', damageMult: 1.9 }),
      execTactics,
      palHex,
    );
    expect(execUrg.tier).toBe('perfect_payoff');
    expect(execUrg.ringColorHex).toBe(0xd95f18);
    expect(execUrg.isHold).toBe(false);

    // 6) formatUltReticleDisplay surfaces reserve hold, primer, resonance wait timer, and damageMult
    const reserveDisp = formatUltReticleDisplay({
      hotkeyLabel: '1',
      heroName: '金戈',
      palCss: '#a46c12',
      preview: { grade: 'good', hitCount: 3, maxDangerRatio: 0.3, ultConflict: false, damageMult: 1.0 },
      tactics: makeTactics(),
      crossfire: NO_CF,
      rawOcAmpPct: 0,
      lostOc: 0,
      mirrorShare: null,
      isBossReserveHold: true,
    });
    expect(reserveDisp.labelText).toContain('🛡留招断技');

    const conflictDisp = formatUltReticleDisplay({
      hotkeyLabel: '2',
      heroName: '焰锥',
      palCss: '#c5422c',
      preview: { grade: 'good', hitCount: 4, maxDangerRatio: 0.4, ultConflict: true, damageMult: 0.55 },
      tactics: makeTactics(),
      crossfire: NO_CF,
      rawOcAmpPct: 0,
      lostOc: 0,
      mirrorShare: null,
      resonanceTimer: 1.72,
    });
    expect(conflictDisp.labelText).toContain('等1.8s');
    expect(conflictDisp.labelText).toContain('0.6×');

    // [P1-3 regression] liveCrossfire overrides stale cached tactics.crossfire
    const staleRelayTactics = makeTactics({
      hasCrossfireMut: true,
      crossfire: {
        state: 'relay',
        willClearOpenWindow: false,
        chizhuWindowExpired: false,
        lastHeroId: 'qingsuo',
        liveRefundEnergy: 10,
      },
    });
    const expiredLiveCf: LiveCrossfireVerdict = {
      state: 'break',
      willClearOpenWindow: false,
      chizhuWindowExpired: false,
      lastHeroId: null,
      liveRefundEnergy: 0,
    };
    const overriddenUrg = classifyUltVisualUrgency(
      makePreview({ slotIndex: 0, grade: 'good', damageMult: 0.85 }),
      staleRelayTactics,
      palHex,
      { liveCrossfire: expiredLiveCf },
    );
    expect(overriddenUrg.tier).toBe('warn_hold');
    expect(overriddenUrg.isHold).toBe(true);
    expect(overriddenUrg.summaryMark).toContain('-15%');

    const primerDisp = formatUltReticleDisplay({
      hotkeyLabel: '1',
      heroName: '金戈',
      palCss: '#a46c12',
      preview: { grade: 'perfect', hitCount: 4, maxDangerRatio: 0.4, ultConflict: false, damageMult: 1.62 },
      tactics: makeTactics(),
      crossfire: NO_CF,
      rawOcAmpPct: 0,
      lostOc: 0,
      mirrorShare: null,
      isRecommendedPrimer: true,
    });
    expect(primerDisp.labelText).toContain('①起手绝机');
    expect(primerDisp.labelText).toContain('1.6×');

    // Recommended primer in outer gate zone preserves (-20%) warning on both reticle and urgency summary
    const outerPrimerUrg = classifyUltVisualUrgency(
      makePreview({ slotIndex: 0, grade: 'good', damageMult: 0.8 }),
      makeTactics({ isSetupPrime: true, hasGateCrescendoMut: true, gateOuterHits: 4 }),
      palHex,
      { isRecommendedPrimer: true },
    );
    expect(outerPrimerUrg.summaryMark).toBe('①起手(-20%)');
    const outerPrimerDisp = formatUltReticleDisplay({
      hotkeyLabel: '2',
      heroName: '金戈',
      palCss: '#a46c12',
      preview: { grade: 'good', hitCount: 6, maxDangerRatio: 0.2, ultConflict: false, damageMult: 0.8 },
      tactics: makeTactics({ isSetupPrime: true, hasGateCrescendoMut: true, gateOuterHits: 6 }),
      crossfire: NO_CF,
      rawOcAmpPct: 0,
      lostOc: 0,
      mirrorShare: null,
      isRecommendedPrimer: true,
    });
    expect(outerPrimerDisp.labelText).toContain('①先手(-20%)');
    expect(outerPrimerDisp.labelText).toContain('0.8×');
  });
});
