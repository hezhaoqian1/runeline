import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SPOTLIGHT_MUTATORS,
  formatMapSpotlightMarkdown,
  runMapSpotlight,
} from '../../src/headless';

describe('Block 24: Single-Map Full-Spectrum Spotlight Report (runMapSpotlight)', () => {
  it(
    'aggregates multi-tier campaign, Endless depth, and flagship mutator deltas for Map #5 mirror_crossing deterministically',
    () => {
      const report = runMapSpotlight({
        mapId: 'mirror_crossing',
        baseSeed: 202624,
        runsPerArchetype: 1,
        difficulties: ['normal', 'ink_tribulation'],
        archetypes: ['flame_choke', 'frost_shatter'],
        includeEndless: true,
        maxEndlessWave: 35,
        mutators: ['mut_ideal_resonance', 'mut_overcharge_tide'],
      });

      expect(report.mapId).toBe('mirror_crossing');
      expect(report.mapName).toBe('镜湖双渡');
      expect(report.tiers).toHaveLength(2);
      expect(report.tiers[0]!.difficulty).toBe('normal');
      expect(report.tiers[1]!.difficulty).toBe('ink_tribulation');
      expect(report.tiers[0]!.runs).toBe(2);
      expect(report.tiers[0]!.byArchetype).toHaveLength(2);
      expect(report.endless).not.toBeNull();
      expect(report.endless!.maps).toEqual(['mirror_crossing']);
      expect(report.endless!.maxEndlessWave).toBe(35);
      expect(report.mutatorMatrix).not.toBeNull();
      expect(report.mutatorMatrix!.rows).toHaveLength(2);
      expect(DEFAULT_SPOTLIGHT_MUTATORS).toHaveLength(8);
      expect(DEFAULT_SPOTLIGHT_MUTATORS).toContain('mut_chain_detonation');
      expect(DEFAULT_SPOTLIGHT_MUTATORS).toContain('mut_execution_window');
      expect(DEFAULT_SPOTLIGHT_MUTATORS).toContain('mut_crossfire_tempo');
      expect(DEFAULT_SPOTLIGHT_MUTATORS).toContain('mut_gate_crescendo');

      const md = formatMapSpotlightMarkdown(report);
      expect(md).toContain('# Runeline Map Spotlight: 镜湖双渡 (mirror_crossing');
      expect(md).toContain('## 1. 三档正战表现');
      expect(md).toContain('## 2. 无尽余潮深潜');
      expect(md).toContain('## 3. 核心奇局对照');
      expect(md).toContain('地脉同调');
      expect(md).toContain('蓄势潮涌');
      expect(md).toContain('焰爆隘口流');
      expect(md).toContain('玄霜控杀流');
    },
    60_000,
  );

  it(
    'deduplicates options, supports disabling Endless & Mutator sections cleanly, and stays bit-deterministic',
    () => {
      const opts = {
        mapId: 'qingya_trail' as const,
        baseSeed: 202625,
        runsPerArchetype: 1,
        difficulties: ['normal', 'normal'] as const,
        archetypes: ['bastion_guard', 'bastion_guard'] as const,
        includeEndless: false,
        mutators: [] as const,
      };
      const repA = runMapSpotlight(opts);
      const repB = runMapSpotlight(opts);
      expect(repB).toEqual(repA);
      expect(repA.tiers).toHaveLength(1);
      expect(repA.archetypes).toEqual(['bastion_guard']);
      expect(repA.endless).toBeNull();
      expect(repA.mutatorMatrix).toBeNull();

      const md = formatMapSpotlightMarkdown(repA);
      expect(md).toContain('# Runeline Map Spotlight: 青崖山径 (qingya_trail');
      expect(md).toContain('## 1. 三档正战表现');
      expect(md).not.toContain('## 2. 无尽余潮深潜');
      expect(md).not.toContain('## 3. 核心奇局对照');
    },
    30_000,
  );
});
