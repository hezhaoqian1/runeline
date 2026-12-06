import { describe, expect, it } from 'vitest';
import { getMapDef, RunelineSim, type RewardChoice, type UltPreview } from '../../src/sim';
import { buildPrepWaveIntelCacheKey } from '../../src/ui/hud';
import { computeRewardImpact, formatRewardCardDisplay } from '../../src/ui/rewardPreview';
import {
  buildPrepWaveIntel,
  formatUltReticleDisplay,
  pickSpotlightUltSlot,
  type LiveCrossfireVerdict,
  type LiveUltTactics,
} from '../../src/ui/tacticalFeedback';

function makePreview(partial: Partial<UltPreview> & { slotIndex: number }): UltPreview {
  return {
    heroId: 'jinge',
    x: 400,
    y: 300,
    radius: 130,
    hitCount: 3,
    comboCount: 0,
    maxDangerRatio: 0.5,
    grade: 'good',
    damageMult: 1.0,
    refundEnergy: 0,
    willInterruptBoss: false,
    ultConflict: false,
    crossfireRelay: false,
    label: '常规',
    ...partial,
  };
}

function makeTactics(partial: Partial<LiveUltTactics> = {}): LiveUltTactics {
  const inactiveCf: LiveCrossfireVerdict = {
    state: 'none',
    willClearOpenWindow: false,
    chizhuWindowExpired: false,
    lastHeroId: null,
    liveRefundEnergy: 0,
  };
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
    crossfire: inactiveCf,
    willTriggerAftershock: false,
    ...partial,
  };
}

describe('Round-9 4-Axis Quality Audit UI/Timing Regressions', () => {
  it('[R9 P1-1] mut_gate_crescendo reticle preserves 等聚怪·早放降伤 (and red oc-loss) on early ults instead of masking with ⚠前段-20%', () => {
    const cf: LiveCrossfireVerdict = {
      state: 'none',
      willClearOpenWindow: false,
      chizhuWindowExpired: false,
      lastHeroId: null,
      liveRefundEnergy: 0,
    };
    const earlyOuter = formatUltReticleDisplay({
      hotkeyLabel: '2',
      heroName: '金戈',
      palCss: '#a46c12',
      preview: makePreview({ slotIndex: 1, heroId: 'jinge', hitCount: 1, grade: 'early', maxDangerRatio: 0.2 }),
      tactics: makeTactics({ hasGateCrescendoMut: true, gateOuterHits: 1 }),
      crossfire: cf,
      rawOcAmpPct: 16,
      lostOc: 20,
      mirrorShare: null,
    });
    expect(earlyOuter.isGateOuterWarn).toBe(false);
    expect(earlyOuter.labelText).toContain('等聚怪(现×1)·早放降伤');
    expect(earlyOuter.labelText).toContain('⚠失+20蓄势能(+16%伤)');
    expect(earlyOuter.labelText).not.toContain('⚠前段-20%');
    expect(earlyOuter.labelColor).toBe('#9e2d1b');

    // Non-early ('good') outer ult still surfaces ⚠前段-20%
    const goodOuter = formatUltReticleDisplay({
      hotkeyLabel: '2',
      heroName: '金戈',
      palCss: '#a46c12',
      preview: makePreview({ slotIndex: 1, heroId: 'jinge', hitCount: 3, grade: 'good', maxDangerRatio: 0.3 }),
      tactics: makeTactics({ hasGateCrescendoMut: true, gateOuterHits: 3 }),
      crossfire: cf,
      rawOcAmpPct: 0,
      lostOc: 0,
      mirrorShare: null,
    });
    expect(goodOuter.isGateOuterWarn).toBe(true);
    expect(goodOuter.labelText).toContain('⚠前段-20% ×3');
  });

  it('[R9 P1-2] pickSpotlightUltSlot demotes window-breaking non-perfect charge-shatter below clean crossfire relay / combo perfect', () => {
    const chargerXY = [410, 300];
    // Slot 0: non-perfect ('good') charge-breaker jinge — casting now BREAKS open 4.5s crossfire window (-15%)
    const breakingCharge = makePreview({
      slotIndex: 0,
      heroId: 'jinge',
      x: 400,
      y: 300,
      radius: 130,
      hitCount: 3,
      grade: 'good',
    });
    // Slot 1: clean perfect crossfire relay hero xingren (different from lastHeroId='qingsuo')
    const cleanRelay = makePreview({
      slotIndex: 1,
      heroId: 'xingren',
      x: 520,
      y: 300,
      radius: 140,
      hitCount: 4,
      grade: 'perfect',
      crossfireRelay: true,
    });
    const previews: (UltPreview | null)[] = [breakingCharge, cleanRelay, null, null, null, null, null, null];

    // With an open crossfire window, spotlight MUST prefer clean crossfire relay (slot 1) over window-breaking non-perfect charge shatter (slot 0)
    expect(
      pickSpotlightUltSlot(previews, null, chargerXY, {
        windowTimer: 3.0,
        lastHeroId: 'qingsuo',
      }),
    ).toBe(1);

    // Conversely, a PERFECT charge-shatter ult still beats regular crossfire relay (both breaks charge AND triggers relay!)
    const perfectCharge = makePreview({
      ...breakingCharge,
      grade: 'perfect',
    });
    expect(
      pickSpotlightUltSlot([perfectCharge, cleanRelay, null, null, null, null, null, null], null, chargerXY, {
        windowTimer: 3.0,
        lastHeroId: 'qingsuo',
      }),
    ).toBe(0);

    // When NO crossfire window is open, non-perfect charge-shatter still spotlights ahead of regular non-combo perfect
    expect(
      pickSpotlightUltSlot(previews, null, chargerXY, {
        windowTimer: 0,
        lastHeroId: null,
      }),
    ).toBe(0);
  });

  it('[R9 P1-2 & P2-3] reticle exposes 断交锋窗(-15%) on non-perfect charge-shatter, preserves 等聚怪 on early break, and flags dual-mutator -15% tax', () => {
    const openBreakCf: LiveCrossfireVerdict = {
      state: 'break',
      willClearOpenWindow: true,
      chizhuWindowExpired: false,
      lastHeroId: 'qingsuo',
      liveRefundEnergy: 0,
    };
    const chargeBreakDisp = formatUltReticleDisplay({
      hotkeyLabel: '1',
      heroName: '金戈',
      palCss: '#a46c12',
      preview: makePreview({ slotIndex: 0, heroId: 'jinge', hitCount: 2, grade: 'good' }),
      tactics: makeTactics({ willBreakCharge: true, hasCrossfireMut: true, crossfire: openBreakCf }),
      crossfire: openBreakCf,
      rawOcAmpPct: 0,
      lostOc: 0,
      mirrorShare: null,
    });
    expect(chargeBreakDisp.labelText).toContain('⚡断冲 ×2');
    expect(chargeBreakDisp.labelText).toContain('断交锋窗(-15%)');
    expect(chargeBreakDisp.labelColor).toBe('#9e2d1b');

    const earlyBreakDisp = formatUltReticleDisplay({
      hotkeyLabel: '6',
      heroName: '星刃',
      palCss: '#a46c12',
      preview: makePreview({ slotIndex: 5, heroId: 'xingren', hitCount: 1, grade: 'early' }),
      tactics: makeTactics({ hasCrossfireMut: true, crossfire: openBreakCf }),
      crossfire: openBreakCf,
      rawOcAmpPct: 0,
      lostOc: 0,
      mirrorShare: null,
    });
    expect(earlyBreakDisp.labelText).toContain('⚠等聚怪·断窗(-15%) ×1');

    // Dual-mutator (mut_crossfire_tempo + mut_gate_crescendo), no open window, 'good' inner ult notes 非绝机-15%
    const closedTaxCf: LiveCrossfireVerdict = {
      state: 'break',
      willClearOpenWindow: false,
      chizhuWindowExpired: false,
      lastHeroId: null,
      liveRefundEnergy: 0,
    };
    const dualGoodDisp = formatUltReticleDisplay({
      hotkeyLabel: '6',
      heroName: '星刃',
      palCss: '#a46c12',
      preview: makePreview({ slotIndex: 5, heroId: 'xingren', hitCount: 3, grade: 'good' }),
      tactics: makeTactics({
        hasGateCrescendoMut: true,
        gateInnerHits: 3,
        hasCrossfireMut: true,
        crossfire: closedTaxCf,
      }),
      crossfire: closedTaxCf,
      rawOcAmpPct: 0,
      lostOc: 0,
      mirrorShare: null,
    });
    expect(dualGoodDisp.labelText).toContain('⚔临关+20% ×3');
    expect(dualGoodDisp.labelText).toContain('非绝机-15%');
  });

  it('[R9 P1-3] buildPrepWaveIntelCacheKey invalidates when repositioning between same-terrain slots under mut_gate_crescendo', () => {
    const sim = new RunelineSim(90903, {
      mapId: 'youjian_ravine',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['xuanpan'],
      weeklyMutators: ['mut_gate_crescendo'],
    });
    // youjian_ravine slots #2 (idx 1) and #6 (idx 5) are BOTH 'choke': #2 is outer <42%, #6 is inner >=60%
    const snapInit = sim.getSnapshot();
    const curSlot = snapInit.heroes[0]!.slotIndex;
    if (curSlot !== 1) {
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: curSlot, toSlot: 1 })).toBe(true);
    }
    const outerSnap = sim.getSnapshot();
    expect(outerSnap.heroes[0]!.terrain).toBe('choke');
    expect(buildPrepWaveIntel(outerSnap)?.readinessHint).toContain('前段<42%');
    const outerKey = buildPrepWaveIntelCacheKey(outerSnap);

    // Move xuanpan to same-terrain choke slot #6 (idx 5, inner >=60%)
    expect(sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 5 })).toBe(true);
    const innerSnap = sim.getSnapshot();
    expect(innerSnap.heroes[0]!.terrain).toBe('choke');
    expect(buildPrepWaveIntel(innerSnap)?.readinessHint).not.toContain('仅覆前段<42%');
    const innerKey = buildPrepWaveIntelCacheKey(innerSnap);

    expect(innerKey).not.toBe(outerKey);
    expect(outerKey).toContain('youjian_ravine');
    expect(outerKey).toContain('1:xuanpan@c:');
    expect(innerKey).toContain('5:xuanpan@c:');
  });

  it('[R9 P2-2] formatRewardCardDisplay stamps ⚠ 绝配已满 (not ⚠ 同名凑星) on an unowned hero when ideal terrain is saturated', () => {
    const sim = new RunelineSim(90901, {
      mapId: 'youjian_ravine',
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'xingren'],
    });
    // Move both highland-ideal heroes into all highland slots on youjian_ravine dynamically
    const highlandSlots = getMapDef('youjian_ravine')
      .slots.map((s, idx) => (s.terrain === 'highland' ? idx : -1))
      .filter((idx) => idx >= 0);
    expect(highlandSlots.length).toBe(2);
    const snap0 = sim.getSnapshot();
    const jingeSlot = snap0.heroes.find((h) => h.id === 'jinge')!.slotIndex;
    if (jingeSlot !== highlandSlots[0]!) {
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: jingeSlot, toSlot: highlandSlots[0]! })).toBe(true);
    }
    const snap1 = sim.getSnapshot();
    const xingrenSlot = snap1.heroes.find((h) => h.id === 'xingren')!.slotIndex;
    if (xingrenSlot !== highlandSlots[1]!) {
      expect(sim.issueCommand({ type: 'swap_slot', fromSlot: xingrenSlot, toSlot: highlandSlots[1]! })).toBe(true);
    }
    const snap = sim.getSnapshot();

    // Offer an UNOWNED highland hero (moxiao) with no synergy activation (already have 锋(2), adding 3rd 锋 activates nothing)
    const unownedChoice: RewardChoice = {
      index: 0,
      kind: 'hero',
      heroId: 'moxiao',
      title: '墨箫',
      badge: '招募英雄',
      color: 'gold',
      headline: '影 / 锋 · 大招「裂甲断音」',
      subline: '被动',
      willStarUp: null,
      synergyDeltas: [],
    };
    const impact = computeRewardImpact(unownedChoice, snap);
    const disp = formatRewardCardDisplay(unownedChoice, snap);
    expect(impact.tone).toBe('warn');
    expect(impact.text).toContain('⚠绝配位已满');
    expect(disp.fitTag).toEqual({ label: '⚠ 绝配已满', tone: 'warn' });

    // By contrast, an ALREADY-OWNED duplicate hero still gets '⚠ 同名凑星'
    const dupChoice: RewardChoice = {
      ...unownedChoice,
      heroId: 'jinge',
      title: '金戈',
    };
    const dupDisp = formatRewardCardDisplay(dupChoice, snap);
    expect(dupDisp.fitTag).toEqual({ label: '⚠ 同名凑星', tone: 'warn' });
  });
});
