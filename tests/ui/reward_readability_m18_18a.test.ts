import { describe, expect, it } from 'vitest';
import {
  ENDLESS_PACT_DEFS,
  HERO_DEFS,
  RUNE_DEFS,
  RunelineSim,
  getMapDef,
  type EndlessPactId,
  type HeroId,
  type RewardChoice,
  type RuneId,
  type SimSnapshot,
} from '../../src/sim';
import { DEFAULT_KEYBINDINGS } from '../../src/meta/settings';
import { renderHotkeyCheatsheetBody } from '../../src/ui/hotkeyCheatsheet';
import {
  PACT_COST_SHORT,
  computeRewardImpact,
  formatRewardCardDisplay,
  getAscensionEnergySaturation,
  pickRecommendedReward,
  pickRecommendedRewardIndex,
} from '../../src/ui/rewardPreview';

function makeRuneChoice(runeId: RuneId, index = 0): RewardChoice {
  const def = RUNE_DEFS[runeId];
  return {
    index,
    kind: 'rune',
    runeId,
    title: def.name,
    badge: def.rarity === 'epic' ? '玄品符文' : def.rarity === 'rare' ? '灵品符文' : '凡品符文',
    color: def.color,
    headline: def.shortEffect,
    subline: def.desc,
    willStarUp: null,
    synergyDeltas: [],
  };
}

function makeHeroChoice(
  heroId: HeroId,
  index = 0,
  overrides: Partial<RewardChoice> = {},
): RewardChoice {
  const def = HERO_DEFS[heroId];
  return {
    index,
    kind: 'hero',
    heroId,
    title: def.name,
    badge: '新英雄',
    color: def.color,
    headline: `${def.tags.join(' / ')} · 大招「${def.ultName}」`,
    subline: def.passiveDesc,
    willStarUp: null,
    synergyDeltas: [],
    ...overrides,
  };
}

function makePactChoice(pactId: EndlessPactId, index = 0): RewardChoice {
  const def = ENDLESS_PACT_DEFS[pactId];
  return {
    index,
    kind: 'pact',
    pactId,
    title: def.name,
    badge: '无尽奇策',
    color: def.color,
    headline: def.headline,
    subline: def.subline,
    willStarUp: null,
    synergyDeltas: [],
  };
}

describe('M18-18A: <2s 3-Choose-1 Readability, Block 34 Ascension Energy Saturation & Data Truth', () => {
  it('flags Ascension pure-energy rune saturation (Block 34) via 星(4+) or >=2 energy runes and recommends per-cast payoff instead', () => {
    const pureEnergyRunes: readonly RuneId[] = [
      'rune_ult_tri_refund',
      'rune_spring_surge',
      'rune_wave_charge',
      'rune_kill_siphon',
    ];

    // Saturated by 星(4) on ink_tribulation (2s) and abyss_seal (3s)
    const starSatTrib = new RunelineSim(18181, {
      waveSet: 'm1_full',
      difficulty: 'ink_tribulation',
      startWave: 12,
      starterHeroes: ['chizhu', 'xingren', 'shuangxing'],
      bonusTagCounts: { 星: 1 }, // 3 starter 星 heroes + 1 = exact 星(4) boundary
    }).getSnapshot();
    expect(getAscensionEnergySaturation(starSatTrib)).toMatchObject({
      saturated: true,
      windowSec: 2,
      starTier: 4,
    });

    const runeSatAbyss = new RunelineSim(18182, {
      waveSet: 'm1_full',
      difficulty: 'abyss_seal',
      startWave: 12,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      starterRunes: ['rune_spring_surge', 'rune_wave_charge'],
    }).getSnapshot();
    expect(getAscensionEnergySaturation(runeSatAbyss)).toMatchObject({
      saturated: true,
      windowSec: 3,
      energyRuneCount: 2,
    });

    for (const snap of [starSatTrib, runeSatAbyss]) {
      for (const rId of pureEnergyRunes) {
        const choice = makeRuneChoice(rId);
        const impact = computeRewardImpact(choice, snap);
        const disp = formatRewardCardDisplay(choice, snap);
        expect(impact.tone).toBe('warn');
        expect(impact.text.startsWith('⚠')).toBe(true);
        expect(impact.text).toContain('震荡回能已饱和');
        expect(disp.fitTag).toEqual({ label: '⚠ 回能已饱和', tone: 'warn' });
        expect(disp.caveatLine).toContain('转选单发大招/攻坚增伤更优');
      }
      // rune_echo_reservoir & rune_combo_chain remain 'good' with brief caveat note
      expect(computeRewardImpact(makeRuneChoice('rune_combo_chain'), snap).tone).toBe('good');
      expect(formatRewardCardDisplay(makeRuneChoice('rune_combo_chain'), snap).caveatLine).toContain('震荡期优先补单发伤');
      expect(formatRewardCardDisplay(makeRuneChoice('rune_echo_reservoir'), snap).caveatLine).toContain('震荡期优先补单发伤');
    }

    // rune_spring_surge notes overcharge damage transfer when rune_overcharge_amp is owned
    const springAmpSnap = new RunelineSim(18183, {
      waveSet: 'm1_full',
      difficulty: 'ink_tribulation',
      startWave: 12,
      starterHeroes: ['chizhu', 'xingren', 'linyan'],
      bonusTagCounts: { 星: 4 },
      starterRunes: ['rune_overcharge_amp'],
    }).getSnapshot();
    expect(formatRewardCardDisplay(makeRuneChoice('rune_spring_surge'), springAmpSnap).caveatLine).toContain(
      '蓄势+10仍可转伤',
    );

    // Recommendation must pick rare rune_ult_power over saturated epic rune_ult_tri_refund!
    const offer = [
      makeRuneChoice('rune_ult_tri_refund', 0),
      makeRuneChoice('rune_ult_power', 1),
      makeRuneChoice('rune_wave_charge', 2),
    ];
    const rec = pickRecommendedReward(offer, starSatTrib);
    expect(rec).toEqual({ index: 1, reason: '补单发伤' });
    expect(pickRecommendedRewardIndex(offer, starSatTrib)).toBe(1);

    // On Normal (ultResonanceWindowSec === 0) with identical board, NOT saturated
    const normalSameBoard = new RunelineSim(18181, {
      waveSet: 'm1_full',
      difficulty: 'normal',
      startWave: 12,
      starterHeroes: ['chizhu', 'xingren', 'shuangxing'],
      bonusTagCounts: { 星: 1 }, // 3 starter 星 heroes + 1 = exact 星(4) boundary
    }).getSnapshot();
    expect(getAscensionEnergySaturation(normalSameBoard).saturated).toBe(false);
    expect(computeRewardImpact(makeRuneChoice('rune_ult_tri_refund'), normalSameBoard).tone).toBe('good');
    expect(pickRecommendedRewardIndex(offer, normalSameBoard)).toBe(0);
  });

  it('produces concise <=6-char recommendation reasons and lifts tactical hero wave-gap fills above threshold', () => {
    // Stealth wave with zero stealth detection on board -> yingfeng earns 推荐·补反隐
    const stealthSnap = new RunelineSim(18184, {
      waveSet: 'm1_full',
      startWave: 10, // Boss W10 mistqueen / stealth wave
      starterHeroes: ['jinge', 'chizhu', 'xuanpan'],
    }).getSnapshot();
    const gapOffer = [
      makeHeroChoice('yingfeng', 0),
      makeHeroChoice('luodun', 1),
      makeRuneChoice('rune_keen_blade', 2),
    ];
    const gapRec = pickRecommendedReward(gapOffer, stealthSnap);
    expect(gapRec).toEqual({ index: 0, reason: '补反隐' });
    expect(gapRec!.reason.length).toBeLessThanOrEqual(6);

    const starRec = pickRecommendedReward(
      [makeHeroChoice('jinge', 0, { willStarUp: 2 }), makeRuneChoice('rune_ult_power', 1)],
      stealthSnap,
    );
    expect(starRec).toEqual({ index: 0, reason: '直合2★' });

    const dblSynRec = pickRecommendedReward(
      [
        makeHeroChoice('bingzhang', 0, {
          synergyDeltas: [
            { tag: '霜', fromCount: 1, toCount: 2, activatesTier: 2, missingForNext: 2 },
            { tag: '盾', fromCount: 1, toCount: 2, activatesTier: 2, missingForNext: 2 },
          ],
        }),
        makeRuneChoice('rune_ult_power', 1),
      ],
      stealthSnap,
    );
    expect(dblSynRec).toEqual({ index: 0, reason: '双启羁绊' });

    const singleSynRec = pickRecommendedReward(
      [
        makeHeroChoice('luodun', 0, {
          synergyDeltas: [
            { tag: '焰', fromCount: 3, toCount: 4, activatesTier: 4, missingForNext: 2 },
          ],
        }),
        makeRuneChoice('rune_ult_power', 1),
      ],
      stealthSnap,
    );
    expect(singleSynRec).toEqual({ index: 0, reason: '启焰(4)' });
    expect(singleSynRec!.reason.length).toBeLessThanOrEqual(6);
  });

  it('fixes 7/6 full-bench text, duplicate copy counters, bench-copy cues & leading ⚠ warnings', () => {
    const base = new RunelineSim(18185, {
      waveSet: 'm1_full',
      startWave: 8,
      starterHeroes: ['jinge', 'chizhu', 'linyan', 'xuanpan', 'hanfeng', 'xingren', 'shuangxing', 'luodun'],
    }).getSnapshot();

    // Full board + 6/6 bench -> NEVER displays '7/6'
    const fullBenchSnap: SimSnapshot = {
      ...base,
      bench: [
        { instanceId: 101, id: 'moyu', star: 1 },
        { instanceId: 102, id: 'yexing', star: 1 },
        { instanceId: 103, id: 'jinsha', star: 1 },
        { instanceId: 104, id: 'qingsuo', star: 1 },
        { instanceId: 105, id: 'xueya', star: 1 },
        { instanceId: 106, id: 'moxiao', star: 1 },
      ],
    };
    const fullImpact = computeRewardImpact(makeHeroChoice('chigang'), fullBenchSnap);
    expect(fullImpact.text).not.toContain('7/6');
    expect(fullImpact.text).toContain('6/6');
    expect(formatRewardCardDisplay(makeHeroChoice('chigang'), fullBenchSnap).fitTag).toEqual({
      label: '⚠ 备战已满',
      tone: 'warn',
    });

    // Full board + 2/6 bench + duplicate 1★ on board -> shows 3/6 & 1→2/3
    const dupBenchSnap: SimSnapshot = {
      ...base,
      bench: [
        { instanceId: 101, id: 'moyu', star: 1 },
        { instanceId: 102, id: 'yexing', star: 1 },
      ],
    };
    const dupImpact = computeRewardImpact(makeHeroChoice('jinge'), dupBenchSnap);
    expect(dupImpact.text).toContain('3/6');
    expect(dupImpact.text).toContain('1→2/3');

    // Open slot + 1★ copy already on bench -> notes 已有备战1★(2/3)
    const openBase = new RunelineSim(18186, {
      waveSet: 'm1_full',
      startWave: 4,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
    }).getSnapshot();
    const withBenchCopy: SimSnapshot = {
      ...openBase,
      bench: [{ instanceId: 201, id: 'moyu', star: 1 }],
    };
    expect(computeRewardImpact(makeHeroChoice('moyu'), withBenchCopy).text).toContain('已有备战1★(2/3)');

    // Fill every highland slot with highland-ideal heroes so unowned xueya is idealSaturated
    const mapSlots = getMapDef('youjian_ravine').slots;
    const satHighland = new RunelineSim(18187, {
      waveSet: 'm1_full',
      difficulty: 'ink_tribulation',
      mapId: 'youjian_ravine', // 2 highland slots total
      startWave: 5,
      starterHeroes: ['hanfeng', 'xingren', 'yingfeng'],
    }).getSnapshot();
    const hiHeroA = satHighland.heroes.find((h) => h.id === 'hanfeng')!;
    const hiHeroB = satHighland.heroes.find((h) => h.id === 'xingren')!;
    const hiIndices = mapSlots.map((ms, i) => (ms.terrain === 'highland' ? i : -1)).filter((i) => i >= 0);
    const allHighlandFilled: SimSnapshot = {
      ...satHighland,
      slots: satHighland.slots.map((s, idx) =>
        idx === hiIndices[0] ? hiHeroA : idx === hiIndices[1] ? hiHeroB : s,
      ),
    };
    const satHeroText = computeRewardImpact(makeHeroChoice('xueya'), allHighlandFilled).text;
    expect(satHeroText.startsWith('⚠绝配位已满')).toBe(true);

    const gateSnap = new RunelineSim(18188, {
      waveSet: 'm1_full',
      startWave: 6,
      starterHeroes: ['jinge', 'chizhu', 'luodun'],
      weeklyMutators: ['mut_gate_crescendo'],
    }).getSnapshot();
    const knockText = computeRewardImpact(makeRuneChoice('rune_choke_knock'), gateSnap).text;
    expect(knockText.startsWith('⚠')).toBe(true);
    expect(knockText).toContain('⚠ 临关绝斩勿在前段<42%早推');
  });

  it('repairs the 3 false fitTag warn labels & exposes compact PACT_COST_SHORT badges', () => {
    // 1) pact_ember_frenzy: 20/20 HP + 95% crit -> ⚠ 暴击满限 (not ⚠ 血限告急)
    const critCapSnap = new RunelineSim(18189, {
      waveSet: 'm1_full',
      startWave: 10,
      starterHeroes: ['yingfeng', 'moxiao'],
      bonusTagCounts: { 锋: 6, 影: 6 },
      starterRunes: ['rune_crit_edge', 'rune_keen_blade'],
    }).getSnapshot();
    const fullHpCritCap: SimSnapshot = { ...critCapSnap, baseHp: 20, maxBaseHp: 20 };
    expect(formatRewardCardDisplay(makePactChoice('pact_ember_frenzy'), fullHpCritCap).fitTag).toEqual({
      label: '⚠ 暴击满限',
      tone: 'warn',
    });

    // Low maxBaseHp (10 -> 7 <= 8) with low crit -> still ⚠ 血限告急
    const lowCapSnap: SimSnapshot = {
      ...new RunelineSim(18190, { waveSet: 'm1_full', startWave: 5, starterHeroes: ['jinge'] }).getSnapshot(),
      baseHp: 8,
      maxBaseHp: 10,
    };
    expect(formatRewardCardDisplay(makePactChoice('pact_ember_frenzy'), lowCapSnap).fitTag).toEqual({
      label: '⚠ 血限告急',
      tone: 'warn',
    });

    // 2) pact_dual_echo at low shield cap + low HP -> ⚠ 盾限告急
    const lowShieldSnap: SimSnapshot = {
      ...new RunelineSim(18191, { waveSet: 'm1_full', startWave: 10, starterHeroes: ['jinge'] }).getSnapshot(),
      baseHp: 8,
      maxBaseHp: 20,
      endlessPacts: ['pact_dual_echo', 'pact_dual_echo'],
    };
    expect(formatRewardCardDisplay(makePactChoice('pact_dual_echo'), lowShieldSnap).fitTag).toEqual({
      label: '⚠ 盾限告急',
      tone: 'warn',
    });

    // 3) rune_jade_repair damaged HP (10/20) under mut_glass_cannon -> ⚠ 护盾无增 (not ⚠ 满血溢出)
    const glassBase = new RunelineSim(18192, {
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_glass_cannon'],
    }).getSnapshot();
    const damagedGlass: SimSnapshot = { ...glassBase, baseHp: 5, maxBaseHp: 10 };
    expect(formatRewardCardDisplay(makeRuneChoice('rune_jade_repair'), damagedGlass).fitTag).toEqual({
      label: '⚠ 护盾无增',
      tone: 'warn',
    });

    // Compact pact cost badges for all 7 costly pacts
    expect(Object.keys(PACT_COST_SHORT)).toHaveLength(7);
    expect(PACT_COST_SHORT.pact_ember_frenzy).toBe('阵眼-3血');
    expect(PACT_COST_SHORT.pact_tag_imprint).toBeUndefined();
  });

  it('documents 1/2/3 reward quick-pick fallback in cheatsheet only when Digit1..3 are unbound', () => {
    const defaultHtml = renderHotkeyCheatsheetBody({
      open: true,
      keybindings: DEFAULT_KEYBINDINGS,
      highContrastSymbols: false,
      inReplay: false,
    });
    expect(defaultHtml).toContain('亦支持 1/2/3');

    const boundDigitHtml = renderHotkeyCheatsheetBody({
      open: true,
      keybindings: { ...DEFAULT_KEYBINDINGS, reward1: 'Digit1' },
      highContrastSymbols: false,
      inReplay: false,
    });
    expect(boundDigitHtml).not.toContain('亦支持 1/2/3');

    const boundRerollDigitHtml = renderHotkeyCheatsheetBody({
      open: true,
      keybindings: { ...DEFAULT_KEYBINDINGS, rerollReward: 'Digit2' },
      highContrastSymbols: false,
      inReplay: false,
    });
    expect(boundRerollDigitHtml).not.toContain('亦支持 1/2/3');
  });
});
