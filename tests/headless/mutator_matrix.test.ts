import { describe, expect, it } from 'vitest';
import {
  ALL_WEEKLY_MUTATOR_IDS,
  RUNE_DEFS,
  RunelineSim,
  WEEKLY_MUTATOR_DEFS,
  getHeroTerrainFit,
} from '../../src/sim';
import {
  ALL_ARCHETYPE_IDS,
  BUILD_ARCHETYPES,
  arrangeBoardPlacement,
  formatMutatorMatrixMarkdown,
  runMutatorMatrix,
  scoreHeroForArchetype,
  scoreRuneForArchetype,
} from '../../src/headless';

describe('Block 21: Weekly/Custom Mutator Balance Matrix Telemetry (runMutatorMatrix)', () => {
  it(
    'benchmarks mutators against a paired baseline on Map #5 mirror_crossing deterministically and formats Markdown report',
    () => {
      const report = runMutatorMatrix({
        baseSeed: 202621,
        runsPerArchetype: 1,
        mapId: 'mirror_crossing',
        difficulty: 'normal',
        mutators: ['mut_overcharge_tide', 'mut_ideal_resonance', 'mut_bastion_fervor'],
        archetypes: ['flame_choke', 'frost_shatter'],
        includeBaseline: true,
      });

      expect(report.mapId).toBe('mirror_crossing');
      expect(report.mapName).toBe('镜湖双渡');
      expect(report.baseline).not.toBeNull();
      expect(report.baseline!.mutatorId).toBeNull();
      expect(report.baseline!.runs).toBe(2);
      expect(report.baseline!.winRateDelta).toBeNull();
      expect(report.rows).toHaveLength(3);

      const seenIds = new Set(report.rows.map((r) => r.mutatorId));
      expect(seenIds.has('mut_overcharge_tide')).toBe(true);
      expect(seenIds.has('mut_ideal_resonance')).toBe(true);
      expect(seenIds.has('mut_bastion_fervor')).toBe(true);

      for (const row of report.rows) {
        expect(row.runs).toBe(2);
        expect(row.byArchetype).toHaveLength(2);
        expect(row.winRateDelta).not.toBeNull();
        expect(row.avgWaveDelta).not.toBeNull();
        expect(row.winRateDelta!).toBeCloseTo(row.winRate - report.baseline!.winRate, 6);
        expect(row.avgWaveDelta!).toBeCloseTo(
          row.avgFinalWave - report.baseline!.avgFinalWave,
          6,
        );
      }

      // Deterministic repeatability on identical seed/mutator/archetype slice
      const detA = runMutatorMatrix({
        baseSeed: 202621,
        runsPerArchetype: 1,
        mapId: 'mirror_crossing',
        difficulty: 'normal',
        mutators: ['mut_overcharge_tide'],
        archetypes: ['flame_choke'],
        includeBaseline: false,
      });
      const detB = runMutatorMatrix({
        baseSeed: 202621,
        runsPerArchetype: 1,
        mapId: 'mirror_crossing',
        difficulty: 'normal',
        mutators: ['mut_overcharge_tide'],
        archetypes: ['flame_choke'],
        includeBaseline: false,
      });
      expect(detB).toEqual(detA);

      // Markdown formatting includes Map #5 header, baseline line, and all tested mutator names
      const md = formatMutatorMatrixMarkdown(report);
      expect(md).toContain('# Runeline Mutator Matrix (镜湖双渡');
      expect(md).toContain('Baseline (无奇局)');
      expect(md).toContain(WEEKLY_MUTATOR_DEFS.mut_overcharge_tide.name);
      expect(md).toContain(WEEKLY_MUTATOR_DEFS.mut_ideal_resonance.name);
      expect(md).toContain(WEEKLY_MUTATOR_DEFS.mut_bastion_fervor.name);
      expect(md).toContain('焰爆隘口流');
      expect(md).toContain('玄霜控杀流');
      expect(ALL_WEEKLY_MUTATOR_IDS.length).toBeGreaterThanOrEqual(14);
    },
    45_000,
  );

  it(
    'supports includeBaseline=false, deduplicates inputs, and normalizes tiny negative deltas cleanly in Markdown',
    () => {
      const report = runMutatorMatrix({
        baseSeed: 202622,
        runsPerArchetype: 1,
        mapId: 'qingya_trail',
        difficulty: 'ink_tribulation',
        mutators: ['mut_overcharge_tide', 'mut_overcharge_tide'],
        archetypes: ['bastion_guard', 'bastion_guard'],
        includeBaseline: false,
      });
      expect(report.baseline).toBeNull();
      expect(report.mutators).toEqual(['mut_overcharge_tide']);
      expect(report.archetypes).toEqual(['bastion_guard']);
      expect(report.rows).toHaveLength(1);
      expect(report.rows[0]!.winRateDelta).toBeNull();
      expect(report.rows[0]!.avgWaveDelta).toBeNull();

      const md = formatMutatorMatrixMarkdown(report);
      expect(md).toContain('# Runeline Mutator Matrix (青崖山径');
      expect(md).not.toContain('Baseline (无奇局)');
      expect(md).toContain('| 蓄势潮涌 |');
      expect(md).toContain('| - |');

      // Tiny negative deltas that round to 0 must format as +0.0pp / +0.00W (never -0.0pp / -0.00W)
      const syntheticMd = formatMutatorMatrixMarkdown({
        ...report,
        rows: [
          {
            ...report.rows[0]!,
            winRateDelta: -0.0001,
            avgWaveDelta: -0.001,
          },
        ],
      });
      expect(syntheticMd).toContain('| +0.0pp |');
      expect(syntheticMd).toContain('| +0.00W |');
      expect(syntheticMd).not.toContain('-0.0pp');
      expect(syntheticMd).not.toContain('-0.00W');
    },
    15_000,
  );

  it('Block 23 AI: breaks Map #5 1-swap Mirror Link deadlocks (both standard & mut_ideal_resonance) and rescues heroes from neutral choke traps', () => {
    // 1) Standard Map #5 (no mutators): 1-swap deadlock (0:moxiao, 7:xingren, 4:jinge, 2:linyan -> only 1 Mirror Link [0, 7])
    //    2-swap local-optimum breaker cleanly unlocks BOTH Mirror Links ([0, 3, 4, 7])!
    const simStd = new RunelineSim(20262300, {
      mapId: 'mirror_crossing',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['moxiao', 'xingren', 'jinge', 'linyan'],
    });
    // Arrange exact 1-swap deadlock: slot 0=moxiao, slot 7=xingren, slot 4=jinge, slot 2=linyan
    simStd.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 });
    simStd.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 4 });
    simStd.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 2 });
    expect(simStd.getSnapshot().mirrorLinkedSlots).toEqual([0, 7]);
    arrangeBoardPlacement(simStd, BUILD_ARCHETYPES.blade_highland, 'optimal');
    expect(simStd.getSnapshot().mirrorLinkedSlots).toEqual([0, 3, 4, 7]);

    // 2) Map #5 with mut_ideal_resonance: 3 highland-ideal heroes (jinge, xingren, moxiao) + 1 spring-ideal (linyan)
    //    cannot all fit on 2 highlands (0, 4) — arrangeBoardPlacement links the 3rd highland carry across Mirror Link AND clears neutral chokes (1, 5)!
    const simMirror = new RunelineSim(20262301, {
      mapId: 'mirror_crossing',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['jinge', 'xingren', 'moxiao', 'linyan'],
      weeklyMutators: ['mut_ideal_resonance'],
    });
    simMirror.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 });
    simMirror.issueCommand({ type: 'swap_slot', fromSlot: 3, toSlot: 5 });
    arrangeBoardPlacement(simMirror, BUILD_ARCHETYPES.blade_highland, 'optimal');
    const afterSnap = simMirror.getSnapshot();
    expect(afterSnap.mirrorLinkedSlots?.length ?? 0).toBeGreaterThanOrEqual(4);
    expect(afterSnap.slots[1]).toBeNull();
    expect(afterSnap.slots[5]).toBeNull();
  });

  it('Audit P0-1a regression: preferredRunes never score negative across any archetype', () => {
    const baseSim = new RunelineSim(20262801, {
      mapId: 'mirror_crossing',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['jinge', 'xingren', 'moxiao', 'linyan'],
    });
    const baseSnap = baseSim.getSnapshot();

    for (const archId of ALL_ARCHETYPE_IDS) {
      const arch = BUILD_ARCHETYPES[archId];
      for (const runeId of arch.preferredRunes) {
        const rarityFloor =
          RUNE_DEFS[runeId].rarity === 'epic' ? 19 : RUNE_DEFS[runeId].rarity === 'rare' ? 16 : 13;
        expect(scoreRuneForArchetype(runeId, arch, baseSnap)).toBeGreaterThanOrEqual(rarityFloor + 4);
      }
    }
    const bladeArch = BUILD_ARCHETYPES.blade_highland;
    expect(scoreRuneForArchetype('rune_boss_slayer', bladeArch, baseSnap)).toBeGreaterThan(
      scoreRuneForArchetype('rune_jade_repair', bladeArch, baseSnap),
    );
    expect(scoreRuneForArchetype('rune_first_strike', bladeArch, baseSnap)).toBeGreaterThan(
      scoreRuneForArchetype('rune_jade_repair', bladeArch, baseSnap),
    );
  });

  it('Audit P0-1b regression: abyss_seal neutral choke penalty overrides +42 mirror-link bait on mirror_crossing', () => {
    // 6-hero mirror-bait setup:
    //   0:xingren (highland) <-> 7:yexing (spring) [星 mirror]
    //   4:xueya   (highland) <-> 3:linyan (spring) [霜/影 mirror]
    //   6:chigang (spring)   <-> 1:jinge  (choke, neutral!) [+42 盾 mirror bait!]
    //   2:spring (open) & 5:choke (open)
    // Without the Ascension neutral penalty, jinge stays trapped on neutral choke slot 1 (2*1.26 + 42 > 20.44);
    // with the fix (-26*1.26 + 42 = 9.24 < 20.44), jinge evacuates to a non-neutral slot!
    const simAbyss = new RunelineSim(20262802, {
      mapId: 'mirror_crossing',
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['xingren', 'jinge', 'chigang', 'linyan', 'xueya', 'yexing'],
    });
    // Initial slots: 0:xingren, 1:jinge, 2:chigang, 3:linyan, 4:xueya, 5:yexing
    simAbyss.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 6 }); // chigang -> 6 (spring)
    simAbyss.issueCommand({ type: 'swap_slot', fromSlot: 5, toSlot: 7 }); // yexing  -> 7 (spring)
    expect(simAbyss.getSnapshot().mirrorLinkedSlots).toEqual([0, 1, 3, 4, 6, 7]);
    expect(getHeroTerrainFit('jinge', simAbyss.getSnapshot().slots[1]!.terrain).fit).toBe('neutral');

    arrangeBoardPlacement(simAbyss, BUILD_ARCHETYPES.blade_highland, 'optimal');
    const snapAfter = simAbyss.getSnapshot();
    for (const h of snapAfter.heroes) {
      expect(getHeroTerrainFit(h.id, h.terrain).fit).not.toBe('neutral');
    }
  });

  it('Audit P0-1c regression: Ascension choke-overflow draft guard applies exact -14/-20 single-target tax & +8 splash bonus', () => {
    const bladeArch = BUILD_ARCHETYPES.blade_highland;
    // ink_spiral has 4 chokes & 4 non-choke (2 highland + 2 spring) slots.
    // yingfeng (single-target, neutral on choke) gets 0 leyline_spiral_vortex bonus, isolating exact overflow delta!
    const makeSpiralSnap = (difficulty: 'normal' | 'ink_tribulation' | 'abyss_seal', heroes: readonly ('jinge' | 'xingren' | 'moxiao' | 'linyan' | 'luodun')[]) =>
      new RunelineSim(20262803, {
        mapId: 'ink_spiral',
        difficulty,
        waveSet: 'm1_full',
        startWave: 5,
        starterHeroes: [...heroes],
      }).getSnapshot();

    const normalFullSingle = makeSpiralSnap('normal', ['jinge', 'xingren', 'moxiao', 'linyan']);
    const inkFullSingle = makeSpiralSnap('ink_tribulation', ['jinge', 'xingren', 'moxiao', 'linyan']);
    const abyssFullSingle = makeSpiralSnap('abyss_seal', ['jinge', 'xingren', 'moxiao', 'linyan']);

    const yfNormal = scoreHeroForArchetype('yingfeng', bladeArch, normalFullSingle);
    const yfInk = scoreHeroForArchetype('yingfeng', bladeArch, inkFullSingle);
    const yfAbyss = scoreHeroForArchetype('yingfeng', bladeArch, abyssFullSingle);
    expect(yfInk - yfNormal).toBeCloseTo(-14, 5);
    expect(yfAbyss - yfNormal).toBeCloseTo(-20, 5);

    // Paired splash-filler check (both squads already contain setup hero jinge + splash hero luodun):
    // when singleTargetCount >= nonChokeSlots - 1 (3+ on ink_spiral), splash filler qingsuo earns exact +8!
    const inkLowSingle = makeSpiralSnap('ink_tribulation', ['jinge', 'luodun']);
    const inkNearFullSingle = makeSpiralSnap('ink_tribulation', ['jinge', 'xingren', 'moxiao', 'luodun']);
    expect(
      scoreHeroForArchetype('qingsuo', bladeArch, inkNearFullSingle) -
        scoreHeroForArchetype('qingsuo', bladeArch, inkLowSingle),
    ).toBeCloseTo(8, 5);
  });
});
