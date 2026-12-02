import { describe, expect, it } from 'vitest';
import {
  ALL_WEEKLY_MUTATOR_IDS,
  WEEKLY_MUTATOR_DEFS,
} from '../../src/sim';
import {
  formatMutatorMatrixMarkdown,
  runMutatorMatrix,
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
      expect(ALL_WEEKLY_MUTATOR_IDS).toHaveLength(14);
    },
    25_000,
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
});
