import { describe, expect, it } from 'vitest';
import { ALL_PUZZLE_IDS, PUZZLE_TRIAL_DEFS } from '../../src/sim';
import { MetaProgressStore } from '../../src/meta/storage';
import { renderMetaModalBody } from '../../src/ui/metaModal';
import { renderPuzzleModalBody } from '../../src/ui/puzzleModal';
import { renderCustomModalBody } from '../../src/ui/customModal';
import { defaultCustomChallengeConfig } from '../../src/meta/customChallenge';
import { resolveTopModeStripKind, shouldRenderPuzzleStripTag } from '../../src/ui/hud';

describe('M13-3b / M14-1 / Block 6 / Block 12 / Block 15 / Block 19 / Block 22 / Block 26 / Block 29 / Block 39: Puzzle Trials Gallery & MetaModal Integration (残局演武)', () => {
  it('renders all 34 trials with remaining ink-shard summary and start buttons', () => {
    const html = renderPuzzleModalBody({
      open: true,
      activePuzzleId: null,
      completedPuzzles: [],
      puzzleRecords: {},
      inkShards: 120,
    });
    expect(html).toContain('已破阵 0 / 34');
    expect(html).toContain('剩余首通可领 +1520 墨晶');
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
    expect(html).toContain('已破阵 2 / 34');
    expect(html).toContain('剩余首通可领 +1475 墨晶（已领 45）');
    expect(html).toContain('data-action="puzzle-exit-standard"');
    expect(html).toContain('class="puzzle-card active" data-puzzle-card="pz_03_boss_interrupt"');
    expect(html).toContain('✓ 已破阵');
    expect(html).toContain('↻ 重开本关');
    expect(html).toContain('最佳：阵眼 <b>3/3</b> · 绝机 <b>2</b> · <b>15.0s</b>');
    expect(html).toContain('data-puzzle-watch="pz_01_highland_antiair"');
    expect(html).toContain('data-puzzle-copy="pz_01_highland_antiair"');
    expect(html).toContain('✓ 已复制残局 #1 分享码');
  });

  it('shows completion celebration when all 34 trials are cleared', () => {
    const html = renderPuzzleModalBody({
      open: true,
      activePuzzleId: null,
      completedPuzzles: [...ALL_PUZZLE_IDS],
      puzzleRecords: {},
      inkShards: 500,
    });
    expect(html).toContain('已破阵 34 / 34');
    expect(html).toContain('全 34 关破阵圆满（累计已领 +1520 墨晶）');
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
    expect(recordsHtml).toContain('残局演武 · 战术破阵印章（1 / 34）');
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
    expect(fullRecordsHtml).toContain('残局演武 · 战术破阵印章（34 / 34）');
    expect(fullRecordsHtml).toContain('🏆 全 34 关圆满破阵！');
    expect(fullRecordsHtml).toContain('#16 双渡双王 ✓');
    expect(fullRecordsHtml).toContain('#20 镜枢绝震 ✓');
    expect(fullRecordsHtml).toContain('#24 余韵绝潮 ✓');
    expect(fullRecordsHtml).toContain('#28 镜渊双律 ✓');
    expect(fullRecordsHtml).toContain('#30 破壳封山 ✓');
    expect(fullRecordsHtml).toContain('#31 连阵交锋 ✓');
    expect(fullRecordsHtml).toContain('#32 临关伏斩 ✓');
    expect(fullRecordsHtml).toContain('#33 幽泉碎盾 ✓');
    expect(fullRecordsHtml).toContain('#34 双王留断 ✓');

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
    expect(shouldRenderPuzzleStripTag('异将接力', ['连阵交锋'], false)).toBe(true);
    expect(shouldRenderPuzzleStripTag('后段伏斩', ['临关绝斩'], false)).toBe(true);
    expect(shouldRenderPuzzleStripTag('控场碎盾', ['绝机震波'], false)).toBe(true);
    expect(shouldRenderPuzzleStripTag('双王留断', [], false)).toBe(true);

    // 3) Puzzle modal gallery renders mutator badges strictly on mutator cards (#18-#20/#23/#25-#33, not #17/#21/#22/#24/#34)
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
    const card30 = html.slice(html.indexOf('#30'), html.indexOf('#31'));
    const card31 = html.slice(html.indexOf('#31'), html.indexOf('#32'));
    const card32 = html.slice(html.indexOf('#32'), html.indexOf('#33'));
    const card33 = html.slice(html.indexOf('#33'), html.indexOf('#34'));
    const card34 = html.slice(html.indexOf('#34'));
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
    expect(card31).toContain('✦ 连阵交锋');
    expect(card31).not.toContain('✦ 临关绝斩');
    expect(card32).toContain('✦ 临关绝斩');
    expect(card32).not.toContain('✦ 连阵交锋');
    expect(card33).toContain('✦ 绝机震波');
    expect(card33).not.toContain('✦ 临关绝斩');
    expect(card34).not.toContain('✦ 绝机震波');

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

  it('M18-13: Puzzle Gallery filters, next-uncleared CTA & anti-spoiler hint disclosure + Custom Workshop color filters, selected tray & bottom launch bar', () => {
    // 1) Puzzle Gallery: next-uncleared CTA skips #1/#2 and targets #3; spoiler hint sits inside <details>
    const pzAll = renderPuzzleModalBody({
      open: true,
      activePuzzleId: null,
      completedPuzzles: ['pz_01_highland_antiair', 'pz_02_frost_flame_combo'],
      puzzleRecords: {},
      inkShards: 300,
    });
    expect(pzAll).toContain('data-role="puzzle-next-cta"');
    expect(pzAll).toContain('▶ 挑战下一关：#3 红警破招');
    expect(pzAll).toContain('data-role="puzzle-filter-bar"');
    expect(pzAll).toContain('未破阵 (32)');
    expect(pzAll).toContain('已破阵 (2)');
    expect(pzAll).toContain('<details class="puzzle-hint-disclosure">');
    expect(pzAll).toContain('💡 查看破阵提示');

    // Filter to cleared -> strictly 2 cards rendered
    const pzCleared = renderPuzzleModalBody({
      open: true,
      activePuzzleId: null,
      completedPuzzles: ['pz_01_highland_antiair', 'pz_02_frost_flame_combo'],
      puzzleRecords: {},
      inkShards: 300,
      filter: 'cleared',
    });
    expect(pzCleared.match(/data-puzzle-card="/g)?.length).toBe(2);
    expect(pzCleared).toContain('data-puzzle-card="pz_01_highland_antiair"');
    expect(pzCleared).not.toContain('data-puzzle-card="pz_03_boss_interrupt"');

    // Filter to mutators -> only mutator-enabled puzzles rendered
    const pzMut = renderPuzzleModalBody({
      open: true,
      activePuzzleId: null,
      completedPuzzles: [],
      puzzleRecords: {},
      inkShards: 0,
      filter: 'mutators',
    });
    const expectedMutCount = ALL_PUZZLE_IDS.filter(
      (id) => (PUZZLE_TRIAL_DEFS[id].weeklyMutators?.length ?? 0) > 0,
    ).length;
    expect(pzMut.match(/data-puzzle-card="/g)?.length).toBe(expectedMutCount);

    // All 34 cleared -> omits next-uncleared CTA and shows empty state under 'todo'
    const pzDoneTodo = renderPuzzleModalBody({
      open: true,
      activePuzzleId: null,
      completedPuzzles: [...ALL_PUZZLE_IDS],
      puzzleRecords: {},
      inkShards: 500,
      filter: 'todo',
    });
    expect(pzDoneTodo).not.toContain('data-role="puzzle-next-cta"');
    expect(pzDoneTodo).toContain('当前筛选下暂无残局');

    // 2) Custom Challenge Workshop: selected-rules tray, intensity badge, color filter & sticky bottom launch
    const customAsc = renderCustomModalBody({
      open: true,
      draftConfig: {
        ...defaultCustomChallengeConfig(20261212),
        mapId: 'mirror_crossing',
        difficulty: 'ink_tribulation',
        mutators: ['mut_execution_window', 'mut_ideal_resonance'],
      },
      statusMessage: '',
      mutatorFilter: 'selected',
    });
    expect(customAsc).toContain('data-role="custom-mut-filter"');
    expect(customAsc).toContain('data-role="custom-selected-tray"');
    expect(customAsc).toContain('高难试炼'); // tier 2 (+1) + 2 muts = 3 -> 高难试炼
    expect(customAsc).toContain('激活地脉「镜湖双映脉」');
    expect(customAsc).toContain('data-action="custom-random-mutators"');
    expect(customAsc).toContain('data-action="custom-clear-mutators"');
    expect(customAsc).toContain('data-role="custom-bottom-bar"');
    expect(customAsc).toContain('data-action="custom-start-run-bottom"');
    // Under mutatorFilter: 'selected', strictly 2 mutator cards render (each showing counterHint)
    expect(customAsc.match(/class="custom-mutator-btn /g)?.length).toBe(2);
    expect(customAsc).toContain('class="custom-mutator-counter"');

    // M18-16: Custom Workshop exposes exact 18 mutators (6 cyan / 6 gold / 6 vermilion) incl. Block 28
    const customAll = renderCustomModalBody({
      open: true,
      draftConfig: defaultCustomChallengeConfig(20261212),
      statusMessage: '',
      mutatorFilter: 'all',
    });
    expect(customAll).toContain('全部 (18)');
    expect(customAll).toContain('青·战术 (6)');
    expect(customAll).toContain('金·地脉 (6)');
    expect(customAll).toContain('朱·高压 (6)');
    expect(customAll).toContain('data-custom-mutator="mut_crossfire_tempo"');
    expect(customAll).toContain('data-custom-mutator="mut_gate_crescendo"');
  });
});
