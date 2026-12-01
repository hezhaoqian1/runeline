import { describe, expect, it } from 'vitest';
import { ALL_PUZZLE_IDS, PUZZLE_TRIAL_DEFS } from '../../src/sim';
import { renderPuzzleModalBody } from '../../src/ui/puzzleModal';

describe('M13-3b: Puzzle Trials Gallery Modal Renderer (残局演武)', () => {
  it('renders all 8 trials with remaining ink-shard summary and start buttons', () => {
    const html = renderPuzzleModalBody({
      open: true,
      activePuzzleId: null,
      completedPuzzles: [],
      inkShards: 120,
    });
    expect(html).toContain('已破阵 0 / 8');
    expect(html).toContain('剩余首通可领 +240 墨晶');
    expect(html).toContain('当前墨晶 120');
    expect(html).not.toContain('puzzle-exit-standard');
    for (const id of ALL_PUZZLE_IDS) {
      const def = PUZZLE_TRIAL_DEFS[id];
      expect(html).toContain(`data-puzzle-start="${id}"`);
      expect(html).toContain(def.title);
      expect(html).toContain(`首通 +${def.rewardShards} 墨晶`);
    }
  });

  it('stamps cleared seals, tracks remaining shards, and shows active/exit controls', () => {
    const html = renderPuzzleModalBody({
      open: true,
      activePuzzleId: 'pz_03_boss_interrupt',
      completedPuzzles: ['pz_01_highland_antiair', 'pz_02_frost_flame_combo'],
      inkShards: 265,
    });
    expect(html).toContain('已破阵 2 / 8');
    expect(html).toContain('剩余首通可领 +195 墨晶（已领 45）');
    expect(html).toContain('data-action="puzzle-exit-standard"');
    expect(html).toContain('class="puzzle-card active" data-puzzle-card="pz_03_boss_interrupt"');
    expect(html).toContain('✓ 已破阵');
    expect(html).toContain('↻ 重开本关');
  });

  it('shows completion celebration when all 8 trials are cleared', () => {
    const html = renderPuzzleModalBody({
      open: true,
      activePuzzleId: null,
      completedPuzzles: [...ALL_PUZZLE_IDS],
      inkShards: 500,
    });
    expect(html).toContain('已破阵 8 / 8');
    expect(html).toContain('全 8 关破阵圆满（累计已领 +240 墨晶）');
    expect(html).not.toContain('首通 +');
  });
});
