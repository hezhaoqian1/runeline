import { describe, expect, it } from 'vitest';
import { RunelineSim, TICK_RATE } from '../../src/sim';
import {
  ALL_ARCHETYPE_IDS,
  formatSuiteMarkdown,
  makeSeedList,
  runBatchSimulation,
  runFullSuite,
  runSingleSimulation,
} from '../../src/headless';

describe('M1-4: Headless simulator & multi-build bot benchmark', () => {
  it('preserves waveSet m1_trial in state hash, snapshot totalWaves, and bit-exact replay', () => {
    const m0 = new RunelineSim(4242, { waveSet: 'm0' });
    const trial = new RunelineSim(4242, { waveSet: 'm1_trial' });
    expect(m0.getSnapshot().totalWaves).toBe(5);
    expect(trial.getSnapshot().totalWaves).toBe(10);
    expect(trial.getStateHash()).not.toBe(m0.getStateHash());

    expect(trial.issueCommand({ type: 'start_wave' })).toBe(true);
    trial.step(TICK_RATE * 5);
    const replay = trial.exportReplay();
    expect(replay.options?.waveSet).toBe('m1_trial');

    const replayed = RunelineSim.replay(replay);
    expect(replayed.getStateHash()).toBe(trial.getStateHash());
    expect(replayed.getSnapshot()).toEqual(trial.getSnapshot());
  });
  it('runs deterministically for identical seed + archetype + policies', () => {
    const a = runSingleSimulation({
      seed: 9001,
      archetype: 'flame_choke',
      ultPolicy: 'smart_ult',
      placementPolicy: 'optimal',
    });
    const b = runSingleSimulation({
      seed: 9001,
      archetype: 'flame_choke',
      ultPolicy: 'smart_ult',
      placementPolicy: 'optimal',
    });
    expect(a).toEqual(b);
    expect(a.finalHeroes.length).toBeGreaterThanOrEqual(3);
  });

  it('proves smart_ult + optimal terrain decisively outperforms spam_ult, no_ult, and mismatched terrain across multi-seed batches', () => {
    const seeds = makeSeedList(202611, 3);
    const controlledOpts = {
      starterHeroes: ['jinge', 'chizhu', 'linyan'] as const,
      enableDraft: false,
      enableRewards: false,
    };

    const smart = runBatchSimulation({
      label: 'smart_ult',
      seeds,
      archetype: 'star_chain',
      ultPolicy: 'smart_ult',
      placementPolicy: 'optimal',
      simOptions: controlledOpts,
    }).summary;
    const spam = runBatchSimulation({
      label: 'spam_ult',
      seeds,
      archetype: 'star_chain',
      ultPolicy: 'spam_ult',
      placementPolicy: 'optimal',
      simOptions: controlledOpts,
    }).summary;
    const noUlt = runBatchSimulation({
      label: 'no_ult',
      seeds,
      archetype: 'star_chain',
      ultPolicy: 'no_ult',
      placementPolicy: 'optimal',
      simOptions: controlledOpts,
    }).summary;
    const mismatched = runBatchSimulation({
      label: 'mismatched',
      seeds,
      archetype: 'star_chain',
      ultPolicy: 'smart_ult',
      placementPolicy: 'mismatched',
      simOptions: controlledOpts,
    }).summary;

    expect(smart.winRate).toBeGreaterThan(spam.winRate);
    expect(smart.winRate).toBeGreaterThan(noUlt.winRate);
    expect(smart.winRate).toBeGreaterThan(mismatched.winRate);
    expect(smart.perfectUltRate).toBeGreaterThan(spam.perfectUltRate);
    expect(smart.avgBaseHp).toBeGreaterThan(spam.avgBaseHp);
  }, 20_000);

  it(
    'evaluates all 5 build archetypes in full draft+reward runs and produces a structured report',
    () => {
      expect(ALL_ARCHETYPE_IDS).toHaveLength(5);
      const report = runFullSuite(202611, 2);
      expect(report.archetypeBuilds.length).toBeGreaterThanOrEqual(5);
      expect(report.aggregateHeroStats.length).toBeGreaterThan(5);
      expect(report.aggregateRuneStats.length).toBeGreaterThan(3);
      expect(report.aggregateRuneSynergyCombos.length).toBeGreaterThan(0);

      const md = formatSuiteMarkdown(report);
      expect(md).toContain('焰爆隘口流');
      expect(md).toContain('绝机连环星流');
      expect(md).toContain('玄霜控杀流');
      expect(md).toContain('高台利锋狙杀流');
      expect(md).toContain('镇岳守关反冲流');
      expect(md).toContain('符文 × 羁绊组合');
    },
    45_000,
  );
});
