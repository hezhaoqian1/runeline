import { describe, expect, it } from 'vitest';
import { ALL_PUZZLE_IDS, PUZZLE_TRIAL_DEFS } from '../../src/sim';
import { MetaProgressStore } from '../../src/meta/storage';
import { renderMetaModalBody } from '../../src/ui/metaModal';
import { renderPuzzleModalBody } from '../../src/ui/puzzleModal';
import { resolveTopModeStripKind, shouldRenderPuzzleStripTag } from '../../src/ui/hud';

describe('M13-3b / M14-1 / Block 6 / Block 12 / Block 15 / Block 19 / Block 22 / Block 26: Puzzle Trials Gallery & MetaModal Integration (残局演武)', () => {
  it('renders all 30 trials with remaining ink-shard summary and start buttons', () => {
    const html = renderPuzzleModalBody({
      open: true,
      activePuzzleId: null,
      completedPuzzles: [],
      puzzleRecords: {},
      inkShards: 120,
    });
    expect(html).toContain('已破阵 0 / 30');
    expect(html).toContain('剩余首通可领 +1280 墨晶');
    expect(html).toContain('当前墨晶 120');
    expect(html).not.toContain('puzzle-exit-standard');
    for (const id of ALL_PUZZLE_IDS) {
      const def = PUZZLE_TRIAL_DEFS[id];
      expect(html).toContain(`data-puzzle-start="${id}"`);
      expect(html).toContain(def.title);
      expect(html).toContain(`首通 +${def.rewardShards} 墨晶`);
    }
  });

  it('stamps cleared seals, renders best clear replay/copy actions, and shows status notices', () => {
    const html = renderPuzzleModalBody({
      open: true,
      activePuzzleId: 'pz_03_boss_interrupt',
      completedPuzzles: ['pz_01_highland_antiair', 'pz_02_frost_flame_combo'],
      puzzleRecords: {
        pz_01_highland_antiair: {
          puzzleId: 'pz_01_highland_antiair',
          baseHp: 3,
          maxBaseHp: 3,
          perfectUlts: 2,
          totalTicks: 900,
          stateHash: 'abcd1234',
          replay: {
            seed: PUZZLE_TRIAL_DEFS.pz_01_highland_antiair.seed,
            totalTicks: 900,
            commands: [],
            options: { puzzleId: 'pz_01_highland_antiair' },
          },
          updatedAt: 1_760_000_000_000,
        },
      },
      inkShards: 265,
      statusNotice: '✓ 已复制残局 #1 分享码',
    });
    expect(html).toContain('已破阵 2 / 30');
    expect(html).toContain('剩余首通可领 +1235 墨晶（已领 45）');
    expect(html).toContain('data-action="puzzle-exit-standard"');
    expect(html).toContain('class="puzzle-card active" data-puzzle-card="pz_03_boss_interrupt"');
    expect(html).toContain('✓ 已破阵');
    expect(html).toContain('↻ 重开本关');
    expect(html).toContain('最佳：阵眼 <b>3/3</b> · 绝机 <b>2</b> · <b>15.0s</b>');
    expect(html).toContain('data-puzzle-watch="pz_01_highland_antiair"');
    expect(html).toContain('data-puzzle-copy="pz_01_highland_antiair"');
    expect(html).toContain('✓ 已复制残局 #1 分享码');
  });

  it('shows completion celebration when all 30 trials are cleared', () => {
    const html = renderPuzzleModalBody({
      open: true,
      activePuzzleId: null,
      completedPuzzles: [...ALL_PUZZLE_IDS],
      puzzleRecords: {},
      inkShards: 500,
    });
    expect(html).toContain('已破阵 30 / 30');
    expect(html).toContain('全 30 关破阵圆满（累计已领 +1280 墨晶）');
    expect(html).not.toContain('首通 +');
  });

  it('renders puzzle honor seals in Records tab and distinct puzzle copy in Unlocks tab', () => {
    const store = new MetaProgressStore(null);
    const metaData = {
      ...store.getData(),
      completedPuzzles: ['pz_01_highland_antiair'] as const,
    };
    const recordsHtml = renderMetaModalBody({
      open: true,
      activeTab: 'records',
      codexSubTab: 'heroes',
      runeFilter: 'all',
      runMode: 'standard',
      isCustomMode: false,
      isPuzzleMode: true,
      todayDailyDate: '2026-12-02',
      dailySeed: 12345,
      metaData,
      unlockedHeroCount: 10,
      unlockedRuneCount: 24,
      activeHeroPoolCount: 16,
      activeRunePoolCount: 40,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(recordsHtml).toContain('残局演武 · 战术破阵印章（1 / 30）');
    expect(recordsHtml).toContain('data-action="meta-open-puzzles"');
    expect(recordsHtml).toContain('#1 高台截风 ✓');

    const fullRecordsHtml = renderMetaModalBody({
      open: true,
      activeTab: 'records',
      codexSubTab: 'heroes',
      runeFilter: 'all',
      runMode: 'standard',
      isCustomMode: false,
      isPuzzleMode: true,
      todayDailyDate: '2026-12-02',
      dailySeed: 12345,
      metaData: {
        ...store.getData(),
        completedPuzzles: [...ALL_PUZZLE_IDS],
      },
      unlockedHeroCount: 10,
      unlockedRuneCount: 24,
      activeHeroPoolCount: 20,
      activeRunePoolCount: 48,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(fullRecordsHtml).toContain('残局演武 · 战术破阵印章（30 / 30）');
    expect(fullRecordsHtml).toContain('🏆 全 30 关圆满破阵！');
    expect(fullRecordsHtml).toContain('#16 双渡双王 ✓');
    expect(fullRecordsHtml).toContain('#20 镜枢绝震 ✓');
    expect(fullRecordsHtml).toContain('#24 余韵绝潮 ✓');
    expect(fullRecordsHtml).toContain('#28 镜渊双律 ✓');
    expect(fullRecordsHtml).toContain('#30 破壳封山 ✓');

    const unlocksHtml = renderMetaModalBody({
      open: true,
      activeTab: 'unlocks',
      codexSubTab: 'heroes',
      runeFilter: 'all',
      runMode: 'standard',
      isCustomMode: false,
      isPuzzleMode: true,
      todayDailyDate: '2026-12-02',
      dailySeed: 12345,
      metaData,
      unlockedHeroCount: 10,
      unlockedRuneCount: 24,
      activeHeroPoolCount: 16,
      activeRunePoolCount: 40,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(unlocksHtml).toContain('当前为残局演武预设阵容');
    expect(unlocksHtml).not.toContain('沙盒奇局公平池');
    expect(unlocksHtml).not.toContain('data-action="apply-pool-restart"');
  });

  it('Block 15 UI: prioritizes puzzle strip over weekly strip on mutator puzzles (#18-#20) and renders mutator badges on puzzle cards', () => {
    // 1) Puzzles with weeklyMutators (#18/#19/#20) must show 'puzzle' strip (with inline mutator chips), never hide behind 'weekly'
    expect(
      resolveTopModeStripKind({
        endlessMode: false,
        hasEndlessAffixes: false,
        hasPuzzle: true,
        hasWeeklyMutators: true,
        skyGuideActive: false,
      }),
    ).toBe('puzzle');
    expect(
      resolveTopModeStripKind({
        endlessMode: false,
        hasEndlessAffixes: false,
        hasPuzzle: false,
        hasWeeklyMutators: true,
        skyGuideActive: false,
      }),
    ).toBe('weekly');
    expect(
      resolveTopModeStripKind({
        endlessMode: true,
        hasEndlessAffixes: true,
        hasPuzzle: false,
        hasWeeklyMutators: true,
        skyGuideActive: false,
      }),
    ).toBe('endless');
    expect(
      resolveTopModeStripKind({
        endlessMode: false,
        hasEndlessAffixes: false,
        hasPuzzle: true,
        hasWeeklyMutators: true,
        skyGuideActive: true,
      }),
    ).toBe('none');
    expect(
      resolveTopModeStripKind({
        endlessMode: false,
        hasEndlessAffixes: false,
        hasPuzzle: false,
        hasWeeklyMutators: false,
        skyGuideActive: false,
      }),
    ).toBe('none');

    // 2) Tag deduplication & boss-compact trimming on mutator puzzles (#17-#20)
    expect(shouldRenderPuzzleStripTag('璇枢回潮', [], false)).toBe(true);
    expect(shouldRenderPuzzleStripTag('璇枢回潮', [], true)).toBe(true);
    expect(shouldRenderPuzzleStripTag('绝机震波', ['绝机震波'], false)).toBe(false);
    expect(shouldRenderPuzzleStripTag('玄盾激锋', ['玄盾激锋'], false)).toBe(false);
    expect(shouldRenderPuzzleStripTag('双规终试', ['绝机震波', '玄盾激锋'], false)).toBe(true);
    expect(shouldRenderPuzzleStripTag('双规终试', ['绝机震波', '玄盾激锋'], true)).toBe(false);

    // 3) Puzzle modal gallery renders mutator badges strictly on mutator cards (#18/#19/#20/#23, not #17/#21/#22/#24)
    const html = renderPuzzleModalBody({
      open: true,
      activePuzzleId: null,
      completedPuzzles: [],
      puzzleRecords: {},
      inkShards: 0,
    });
    const card17 = html.slice(html.indexOf('#17'), html.indexOf('#18'));
    const card20 = html.slice(html.indexOf('#20'), html.indexOf('#21'));
    const card23 = html.slice(html.indexOf('#23'), html.indexOf('#24'));
    const card24 = html.slice(html.indexOf('#24'), html.indexOf('#25'));
    const card28 = html.slice(html.indexOf('#28'), html.indexOf('#29'));
    const card29 = html.slice(html.indexOf('#29'), html.indexOf('#30'));
    const card30 = html.slice(html.indexOf('#30'));
    expect(card17).not.toContain('✦ 绝机震波');
    expect(card17).not.toContain('✦ 玄盾激锋');
    expect(card20).toContain('✦ 绝机震波');
    expect(card20).toContain('✦ 玄盾激锋');
    expect(card23).toContain('✦ 重甲铁壁');
    expect(card24).not.toContain('✦ 重甲铁壁');
    expect(card28).toContain('✦ 蓄势潮涌');
    expect(card28).toContain('✦ 地脉同调');
    expect(card29).toContain('✦ 蚀痕殉爆');
    expect(card29).not.toContain('✦ 破壳斩势');
    expect(card30).toContain('✦ 蚀痕殉爆');
    expect(card30).toContain('✦ 破壳斩势');

    // 4) Map Codex header links all 3 five-map mastery achievements (Block 16 parity)
    const store = new MetaProgressStore(null);
    const mapsHtml = renderMetaModalBody({
      open: true,
      activeTab: 'unlocks',
      codexSubTab: 'maps',
      runeFilter: 'all',
      runMode: 'standard',
      isCustomMode: false,
      isPuzzleMode: false,
      todayDailyDate: '2026-12-03',
      dailySeed: 12345,
      metaData: store.getData(),
      unlockedHeroCount: 10,
      unlockedRuneCount: 24,
      activeHeroPoolCount: 10,
      activeRunePoolCount: 24,
      verifiedRunStatuses: {},
      replayVerifyResult: null,
    });
    expect(mapsHtml).toContain('山河踏遍');
    expect(mapsHtml).toContain('五岭渡劫');
    expect(mapsHtml).toContain('五岳绝顶');
  });
});
