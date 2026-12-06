import { describe, expect, it } from 'vitest';
import {
  HERO_DEFS,
  RunelineSim,
  getMapDef,
  type SimSnapshot,
} from '../../src/sim';
import {
  buildPrepSwapComparison,
  buildPrepWaveIntel,
  describeSwapFitBadge,
  formatPrepSwapHint,
  getUpcomingWaveTerrainMask,
  hasUpcomingStealthWave,
  measureSlotRoadCoverage,
} from '../../src/ui/tacticalFeedback';

describe('M18-18B1: Real positioning choices UX (road coverage, stealth, non-shadowed badges, symmetric swap diff)', () => {
  it('measures road coverage % and crossing-bend passCount to distinguish same-terrain slots', () => {
    const sim = new RunelineSim(18181, {
      mapId: 'ink_spiral',
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
    });
    const snap = sim.getSnapshot();
    const mapDef = getMapDef('ink_spiral');

    // Every valid slot produces bounded coveragePct (0..100) and non-negative passCount
    const chokeCoverages = mapDef.slots
      .map((slot, idx) => ({
        idx,
        terrain: slot.terrain,
        cov: measureSlotRoadCoverage(snap, idx, 'chizhu'),
      }))
      .filter((item) => item.terrain === 'choke');

    expect(chokeCoverages.length).toBeGreaterThanOrEqual(2);
    for (const item of chokeCoverages) {
      expect(item.cov.coveragePct).toBeGreaterThan(0);
      expect(item.cov.coveragePct).toBeLessThanOrEqual(100);
      expect(item.cov.passCount).toBeGreaterThanOrEqual(1);
    }

    // Center spiral choke covers significantly more road or crosses >=2 bends than outer choke
    const allCoverages = mapDef.slots.map((_, idx) =>
      measureSlotRoadCoverage(snap, idx, 'jinge'),
    );
    const maxCov = Math.max(...allCoverages.map((c) => c.coveragePct));
    const minCov = Math.min(...allCoverages.map((c) => c.coveragePct));
    expect(maxCov).toBeGreaterThan(minCov);
    expect(allCoverages.some((c) => c.passCount >= 2)).toBe(true);

    // Out-of-bounds slot returns safe zero coverage
    expect(measureSlotRoadCoverage(snap, -1, 'jinge')).toEqual({ coveragePct: 0, passCount: 0 });
    expect(measureSlotRoadCoverage(snap, 99, 'jinge')).toEqual({ coveragePct: 0, passCount: 0 });
  });

  it('keeps getUpcomingWaveTerrainMask strictly <= 15 while hasUpcomingStealthWave mirrors prep wave intel', () => {
    const sim = new RunelineSim(18182, {
      mapId: 'qingya_trail',
      starterHeroes: ['yexing', 'jinge', 'linyan'],
      waveSet: 'm1_full',
    });
    const w1Snap = sim.getSnapshot();
    expect(hasUpcomingStealthWave(w1Snap)).toBe(false);
    expect(getUpcomingWaveTerrainMask(w1Snap)).toBeLessThanOrEqual(15);

    // W4 (mist_shade) and W10 (boss_w10_mistqueen + mist_shade)
    const w4Snap: SimSnapshot = { ...w1Snap, wave: 4 };
    const w10Snap: SimSnapshot = { ...w1Snap, wave: 10 };
    expect(hasUpcomingStealthWave(w4Snap)).toBe(true);
    expect(hasUpcomingStealthWave(w10Snap)).toBe(true);
    expect(getUpcomingWaveTerrainMask(w4Snap) & 16).toBe(0);
    expect(getUpcomingWaveTerrainMask(w10Snap) & 16).toBe(0);
    expect(getUpcomingWaveTerrainMask(w10Snap)).toBeLessThanOrEqual(15);

    // Consistency with buildPrepWaveIntel across waves 1..30 (normal & abyss_seal veiled stealth)
    for (const difficulty of ['normal', 'abyss_seal'] as const) {
      const dSim = new RunelineSim(18182, {
        mapId: 'qingya_trail',
        difficulty,
        starterHeroes: ['yexing', 'jinge', 'linyan'],
        waveSet: 'm1_full',
      });
      const baseSnap = dSim.getSnapshot();
      for (let w = 1; w <= 30; w++) {
        const s: SimSnapshot = { ...baseSnap, wave: w };
        const intel = buildPrepWaveIntel(s);
        const intelHasStealth = Boolean(intel?.traits.some((t) => t.key === 'stealth'));
        expect(hasUpcomingStealthWave(s)).toBe(intelHasStealth);
        expect(getUpcomingWaveTerrainMask(s)).toBeLessThanOrEqual(15);
      }
    }

    // Endless shroud_mist wave detection also matches buildPrepWaveIntel
    const endlessShroudSnap: SimSnapshot = {
      ...w1Snap,
      wave: 31,
      endlessMode: true,
      endlessAffixes: ['shroud_mist'],
    };
    const endlessIntel = buildPrepWaveIntel(endlessShroudSnap);
    expect(hasUpcomingStealthWave(endlessShroudSnap)).toBe(
      Boolean(endlessIntel?.traits.some((t) => t.key === 'stealth')),
    );
  });

  it('never shadows destructive positioning traps behind positive swap badges while preserving single-flag contracts', () => {
    // 1) Mirror Link gain + Mirror Link break simultaneously -> MUST show 断镜映 and tone mismatch
    const gainAndBreakMirror = describeSwapFitBadge(
      'jinge',
      'highland',
      'normal',
      false,
      undefined,
      undefined,
      [],
      false,
      false,
      true, // willMirrorLink
      null,
      true, // breaksMirrorLink
      null,
    );
    expect(gainAndBreakMirror.tone).toBe('mismatch');
    expect(gainAndBreakMirror.label).toContain('镜映');
    expect(gainAndBreakMirror.label).toContain('断镜映');
    expect(gainAndBreakMirror.shortLabel).toContain('断镜映');

    // 2) Breaks tri-balance + partner mismatched -> MUST retain BOTH 断三才 and 对方失位
    // Note: choke is the terrain that triggers `neutral` (mismatch on Ascension) for single-target non-choke heroes like `linyan`.
    const doubleTrap = describeSwapFitBadge(
      'jinge', // ideal on highland
      'highland',
      'ink_tribulation',
      false,
      'linyan', // neutral on choke -> mismatched on ink_tribulation
      'choke',
      [],
      false,
      false,
      false,
      'breaks',
      false,
      null,
    );
    expect(doubleTrap.tone).toBe('mismatch');
    expect(doubleTrap.label).toContain('断三才');
    expect(doubleTrap.label).toContain('对方失位');

    // 3) Ideal + activates tri-balance + gate outer warn -> keeps BOTH 启三才 and ⚠前段
    const triPlusOuterWarn = describeSwapFitBadge(
      'jinge',
      'highland',
      'ink_tribulation',
      false,
      undefined,
      undefined,
      ['mut_gate_crescendo'],
      false,
      false,
      false,
      'activates',
      false,
      'outer_warn',
    );
    expect(triPlusOuterWarn.label).toContain('启三才');
    expect(triPlusOuterWarn.label).toContain('⚠前段');

    // 4) Single-flag historical contracts stay untouched
    expect(describeSwapFitBadge('jinge', 'highland', 'normal', false)).toEqual({
      tone: 'ideal',
      label: '✦ 换此绝配',
      shortLabel: '绝配',
    });
    expect(
      describeSwapFitBadge('jinge', 'highland', 'ink_tribulation', false, undefined, undefined, [], false, false, false, 'activates'),
    ).toEqual({
      tone: 'ideal',
      label: '✦ 绝配·启三才',
      shortLabel: '绝配·启三才',
    });
    expect(
      describeSwapFitBadge('jinge', 'highland', 'ink_tribulation', false, undefined, undefined, [], false, false, false, 'breaks'),
    ).toEqual({
      tone: 'mismatch',
      label: '绝配·⚠断三才',
      shortLabel: '绝配·断三才',
    });
    expect(
      describeSwapFitBadge('jinge', 'highland', 'ink_tribulation', false, 'linyan', 'choke'),
    ).toEqual({
      tone: 'ideal',
      label: '✦ 换此绝配·⚠对方失位',
      shortLabel: '绝配',
    });
  });

  it('builds symmetric occupied-swap and move comparisons with range, road coverage, anti-stealth, Mirror Link, and tri-balance deltas', () => {
    // 1) Mirror Crossing swap: breaking an existing Mirror Link + dual-side metrics
    // linyan (霜, 影, anti-stealth) + yexing (星, 影, anti-stealth) share 影 tag!
    const mSim2 = new RunelineSim(18184, {
      mapId: 'mirror_crossing',
      difficulty: 'ink_tribulation',
      starterHeroes: ['linyan', 'yexing', 'jinge'],
      waveSet: 'm1_full',
    });
    const initSlots = mSim2.getSnapshot().slots;
    const linyanSlot = initSlots.findIndex((h) => h?.id === 'linyan');
    const yexingSlot = initSlots.findIndex((h) => h?.id === 'yexing');
    const jingeSlot = initSlots.findIndex((h) => h?.id === 'jinge');
    expect(linyanSlot).toBeGreaterThanOrEqual(0);
    expect(yexingSlot).toBeGreaterThanOrEqual(0);
    expect(jingeSlot).toBeGreaterThanOrEqual(0);
    // Move linyan -> slot 0 (highland) and yexing -> slot 7 (mirror partner of slot 0; both share 影!)
    if (linyanSlot !== 0) {
      expect(mSim2.issueCommand({ type: 'swap_slot', fromSlot: linyanSlot, toSlot: 0 })).toBe(true);
    }
    const yNow = mSim2.getSnapshot().slots.findIndex((h) => h?.id === 'yexing');
    if (yNow !== 7) {
      expect(mSim2.issueCommand({ type: 'swap_slot', fromSlot: yNow, toSlot: 7 })).toBe(true);
    }
    const jNow = mSim2.getSnapshot().slots.findIndex((h) => h?.id === 'jinge');
    const linkedSnap = mSim2.getSnapshot();
    expect(linkedSnap.mirrorLinkedSlots).toContain(0);
    expect(linkedSnap.mirrorLinkedSlots).toContain(7);

    // Simulate W4 stealth wave and hover swapping linyan (slot 0, highland) <-> jinge (jNow, non-highland)
    // This breaks linyan<->yexing Mirror Link and moves both heroes across terrains!
    const stealthLinkedSnap: SimSnapshot = { ...linkedSnap, wave: 4 };
    const swapDiff = buildPrepSwapComparison(stealthLinkedSnap, 0, null, jNow);
    expect(swapDiff).not.toBeNull();
    expect(swapDiff!.mode).toBe('swap');
    expect(swapDiff!.primary.heroId).toBe('linyan');
    expect(swapDiff!.partner?.heroId).toBe('jinge');
    expect(swapDiff!.primary.rangeBefore).toBeGreaterThan(0);
    expect(swapDiff!.primary.rangeAfter).toBeGreaterThan(0);
    expect(swapDiff!.partner!.rangeBefore).toBeGreaterThan(0);
    expect(swapDiff!.partner!.rangeAfter).toBeGreaterThan(0);
    expect(swapDiff!.primary.covBefore).toBeGreaterThan(0);
    expect(swapDiff!.primary.covAfter).toBeGreaterThan(0);
    expect(swapDiff!.partner!.covBefore).toBeGreaterThan(0);
    expect(swapDiff!.partner!.covAfter).toBeGreaterThan(0);
    expect(swapDiff!.brokenMirrorPartners).toContain(HERO_DEFS.yexing.name);

    // Moving yexing (anti-stealth) to an empty slot on W4 shows 👁反隐覆盖 chip and breaks Mirror Link with linyan
    const emptyMirrorSlot = stealthLinkedSnap.slots.findIndex((h) => h === null);
    expect(emptyMirrorSlot).toBeGreaterThanOrEqual(0);
    const yexingMoveDiff = buildPrepSwapComparison(stealthLinkedSnap, 7, null, emptyMirrorSlot);
    expect(yexingMoveDiff).not.toBeNull();
    expect(yexingMoveDiff!.mode).toBe('move');
    expect(yexingMoveDiff!.partner).toBeNull();
    expect(yexingMoveDiff!.primary.antiStealth).toBe(true);
    expect(yexingMoveDiff!.primary.chips.some((c) => c.tone === 'stealth')).toBe(true);
    expect(yexingMoveDiff!.brokenMirrorPartners).toContain(HERO_DEFS.linyan.name);

    // Hovering own slot or during wave phase returns null
    expect(buildPrepSwapComparison(stealthLinkedSnap, 0, null, 0)).toBeNull();
    expect(buildPrepSwapComparison({ ...stealthLinkedSnap, phase: 'wave' }, 0, null, jNow)).toBeNull();

    // 2) formatPrepSwapHint includes partner projected range delta on highland <-> non-highland swap
    const hint = formatPrepSwapHint(stealthLinkedSnap, 0, null, jNow);
    expect(hint).not.toBeNull();
    expect(hint!).toContain('⇄');
    // Partner jinge moves onto slot 0 (highland -> range boosts +25%), so partner half shows cur→next px
    expect(hint!).toMatch(/金戈→#1.+?\d+→\d+px/);
  });

  it('computes exact 2/4/6 synergy activations & breaks when previewing bench deploy or replace', () => {
    // Start with 3 deployed heroes on qingya_trail: jinge(锋,盾), chizhu(焰,星), linyan(霜,影)
    const sim = new RunelineSim(18185, {
      mapId: 'qingya_trail',
      difficulty: 'ink_tribulation',
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
    });
    // Verify tri-balance is currently active (highland+choke+spring all ideal!)
    const snap0 = sim.getSnapshot();
    const mapDef = getMapDef('qingya_trail');
    const emptySlot = snap0.slots.findIndex((s) => s === null);
    expect(emptySlot).toBeGreaterThanOrEqual(0);

    // Synthesize a bench hero `yanzhui` (焰, 锋 -> activates 焰(2) with chizhu & 锋(2) with jinge!)
    const benchHero = {
      instanceId: 9001,
      id: 'yanzhui' as const,
      star: 1 as const,
      kills: 0,
      damageDealt: 0,
      ultCasts: 0,
    };
    const snapWithBench: SimSnapshot = {
      ...snap0,
      bench: [benchHero],
    };

    // Deploy bench yanzhui to empty slot -> activates 焰(2)
    const deployDiff = buildPrepSwapComparison(snapWithBench, null, 0, emptySlot);
    expect(deployDiff).not.toBeNull();
    expect(deployDiff!.mode).toBe('deploy');
    expect(deployDiff!.partner).toBeNull();
    expect(deployDiff!.primary.heroId).toBe('yanzhui');
    expect(deployDiff!.primary.fitBefore).toBeNull();
    expect(deployDiff!.primary.rangeBefore).toBeNull();
    expect(deployDiff!.primary.rangeAfter).toBeGreaterThan(0);
    expect(deployDiff!.synergyChanges).toContainEqual({
      tag: '焰',
      fromTier: 0,
      toTier: 2,
      kind: 'activated',
    });

    // Replace chizhu (slot 1, the only 焰 hero on board) with bench yanzhui -> still 1 unique 焰, so 焰 stays 0 (no activation)
    const chizhuSlot = snap0.slots.findIndex((h) => h?.id === 'chizhu');
    expect(chizhuSlot).toBeGreaterThanOrEqual(0);
    const replaceSameTagDiff = buildPrepSwapComparison(snapWithBench, null, 0, chizhuSlot);
    expect(replaceSameTagDiff).not.toBeNull();
    expect(replaceSameTagDiff!.mode).toBe('replace');
    expect(replaceSameTagDiff!.partner?.heroId).toBe('chizhu');
    expect(replaceSameTagDiff!.partner?.toLabel).toBe('备战席');
    expect(replaceSameTagDiff!.synergyChanges.some((c) => c.tag === '焰')).toBe(false);

    // Replace chizhu (sole choke non-neutral hero on tri-balance qingya_trail) with yanzhui (single-target -> neutral on choke):
    // 1) Breaks leyline_tri_balance!
    // 2) Keeps 焰 unchanged (both have 焰), activates 锋(2) with jinge!
    expect(mapDef.slots[chizhuSlot]!.terrain).toBe('choke');
    expect(replaceSameTagDiff!.triBalanceDelta).toBe('breaks');
    expect(replaceSameTagDiff!.synergyChanges).toContainEqual({
      tag: '锋',
      fromTier: 0,
      toTier: 2,
      kind: 'activated',
    });

    // Replace linyan when 霜(2) is active (linyan + bonus) -> breaks 霜(2) AND activates 焰(2) & 锋(2)
    const linyanSlot = snap0.slots.findIndex((h) => h?.id === 'linyan');
    expect(linyanSlot).toBeGreaterThanOrEqual(0);
    expect(mapDef.slots[linyanSlot]!.terrain).toBe('spring');
    const snapWithFrost2: SimSnapshot = {
      ...snapWithBench,
      synergies: snapWithBench.synergies.map((s) =>
        s.tag === '霜' ? { ...s, count: 2, activeTier: 2, nextTier: 4 } : s,
      ),
    };
    const replaceLinyanDiff = buildPrepSwapComparison(snapWithFrost2, null, 0, linyanSlot);
    expect(replaceLinyanDiff).not.toBeNull();
    expect(replaceLinyanDiff!.mode).toBe('replace');
    expect(replaceLinyanDiff!.synergyChanges).toContainEqual({
      tag: '霜',
      fromTier: 2,
      toTier: 0,
      kind: 'broken',
    });
    expect(replaceLinyanDiff!.synergyChanges).toContainEqual({
      tag: '焰',
      fromTier: 0,
      toTier: 2,
      kind: 'activated',
    });
    expect(replaceLinyanDiff!.triBalanceDelta).toBe('unchanged');

    // Duplicate deployed copies: replacing ONE of two deployed `linyan` copies must NOT falsely break 霜(2)
    const dupSlots = [...snapWithFrost2.slots];
    dupSlots[emptySlot] = { ...snapWithFrost2.slots[linyanSlot]!, slotIndex: emptySlot };
    const snapWithDupLinyan: SimSnapshot = {
      ...snapWithFrost2,
      slots: dupSlots,
    };
    const replaceOneDupDiff = buildPrepSwapComparison(snapWithDupLinyan, null, 0, linyanSlot);
    expect(replaceOneDupDiff).not.toBeNull();
    expect(replaceOneDupDiff!.synergyChanges.some((c) => c.tag === '霜')).toBe(false);
  });
});
