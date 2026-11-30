import { describe, expect, it } from 'vitest';
import {
  ALL_ENDLESS_PACT_IDS,
  ALL_HERO_IDS,
  ENDLESS_AFFIX_DEFS,
  ENDLESS_PACT_DEFS,
  HERO_DEFS,
  RunelineSim,
  TICK_RATE,
  type RewardChoice,
  type SimSnapshot,
} from '../../src/sim';
import {
  computeDraftCandidatePreview,
  computeRewardDeltaChips,
  computeRewardImpact,
  formatRewardContextPills,
  formatRewardContextStrip,
  getRewardCardMeta,
  pickRecommendedRewardIndex,
} from '../../src/ui/rewardPreview';

describe('M5-2: Post-wave 3-choose-1 2-second readability preview & live impact pills', () => {
  it('computes live terrain, burn/frost/2★ counts, overlap warnings, HP heal & blood-pact impacts', () => {
    const sim = new RunelineSim(5201, {
      starterHeroes: ['jinge', 'linyan'], // jinge on highland(0), linyan on choke(1) -> 1 highland, 1 choke, 0 spring, 0 burn, 1 frost
      bonusTagCounts: { 影: 6 },
    });
    const snap = sim.getSnapshot();

    // Context strip shows exact HP, terrain distribution, and active synergies
    const strip = formatRewardContextStrip(snap);
    expect(strip).toContain('阵眼 20/20');
    expect(strip).toContain('上阵 2/8（高台1/隘口1/泉眼0）');
    expect(strip).toContain('影(6)');

    const makeRuneChoice = (runeId: NonNullable<RewardChoice['runeId']>): RewardChoice => ({
      index: 0,
      kind: 'rune',
      runeId,
      title: runeId,
      badge: '灵品符文',
      color: 'gold',
      headline: '',
      subline: '',
      willStarUp: null,
      synergyDeltas: [],
    });

    // Highland rune sees 1 highland hero -> good; Spring rune sees 0 spring heroes -> warn
    const hiImpact = computeRewardImpact(makeRuneChoice('rune_highland_crown'), snap);
    expect(hiImpact.tone).toBe('good');
    expect(hiImpact.text).toContain('高台受益：1 名');

    const spImpact = computeRewardImpact(makeRuneChoice('rune_spring_surge'), snap);
    expect(spImpact.tone).toBe('warn');
    expect(spImpact.text).toContain('泉眼 0 名');

    // Burn rune warns when 0 burn heroes deployed; frost rune confirms 1 frost hero
    expect(computeRewardImpact(makeRuneChoice('rune_cinder_oil'), snap).tone).toBe('warn');
    const frostImpact = computeRewardImpact(makeRuneChoice('rune_deep_frost'), snap);
    expect(frostImpact.tone).toBe('good');
    expect(frostImpact.text).toContain('冰控英雄：1 名');

    // Execute seal warns when 影(6) 18% execute already overrides its 7% threshold
    const execImpact = computeRewardImpact(makeRuneChoice('rune_execute_seal'), snap);
    expect(execImpact.tone).toBe('warn');
    expect(execImpact.text).toContain('影(6)');

    // Blood pact warns when HP > 12, and Jade Repair warns when already at full HP
    expect(computeRewardImpact(makeRuneChoice('rune_blood_pact'), snap).tone).toBe('warn');
    const healFull = computeRewardImpact(makeRuneChoice('rune_jade_repair'), snap);
    expect(healFull.tone).toBe('warn');
    expect(healFull.text).toContain('满血');

    // Star resonance warns with 0 2★ heroes
    expect(computeRewardImpact(makeRuneChoice('rune_star_resonance'), snap).tone).toBe('warn');
  });

  it('expands star-up & emblem synergy headlines, handles existing 2★, and suppresses noisy unchanged delta chips', () => {
    // 1) Duplicate hero on board: suppresses unchanged muted delta chips -> single note chip
    const simDup = new RunelineSim(5202, {
      starterHeroes: ['jinge', 'jinge', 'jinge', 'chizhu'], // 2★ jinge on slot 0, 1★ chizhu on slot 1
      enableRewards: true,
      unlockedHeroes: ['jinge', 'chizhu', 'linyan'],
      unlockedRunes: ['rune_emblem_flame'],
    });
    const dupSnap = simDup.getSnapshot();
    const dupChoice: RewardChoice = {
      index: 0,
      kind: 'hero',
      heroId: 'chizhu',
      title: '赤烛',
      badge: '差1升2星',
      color: 'vermilion',
      headline: '选后 2/3 · 再来 1 张合 2★（+55%普攻）',
      subline: '',
      willStarUp: null,
      synergyDeltas: [
        { tag: '焰', fromCount: 1, toCount: 1, activatesTier: 0, missingForNext: 1 },
        { tag: '星', fromCount: 1, toCount: 1, activatesTier: 0, missingForNext: 1 },
      ],
    };
    const dupImpact = computeRewardImpact(dupChoice, dupSnap);
    expect(dupImpact.tone).toBe('warn');
    expect(dupImpact.text).toContain('不叠羁绊');

    const dupChips = computeRewardDeltaChips(dupChoice, dupSnap);
    expect(dupChips).toEqual([{ label: '同名不叠羁绊', kind: 'note' }]);

    // 2) Clear Wave 1 with 1★ chizhu + 1★ chizhu so Wave 2 reward offers immediate 2★ star-up or emblem with expanded desc
    const starSim = new RunelineSim(5203, {
      starterHeroes: ['chizhu', 'chizhu', 'jinge'],
      enableRewards: true,
      unlockedHeroes: ['chizhu'],
      unlockedRunes: ['rune_emblem_flame'],
    });
    starSim.issueCommand({ type: 'start_wave' });
    for (let t = 0; t < TICK_RATE * 100 && starSim.getPhase() === 'wave'; t++) {
      starSim.step(1);
    }
    const rewardSnap = starSim.getSnapshot();
    expect(rewardSnap.phase).toBe('reward');

    const starUpCard = rewardSnap.rewardChoices.find((c) => c.heroId === 'chizhu');
    expect(starUpCard).toBeDefined();
    expect(starUpCard!.willStarUp).toBe(2);
    expect(starUpCard!.headline).toContain('+55%');
    expect(starUpCard!.headline).toContain('+35%');
    expect(starUpCard!.headline).toContain('+12%');
    expect(computeRewardImpact(starUpCard!, rewardSnap).tone).toBe('good');
    expect(computeRewardDeltaChips(starUpCard!, rewardSnap)).toEqual([]);

    const emblemCard = rewardSnap.rewardChoices.find((c) => c.runeId === 'rune_emblem_flame');
    expect(emblemCard).toBeDefined();
    expect(emblemCard!.badge).toBe('激活 焰(2)');
    // Retains emblem's secondary shortEffect AND expands unlocked tier description
    expect(emblemCard!.headline).toContain('灼烧伤害 +18%');
    expect(emblemCard!.headline).toContain('余火');
    expect(emblemCard!.headline).toContain('+35%');
  });

  it('builds 2-second context pills (including Boss warning), double-synergy badges, named hero impacts, and deterministic recommendation', () => {
    const preBossSim = new RunelineSim(5401, {
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['jinge', 'linyan'], // jinge(highland), linyan(choke)
    });
    const snap = preBossSim.getSnapshot();

    // Context pills highlight upcoming Wave 5 Boss (镇崖石王)
    const pills = formatRewardContextPills(snap, '◈ 预计墨晶 +75');
    const bossPill = pills.find((p) => p.tone === 'boss');
    expect(bossPill).toBeDefined();
    expect(bossPill!.text).toContain('下波首领');
    expect(bossPill!.text).toContain('镇崖石王');

    // Named hero impact pills include exact hero names on board
    const hiChoice: RewardChoice = {
      index: 0,
      kind: 'rune',
      runeId: 'rune_highland_crown',
      title: '高台瞰岳符',
      badge: '灵品符文',
      color: 'gold',
      headline: '高台英雄 +20%伤 +12%射程',
      subline: '',
      willStarUp: null,
      synergyDeltas: [],
    };
    const hiImpact = computeRewardImpact(hiChoice, snap);
    expect(hiImpact.text).toContain('金戈');

    // Double-synergy hero card upgrades badge to ✦ 双启 and includes tags/role/ultShort
    const doubleSynHero: RewardChoice = {
      index: 1,
      kind: 'hero',
      heroId: 'bingzhang',
      title: '冰嶂',
      badge: '激活 霜(2)',
      color: 'cyan',
      headline: '启「凝寒」...',
      subline: '范围音波减速',
      willStarUp: null,
      synergyDeltas: [
        { tag: '霜', fromCount: 1, toCount: 2, activatesTier: 2, missingForNext: 2 },
        { tag: '盾', fromCount: 1, toCount: 2, activatesTier: 2, missingForNext: 2 },
      ],
    };
    const meta = getRewardCardMeta(doubleSynHero);
    expect(meta.isDoubleSynergy).toBe(true);
    expect(meta.badgeText).toBe('✦ 双启 霜(2)+盾(2)');
    expect(meta.tags).toEqual(['霜', '盾']);
    expect(meta.roleLabel).toBe('强控护盾');
    expect(meta.ultShort).toContain('寒钟镇岳');

    // Full 16-hero summary parity guard against HERO_DEFS & engine mechanics (prevents stat drift on reward cards)
    for (const heroId of ALL_HERO_IDS) {
      const hDef = HERO_DEFS[heroId];
      const m = getRewardCardMeta({
        index: 0,
        kind: 'hero',
        heroId,
        title: hDef.name,
        badge: '招募英雄',
        color: hDef.color,
        headline: '',
        subline: hDef.passiveDesc,
        willStarUp: null,
        synergyDeltas: [],
      });
      expect(m.roleLabel.length).toBeGreaterThanOrEqual(3);
      expect(m.ultShort).toContain(hDef.ultName);
      expect(m.tags).toEqual(hDef.tags);
    }
    const summaryOf = (heroId: (typeof ALL_HERO_IDS)[number]) =>
      getRewardCardMeta({
        index: 0,
        kind: 'hero',
        heroId,
        title: HERO_DEFS[heroId].name,
        badge: '',
        color: HERO_DEFS[heroId].color,
        headline: '',
        subline: '',
        willStarUp: null,
        synergyDeltas: [],
      }).ultShort;
    expect(summaryOf('bingzhang')).toContain('1.0s');
    expect(summaryOf('luodun')).toContain('1点护盾');
    expect(summaryOf('shuangxing')).toContain('回能4');
    expect(summaryOf('chiwei')).toContain('返20能');
    expect(summaryOf('jinsha')).toContain('3.5s');
    expect(summaryOf('yexing')).not.toContain('暴击');

    // Rune category label
    const runeMeta = getRewardCardMeta(hiChoice);
    expect(runeMeta.roleLabel).toBe('地形强化');

    // Recommendation picks double-synergy spike cleanly over rare rune, and returns null on exact ties
    expect(pickRecommendedRewardIndex([hiChoice, doubleSynHero], snap)).toBe(1);
    expect(pickRecommendedRewardIndex([hiChoice, { ...hiChoice, index: 1 }], snap)).toBeNull();

    // EnemyState exposes read-only ultSetupTimer after a valid setup ult without changing replay determinism
    const comboSim = new RunelineSim(5402, {
      waveSet: 'm1_full',
      startWave: 4,
      starterHeroes: ['linyan', 'jinge'],
      starterRunes: ['rune_wave_charge'],
    });
    comboSim.issueCommand({ type: 'start_wave' });
    let sawSetupMark = false;
    for (let t = 0; t < TICK_RATE * 30 && !sawSetupMark; t++) {
      comboSim.step(1);
      comboSim.drainEvents();
      const s = comboSim.getSnapshot();
      const lin = s.slots[0];
      if (lin && lin.energy >= lin.maxEnergy) {
        const pl = comboSim.previewUlt(0);
        if (pl && pl.grade !== 'early' && pl.hitCount >= 3) {
          comboSim.issueCommand({ type: 'cast_ult', slotIndex: 0 });
          const post = comboSim.getSnapshot();
          expect(post.enemies.some((e) => (e.ultSetupTimer ?? 0) > 1.0)).toBe(true);
          const replayed = RunelineSim.replay(comboSim.exportReplay());
          expect(replayed.getStateHash()).toBe(comboSim.getStateHash());
          sawSetupMark = true;
        }
      }
    }
    expect(sawSetupMark).toBe(true);
  });

  it('computes 2-second opening 5-choose-3 draft synergy activations and per-map terrain slot counts', () => {
    // On star_summit (4 highland / 2 choke / 2 spring), jinge's ideal terrain is highland (4 slots)
    const p0 = computeDraftCandidatePreview('jinge', [], 'star_summit');
    expect(p0.recTerrain).toBe('highland');
    expect(p0.mapTerrainSlots).toBe(4);
    expect(p0.activatesTags).toEqual([]);
    expect(p0.synergyPillText).toBe('');
    expect(p0.role).toBe('破甲先手');

    // On youjian_ravine (2 highland / 3 choke / 3 spring), linyan's ideal terrain is spring (3 slots)
    const pSpring = computeDraftCandidatePreview('linyan', ['hanfeng'], 'youjian_ravine');
    expect(pSpring.recTerrain).toBe('spring');
    expect(pSpring.mapTerrainSlots).toBe(3);
    // Picking linyan (霜/影) after hanfeng (霜/锋) activates 霜(2)「凝寒」
    expect(pSpring.activatesTags).toEqual(['霜']);
    expect(pSpring.isDoubleSynergy).toBe(false);
    expect(pSpring.synergyPillText).toBe('✦ 启 霜(2)「凝寒」');

    // Picking yanzhui (焰/锋) after hanfeng (霜/锋) + chizhu (焰/星) activates BOTH 焰(2) and 锋(2)!
    const pDouble = computeDraftCandidatePreview('yanzhui', ['hanfeng', 'chizhu'], 'star_summit');
    expect(pDouble.activatesTags).toEqual(['焰', '锋']);
    expect(pDouble.isDoubleSynergy).toBe(true);
    expect(pDouble.synergyPillText).toBe('✦ 双启 焰(2)+锋(2)');

    // Already-picked hero never reports duplicate activation
    const pPicked = computeDraftCandidatePreview('hanfeng', ['hanfeng'], 'star_summit');
    expect(pPicked.activatesTags).toEqual([]);
    expect(pPicked.synergyPillText).toBe('');
  });

  it('M8-2b: renders Endless cycle affixes, 1-wave-ahead next-cycle forecast pills, and all 5 Endless Pact cards', () => {
    const baseSim = new RunelineSim(8202, {
      waveSet: 'm1_full',
      starterHeroes: ['jinge', 'linyan'],
    });
    const baseSnap = baseSim.getSnapshot();

    // Wave 35 (final wave before W36 rotation): shows BOTH active W31-35 affix AND urgent W36 forecast!
    const w35Snap: SimSnapshot = {
      ...baseSnap,
      wave: 35,
      endlessMode: true,
      endlessAffixes: ['shield_tide'],
      nextEndlessAffixes: ['frost_heart'],
      baseHp: 10,
      maxBaseHp: 20,
      rerolls: 2,
    };
    const w35Strip = formatRewardContextStrip(w35Snap);
    expect(w35Strip).toContain(`天象W31-35：${ENDLESS_AFFIX_DEFS.shield_tide.name}`);
    expect(w35Strip).toContain(`下轮W36预告：${ENDLESS_AFFIX_DEFS.frost_heart.name}`);
    const w35Pills = formatRewardContextPills(w35Snap);
    expect(w35Pills.some((p) => p.tone === 'warn' && p.text.includes('W31-35') && p.text.includes('玄盾潮'))).toBe(true);
    expect(w35Pills.some((p) => p.tone === 'boss' && p.text.includes('预告 W36') && p.text.includes('冰心抗脉'))).toBe(true);

    // Wave 40 (before W41 dual-affix rotation): forecast explicitly marks 双天象!
    const w40Snap: SimSnapshot = {
      ...w35Snap,
      wave: 40,
      endlessAffixes: ['frost_heart'],
      nextEndlessAffixes: ['shield_tide', 'shroud_mist'],
    };
    const w40Pills = formatRewardContextPills(w40Snap);
    expect(w40Pills.some((p) => p.tone === 'boss' && p.text.includes('W41双天象') && p.text.includes('玄盾潮 + 暗雾弥山'))).toBe(true);

    // All 5 Endless Pact cards produce clean metadata & concrete live impact pills
    for (const pactId of ALL_ENDLESS_PACT_IDS) {
      const def = ENDLESS_PACT_DEFS[pactId];
      const choice: RewardChoice = {
        index: 0,
        kind: 'pact',
        pactId,
        title: def.name,
        badge: '无尽奇策',
        color: def.color,
        headline: def.headline,
        subline: def.subline,
        willStarUp: pactId === 'pact_star_ascend' ? 3 : null,
        synergyDeltas:
          pactId === 'pact_tag_imprint'
            ? [{ tag: '锋', fromCount: 3, toCount: 4, activatesTier: 4, missingForNext: 2 }]
            : [],
      };
      const meta = getRewardCardMeta(choice);
      expect(meta.roleLabel).toBe('首领奇策');
      const impact = computeRewardImpact(choice, w35Snap);
      expect(impact.text.length).toBeGreaterThan(8);
    }

    // Context-aware Endless Pact recommendation adapts dynamically to HP, synergy spikes, cycle affixes, and rerolls
    const makePactChoice = (
      index: number,
      pactId: (typeof ALL_ENDLESS_PACT_IDS)[number],
      extra?: Partial<RewardChoice>,
    ): RewardChoice => ({
      index,
      kind: 'pact',
      pactId,
      title: ENDLESS_PACT_DEFS[pactId].name,
      badge: '无尽奇策',
      color: ENDLESS_PACT_DEFS[pactId].color,
      headline: ENDLESS_PACT_DEFS[pactId].headline,
      subline: ENDLESS_PACT_DEFS[pactId].subline,
      willStarUp: null,
      synergyDeltas: [],
      ...extra,
    });
    const fortifyChoice = makePactChoice(0, 'pact_gate_fortify');
    const reforgeChoice = makePactChoice(1, 'pact_spirit_reforge');
    const star3Choice = makePactChoice(2, 'pact_star_ascend', { willStarUp: 3 });
    const overdriveChoice = makePactChoice(1, 'pact_overdrive_ult');
    const imprintTier6 = makePactChoice(2, 'pact_tag_imprint', {
      synergyDeltas: [{ tag: '锋', fromCount: 5, toCount: 6, activatesTier: 6, missingForNext: 0 }],
    });

    // Critical HP (10/20 = 50%): survival pact_gate_fortify wins even over 3★ pact_star_ascend
    expect(pickRecommendedRewardIndex([fortifyChoice, reforgeChoice, star3Choice], w35Snap)).toBe(0);
    // Healthy HP + shield_tide active: pact_overdrive_ult (2.2x shatter) beats non-spiking alternatives
    const fullHpShieldTide: SimSnapshot = {
      ...w35Snap,
      baseHp: 20,
      endlessAffixes: ['shield_tide'],
      nextEndlessAffixes: ['frost_heart'],
      rerolls: 4,
    };
    expect(pickRecommendedRewardIndex([fortifyChoice, overdriveChoice, makePactChoice(2, 'pact_star_ascend')], fullHpShieldTide)).toBe(1);
    // Healthy HP + 6-tier synergy activation: pact_tag_imprint beats neutral pacts
    const fullHpSwift: SimSnapshot = {
      ...w35Snap,
      baseHp: 20,
      endlessAffixes: ['swift_ink'],
      nextEndlessAffixes: ['frost_heart'],
      rerolls: 4,
    };
    expect(pickRecommendedRewardIndex([fortifyChoice, reforgeChoice, imprintTier6], fullHpSwift)).toBe(2);
    // Close neutral pacts (gap < 8 pts): returns null (no forced bias)
    expect(pickRecommendedRewardIndex([makePactChoice(0, 'pact_overdrive_ult'), makePactChoice(1, 'pact_spirit_reforge')], fullHpSwift)).toBeNull();
  });
});
