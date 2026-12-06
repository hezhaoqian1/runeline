import { describe, expect, it } from 'vitest';
import { ALL_ENEMY_IDS, ALL_HERO_IDS, ALL_PUZZLE_IDS, ALL_RUNE_IDS } from '../../src/sim';
import { MetaProgressStore, type MetaProgressData } from '../../src/meta/storage';
import {
  expandCodexSearchGroups,
  isAchievementFilter,
  isEnemyCodexFilter,
  isHeroCodexFilter,
  isRuneCodexFilter,
  renderMetaCodexResults,
  renderMetaModalBody,
  type MetaModalViewState,
} from '../../src/ui/metaModal';
import { renderPuzzleModalBody, renderPuzzleModalResults } from '../../src/ui/puzzleModal';

function createFreshMeta(): MetaProgressData {
  return structuredClone(new MetaProgressStore().getData());
}

function makeMetaState(overrides: Partial<MetaModalViewState> = {}): MetaModalViewState {
  const metaData = createFreshMeta();
  return {
    open: true,
    activeTab: 'unlocks',
    codexSubTab: 'heroes',
    runeFilter: 'all',
    achievementFilter: 'all',
    runMode: 'standard',
    todayDailyDate: '2026-12-06',
    dailySeed: 20261206,
    currentWeeklyKey: '2026-W49',
    metaData,
    unlockedHeroCount: 10,
    unlockedRuneCount: 24,
    activeHeroPoolCount: 10,
    activeRunePoolCount: 24,
    verifiedRunStatuses: {},
    replayVerifyResult: null,
    ...overrides,
  };
}

describe('M18-17: Codex, Achievements & Puzzles Search/Filter, Density & Block 31 Parity', () => {
  it('validates new hero/rune/enemy/achievement filter guards and synonym search expansion', () => {
    expect(isHeroCodexFilter('affordable')).toBe(true);
    expect(isHeroCodexFilter('焰')).toBe(true);
    expect(isHeroCodexFilter('highland')).toBe(true);
    expect(isHeroCodexFilter('invalid')).toBe(false);

    expect(isRuneCodexFilter('affordable')).toBe(true);
    expect(isRuneCodexFilter('epic')).toBe(true);
    expect(isRuneCodexFilter('rare')).toBe(true);
    expect(isRuneCodexFilter('common')).toBe(true);

    expect(isEnemyCodexFilter('flying')).toBe(true);
    expect(isEnemyCodexFilter('stealth')).toBe(true);
    expect(isEnemyCodexFilter('shield')).toBe(true);
    expect(isEnemyCodexFilter('bad')).toBe(false);

    expect(isAchievementFilter('near')).toBe(true);

    const flameGroups = expandCodexSearchGroups('焰');
    expect(flameGroups[0]).toContain('灼烧');
    const stealthGroups = expandCodexSearchGroups('隐身');
    expect(stealthGroups[0]).toContain('潜行');
    const shieldGroups = expandCodexSearchGroups('破盾');
    expect(shieldGroups[0]).toContain('墨盾');
  });

  it('hoists repeated discovery boxes into 1 legend note, adds affordable counts & supports tag/terrain/search filters on Heroes & Runes', () => {
    const fresh = makeMetaState();
    const heroHtml = renderMetaModalBody(fresh);
    // Exact 1 hoisted legend instead of 21 repeated yellow boxes
    expect(heroHtml.match(/data-role="hero-discover-legend"/g)?.length).toBe(1);
    expect(heroHtml).toContain('点亮条件：开局点将或波后招募上阵 1 次');
    expect(heroHtml).not.toContain('class="codex-discover-hint"');
    // Fresh save (60 ink shards) shows affordable badge on sub-tab & hero filter chip
    expect(heroHtml).toContain('class="codex-afford-dot"');
    expect(heroHtml).toContain('data-hero-filter="affordable"');
    expect(heroHtml).toContain('data-codex-hero="xingren"');

    // Exact 7-7-7 terrain & 7 synergy tag symmetry via heroFilter
    const highlandRes = renderMetaCodexResults(makeMetaState({ heroFilter: 'highland' }))!;
    const chokeRes = renderMetaCodexResults(makeMetaState({ heroFilter: 'choke' }))!;
    const springRes = renderMetaCodexResults(makeMetaState({ heroFilter: 'spring' }))!;
    expect([highlandRes.matchCount, chokeRes.matchCount, springRes.matchCount]).toEqual([7, 7, 7]);
    expect(renderMetaCodexResults(makeMetaState({ heroFilter: '焰' }))!.matchCount).toBe(7);

    // Hero affordable sorts cheapest unlockCost first; locked keeps milestone order
    const richMeta: MetaProgressData = { ...createFreshMeta(), inkShards: 999 };
    const heroAff = renderMetaCodexResults(
      makeMetaState({ metaData: richMeta, heroFilter: 'affordable' }),
    )!;
    const heroCosts = [...heroAff.resultsHtml.matchAll(/消耗 (\d+) 墨晶/g)].map((m) => Number(m[1]));
    expect(heroCosts.length).toBeGreaterThan(2);
    for (let i = 1; i < heroCosts.length; i++) {
      expect(heroCosts[i]!).toBeGreaterThanOrEqual(heroCosts[i - 1]!);
    }
    const heroLocked = renderMetaCodexResults(makeMetaState({ heroFilter: 'locked' }))!;
    const lockedIds = [...heroLocked.resultsHtml.matchAll(/data-codex-hero="([^"]+)"/g)].map((m) => m[1]);
    expect(lockedIds[0]).toBe('xingren');

    // Empty-state reset buttons on affordable with 0 shards & all-unlocked copy
    const brokeMeta: MetaProgressData = { ...createFreshMeta(), inkShards: 0 };
    const brokeHero = renderMetaCodexResults(makeMetaState({ metaData: brokeMeta, heroFilter: 'affordable' }))!;
    expect(brokeHero.resultsHtml).toContain('当前墨晶暂不足以解锁新英雄');
    expect(brokeHero.resultsHtml).toContain('data-action="reset-codex-filters"');
    const brokeRune = renderMetaCodexResults(
      makeMetaState({ codexSubTab: 'runes', metaData: brokeMeta, runeFilter: 'affordable' }),
    )!;
    expect(brokeRune.resultsHtml).toContain('当前墨晶暂不足以解锁新符文');
    expect(brokeRune.resultsHtml).toContain('data-action="reset-codex-filters"');
    const allUnlockedMeta: MetaProgressData = {
      ...createFreshMeta(),
      manualUnlockedHeroes: [...ALL_HERO_IDS],
      manualUnlockedRunes: [...ALL_RUNE_IDS],
    };
    expect(
      renderMetaCodexResults(makeMetaState({ metaData: allUnlockedMeta, heroFilter: 'affordable' }))!
        .resultsHtml,
    ).toContain(`全部 ${ALL_HERO_IDS.length} 名英雄均已解锁`);
    expect(
      renderMetaCodexResults(
        makeMetaState({ codexSubTab: 'runes', metaData: allUnlockedMeta, runeFilter: 'affordable' }),
      )!.resultsHtml,
    ).toContain(`全部 ${ALL_RUNE_IDS.length} 块符文均已解锁`);

    // XSS escaping on searchQuery input attribute
    const xssPayload = '"><img src=x onerror=1>';
    const xssHeroHtml = renderMetaModalBody(makeMetaState({ searchQuery: xssPayload }));
    expect(xssHeroHtml).not.toContain('<img src=x');
    expect(xssHeroHtml).toContain('&quot;&gt;&lt;img src=x onerror=1&gt;');

    // Runes: exact 52 cards under 'all', hoisted legend, category/rarity counts, synonym search ('焰' hits burn runes)
    const runeHtml = renderMetaModalBody(makeMetaState({ codexSubTab: 'runes' }));
    expect(runeHtml.match(/data-codex-rune="/g)?.length).toBe(ALL_RUNE_IDS.length);
    expect(runeHtml.match(/data-role="rune-discover-legend"/g)?.length).toBe(1);
    expect(runeHtml).toContain('点亮条件：波后三选一拾取 1 次');
    expect(runeHtml).toContain('机制 (27)');
    expect(runeHtml).toContain('玄品 (15)');
    const burnSearch = renderMetaCodexResults(
      makeMetaState({ codexSubTab: 'runes', searchQuery: '焰' }),
    )!;
    expect(burnSearch.matchCount).toBeGreaterThanOrEqual(4);
    expect(burnSearch.resultsHtml).toContain('rune_cinder_oil');

    // Affordable rune filter sorts cheapest first
    const affRes = renderMetaCodexResults(
      makeMetaState({ codexSubTab: 'runes', runeFilter: 'affordable' }),
    )!;
    expect(affRes.matchCount).toBeGreaterThan(0);
    const costs = [...affRes.resultsHtml.matchAll(/消耗 (\d+) 墨晶/g)].map((m) => Number(m[1]));
    for (let i = 1; i < costs.length; i++) {
      expect(costs[i]!).toBeGreaterThanOrEqual(costs[i - 1]!);
    }
  });

  it('prevents spoilers in Enemy Codex trait filters & search for undiscovered enemies', () => {
    const fresh = makeMetaState({ codexSubTab: 'enemies' });
    // Undiscovered flying/stealth/shield enemies must NOT leak via trait filter or search
    expect(renderMetaCodexResults({ ...fresh, enemyFilter: 'flying' })!.matchCount).toBe(0);
    expect(renderMetaCodexResults({ ...fresh, enemyFilter: 'stealth' })!.matchCount).toBe(0);
    expect(renderMetaCodexResults({ ...fresh, enemyFilter: 'shield' })!.matchCount).toBe(0);
    expect(renderMetaCodexResults({ ...fresh, searchQuery: '风纸蛾' })!.matchCount).toBe(0);
    expect(renderMetaCodexResults({ ...fresh, enemyFilter: 'undiscovered', searchQuery: '风纸蛾' })!.matchCount).toBe(0);

    // Once discovered, trait filters & search find them (including banner_spirit via '护盾')
    const meta: MetaProgressData = {
      ...createFreshMeta(),
      discoveredEnemies: ['gale_moth', 'mist_shade', 'banner_spirit'],
    };
    const discState = makeMetaState({ codexSubTab: 'enemies', metaData: meta });
    expect(renderMetaCodexResults({ ...discState, enemyFilter: 'flying' })!.matchCount).toBe(1);
    expect(renderMetaCodexResults({ ...discState, enemyFilter: 'stealth' })!.matchCount).toBe(1);
    expect(renderMetaCodexResults({ ...discState, enemyFilter: 'shield' })!.matchCount).toBe(1);
    expect(renderMetaCodexResults({ ...discState, searchQuery: '风纸蛾' })!.matchCount).toBe(1);
    expect(renderMetaCodexResults({ ...discState, searchQuery: '护盾' })!.resultsHtml).toContain('banner_spirit');
    expect(renderMetaCodexResults({ ...discState, enemyFilter: 'boss' })!.resultsHtml).toContain(
      'data-role="enemy-boss-grid"',
    );

    // When all enemies are discovered, 'undiscovered' shows clear completion copy
    const allDiscMeta: MetaProgressData = { ...createFreshMeta(), discoveredEnemies: [...ALL_ENEMY_IDS] };
    expect(
      renderMetaCodexResults(makeMetaState({ codexSubTab: 'enemies', metaData: allDiscMeta, enemyFilter: 'undiscovered' }))!
        .resultsHtml,
    ).toContain('均已点亮');
  });

  it('surfaces Top-3 achievement spotlight without duplicating data-codex-ach, sorts actionable locked goals first, and shows Block 31 五岭余潮 & 日课三捷 progress', () => {
    const meta: MetaProgressData = {
      ...createFreshMeta(),
      victories: 3,
      bestWave: 30,
      bestEndlessWave: 46,
      bestEndlessByMap: {
        qingya_trail: 46,
        youjian_ravine: 42,
        star_summit: 40,
        ink_spiral: 36,
        mirror_crossing: 32,
      },
      unlockedAchievements: ['ach_six_synergy', 'ach_codex_half'],
      dailyRecords: {
        '2026-12-04': { dateKey: '2026-12-04', mapId: 'qingya_trail', seed: 1, victory: true, waveReached: 30, totalWaves: 30, baseHp: 18, perfectUlts: 10, stateHash: 'h1', updatedAt: 1701691200000 },
        '2026-12-05': { dateKey: '2026-12-05', mapId: 'star_summit', seed: 2, victory: true, waveReached: 30, totalWaves: 30, baseHp: 17, perfectUlts: 12, stateHash: 'h2', updatedAt: 1701777600000 },
      },
    };

    const achHtml = renderMetaModalBody(makeMetaState({ codexSubTab: 'achievements', metaData: meta }));
    expect(achHtml).toContain('class="meta-unlock-bar compact"');
    expect(achHtml).toContain('data-role="ach-next-strip"');
    // Spotlight uses data-ach-spotlight, never duplicating data-codex-ach (38 unique cards)
    expect(achHtml.match(/data-codex-ach="/g)?.length).toBe(38);
    expect(achHtml.match(/data-ach-spotlight="/g)?.length).toBe(3);
    // First rendered card in 'all' must be locked (actionable), NOT already-unlocked, and never '即将达成 100%'
    const firstUnlockedAttr = achHtml.match(/data-codex-ach="[^"]+"\s+data-unlocked="(\d)"/)?.[1];
    expect(firstUnlockedAttr).toBe('0');
    expect(achHtml).not.toContain('即将达成 100%');
    // readyClaim (bestWave=30 / victories=3 un-claimed) appears before partial-progress cards and before unlocked cards
    const unlockedFlags = [...achHtml.matchAll(/data-codex-ach="[^"]+"\s+data-unlocked="(\d)"/g)].map(
      (m) => m[1],
    );
    const firstUnlockedIdx = unlockedFlags.indexOf('1');
    expect(firstUnlockedIdx).toBeGreaterThan(0);
    expect(unlockedFlags.slice(firstUnlockedIdx).every((f) => f === '1')).toBe(true);

    // Empty 'near' achievement filter MUST render reset-codex-filters button
    const emptyNear = renderMetaCodexResults(
      makeMetaState({ codexSubTab: 'achievements', achievementFilter: 'near' }),
    )!;
    expect(emptyNear.matchCount).toBe(0);
    expect(emptyNear.resultsHtml).toContain('data-action="reset-codex-filters"');

    // Records tab: 演武过半 ✓ parity when 16 <= completedPuzzles < 32
    const halfPuzzleMeta: MetaProgressData = {
      ...meta,
      completedPuzzles: ALL_PUZZLE_IDS.slice(0, 16),
    };
    expect(renderMetaModalBody(makeMetaState({ activeTab: 'records', metaData: halfPuzzleMeta }))).toContain(
      '成就「演武过半」✓',
    );

    // Records tab: 五岭余潮 3/5 + 日课三捷 2/3 + preserves '青崖 · W46' substring
    const recHtml = renderMetaModalBody(makeMetaState({ activeTab: 'records', metaData: meta }));
    expect(recHtml).toContain('成就「五岭余潮」3/5 达W40');
    expect(recHtml).toContain('青崖 · W46 ✓');
    expect(recHtml).toContain('成就「日课三捷」2/3');
    expect(recHtml).toContain('成就「演武过半」0/16');

    // Maps tab: memo metaModal.ts:814 & header mention 五岭余潮 3/5
    const mapHtml = renderMetaModalBody(makeMetaState({ codexSubTab: 'maps', metaData: meta }));
    expect(mapHtml).toContain('五岭余潮');
    expect(mapHtml).toContain('3/5');
  });

  it('filters 32 Puzzle Trials via focus-safe renderPuzzleModalResults search without breaking default markup', () => {
    const base = {
      open: true,
      activePuzzleId: null,
      completedPuzzles: [],
      puzzleRecords: {},
      inkShards: 120,
    };
    const body = renderPuzzleModalBody(base);
    expect(body).toContain('data-puzzle-search="1"');
    expect(body).toContain('data-role="puzzle-results"');
    expect(renderPuzzleModalResults({ ...base, searchQuery: '#31' }).matchCount).toBe(1);
    expect(renderPuzzleModalResults({ ...base, searchQuery: '连阵交锋' }).resultsHtml).toContain(
      'pz_31_crossfire_tempo_relay',
    );
    expect(renderPuzzleModalResults({ ...base, searchQuery: '星台' }).matchCount).toBeGreaterThanOrEqual(4);
    const xssPuzzle = renderPuzzleModalBody({ ...base, searchQuery: '"><img src=x onerror=1>' });
    expect(xssPuzzle).not.toContain('<img src=x');
    expect(xssPuzzle).toContain('&quot;&gt;&lt;img src=x onerror=1&gt;');
  });
});
