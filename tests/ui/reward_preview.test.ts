import { describe, expect, it } from 'vitest';
import {
  ALL_ENDLESS_PACT_IDS,
  ALL_HERO_IDS,
  ALL_RUNE_IDS,
  ENDLESS_AFFIX_DEFS,
  ENDLESS_PACT_DEFS,
  HERO_DEFS,
  RUNE_DEFS,
  RunelineSim,
  SYNERGY_DEFS,
  TICK_RATE,
  type HeroId,
  type RewardChoice,
  type RuneId,
  type SimSnapshot,
} from '../../src/sim';
import {
  computeDraftCandidatePreview,
  computeEffectiveWaveStartShield,
  computeRewardDeltaChips,
  computeRewardImpact,
  formatRewardCardDisplay,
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

  it('M17-2: eliminates ALL 16 generic fallbacks across all 52 runes with live numeric board-specific impacts', () => {
    expect(ALL_RUNE_IDS).toHaveLength(52);

    const makeRuneChoice = (runeId: RuneId, extra?: Partial<RewardChoice>): RewardChoice => {
      const def = RUNE_DEFS[runeId];
      return {
        index: 0,
        kind: 'rune',
        runeId,
        title: def.name,
        badge: def.rarity === 'epic' ? '玄品符文' : def.rarity === 'rare' ? '灵品符文' : '凡品符文',
        color: def.color,
        headline: def.shortEffect,
        subline: def.desc,
        willStarUp: null,
        synergyDeltas: [],
        ...extra,
      };
    };

    const sim = new RunelineSim(17201, {
      waveSet: 'm1_full',
      startWave: 5, // Boss + heavy armor + shield
      starterHeroes: ['jinge', 'chizhu', 'linyan', 'yingfeng'],
    });
    const snap = sim.getSnapshot();

    // 1) Exhaustive guard across ALL 52 runes: ZERO runes ever hit the generic fallback
    for (const runeId of ALL_RUNE_IDS) {
      const impact = computeRewardImpact(makeRuneChoice(runeId), snap);
      expect(impact.text.length, `${runeId} impact should be non-empty`).toBeGreaterThan(6);
      expect(impact.text, `${runeId} must not use generic fallback`).not.toMatch(
        /^全队 \d+ 名英雄立即生效$/,
      );
    }

    // 2) Targeted verification of all 16 formerly generic runes
    // rune_perfect_echo: live mult jump (1.50×→1.68× on normal, 1.60×→1.78× on ink_tribulation) + setup count
    const echoImpact = computeRewardImpact(makeRuneChoice('rune_perfect_echo'), snap);
    expect(echoImpact.tone).toBe('good');
    expect(echoImpact.text).toContain('1.50×→1.68×');
    expect(echoImpact.text).toContain('3 名'); // jinge, linyan, yingfeng

    const tribSim = new RunelineSim(17202, {
      waveSet: 'm1_full',
      difficulty: 'ink_tribulation',
      startWave: 2,
      starterHeroes: ['jinge', 'chizhu'],
      starterRunes: ['rune_spring_surge', 'rune_shield_bulwark'],
      bonusTagCounts: { 锋: 4, 盾: 4, 星: 4, 影: 4 },
    });
    const tribSnap = tribSim.getSnapshot();
    expect(computeRewardImpact(makeRuneChoice('rune_perfect_echo'), tribSnap).text).toContain(
      '1.60×→1.78×',
    );

    // rune_overcharge_amp: live max overcharge buffer (40→+24% baseline, 50→+30% with rune_spring_surge)
    const overBase = computeRewardImpact(makeRuneChoice('rune_overcharge_amp'), snap);
    expect(overBase.text).toContain('+40能');
    expect(overBase.text).toContain('+24%');
    const overSpring = computeRewardImpact(makeRuneChoice('rune_overcharge_amp'), tribSnap);
    expect(overSpring.text).toContain('+50能');
    expect(overSpring.text).toContain('+30%');
    expect(overSpring.text).toContain('泉眼涌流');

    // rune_combo_chain: (N-1) allies × +3 energy + 星(4) cap note
    const chainBase = computeRewardImpact(makeRuneChoice('rune_combo_chain'), snap);
    expect(chainBase.text).toContain('3 名友军各 +3 能');
    const chainStar4 = computeRewardImpact(makeRuneChoice('rune_combo_chain'), tribSnap);
    expect(chainStar4.text).toContain('星(4)');

    // rune_ult_power: cumulative ultDamageMult ×1.00→×1.24
    const ultPow = computeRewardImpact(makeRuneChoice('rune_ult_power'), snap);
    expect(ultPow.text).toContain('×1.00→×1.24');
    expect(ultPow.text).toContain('绝机/蓄势乘算');

    // rune_ult_shield: live gate shield / cap (4→6 baseline, 6→8 with 盾(4) + 玄垣 synergy)
    const ultShieldBase = computeRewardImpact(makeRuneChoice('rune_ult_shield'), snap);
    expect(ultShieldBase.text).toContain('4→6');
    const ultShieldSyn = computeRewardImpact(makeRuneChoice('rune_ult_shield'), tribSnap);
    expect(ultShieldSyn.text).toContain('8→10'); // 盾(4) cap 6 + bulwark 2 = 8 -> 10
    expect(ultShieldSyn.text).toContain('盾(4)');
    expect(ultShieldSyn.text).toContain('玄垣');

    // rune_wave_charge: +18 on N heroes + Boss/charger/banner highlight
    const waveChargeBoss = computeRewardImpact(makeRuneChoice('rune_wave_charge'), snap);
    expect(waveChargeBoss.text).toContain('下波首领战');
    expect(waveChargeBoss.text).toContain('+18');
    const w12Snap = new RunelineSim(17203, {
      waveSet: 'm1_full',
      startWave: 12,
      starterHeroes: ['jinge', 'chizhu'],
    }).getSnapshot();
    expect(computeRewardImpact(makeRuneChoice('rune_wave_charge'), w12Snap).text).toContain('冲阵角魅');

    // rune_kill_siphon: +1.5 baseline good, warns when 影(4) active, category label = 大招连携
    expect(getRewardCardMeta(makeRuneChoice('rune_kill_siphon')).roleLabel).toBe('大招连携');
    const siphonBase = computeRewardImpact(makeRuneChoice('rune_kill_siphon'), snap);
    expect(siphonBase.tone).toBe('good');
    expect(siphonBase.text).toContain('+1.5');
    const siphonWarn = computeRewardImpact(makeRuneChoice('rune_kill_siphon'), tribSnap);
    expect(siphonWarn.tone).toBe('warn');
    expect(siphonWarn.text).toContain('影(4)');

    // rune_wide_seal: names splash heroes + 全队大招范围+18%
    const wideImpact = computeRewardImpact(makeRuneChoice('rune_wide_seal'), snap);
    expect(wideImpact.text).toContain('赤烛');
    expect(wideImpact.text).toContain('全队大招范围+18%');

    // rune_crit_edge & rune_keen_blade: live crit X%→min(95, X+Δ)%, innate-crit hero names, warns at/near 95% cap
    const critBase = computeRewardImpact(makeRuneChoice('rune_crit_edge'), snap);
    expect(critBase.tone).toBe('good');
    expect(critBase.text).toContain('0%→18%');
    expect(critBase.text).toContain('影锋');
    const keenBase = computeRewardImpact(makeRuneChoice('rune_keen_blade'), snap);
    expect(keenBase.tone).toBe('good');
    expect(keenBase.text).toContain('0%→8%');
    expect(keenBase.text).toContain('影锋');
    const highCritSnap = new RunelineSim(17204, {
      waveSet: 'm1_full',
      startWave: 2,
      starterHeroes: ['yingfeng', 'moxiao'],
      bonusTagCounts: { 锋: 6, 影: 6 }, // 70% crit
      starterRunes: ['rune_crit_edge'], // +18% -> 88% crit
    }).getSnapshot();
    const critCapWarn = computeRewardImpact(makeRuneChoice('rune_crit_edge'), highCritSnap);
    expect(critCapWarn.tone).toBe('warn');
    expect(critCapWarn.text).toContain('88%→95%');
    expect(critCapWarn.text).toContain('墨箫');
    const keenCapWarn = computeRewardImpact(makeRuneChoice('rune_keen_blade'), highCritSnap);
    expect(keenCapWarn.tone).toBe('warn');
    expect(keenCapWarn.text).toContain('88%→95%');

    // rune_pierce_stone: live armor-pen X%→Y%, heavy-armor wave check, category label = 战术克制
    expect(getRewardCardMeta(makeRuneChoice('rune_pierce_stone')).roleLabel).toBe('战术克制');
    const pierceImpact = computeRewardImpact(makeRuneChoice('rune_pierce_stone'), tribSnap);
    expect(pierceImpact.text).toContain('25%→55%');
    expect(pierceImpact.text).toContain('重甲/首领');

    // rune_long_sight: short-range heroes (<=205) + upcoming flying wave
    const w3Snap = new RunelineSim(17205, {
      waveSet: 'm1_full',
      startWave: 3, // gale_moth flying wave
      starterHeroes: ['chizhu', 'luodun'],
    }).getSnapshot();
    const longSight = computeRewardImpact(makeRuneChoice('rune_long_sight'), w3Snap);
    expect(longSight.text).toContain('赤烛');
    expect(longSight.text).toContain('熔壁');
    expect(longSight.text).toContain('飞行');

    // rune_rapid_brush: live team atkSpd +X%→+Y% + 锋(4) highlight
    const rapidBrush = computeRewardImpact(makeRuneChoice('rune_rapid_brush'), tribSnap);
    expect(rapidBrush.text).toContain('+15%→+36%');
    expect(rapidBrush.text).toContain('锋(4)');

    // rune_ink_weight: direct+ult +14% excluding burn DoT
    const inkWeight = computeRewardImpact(makeRuneChoice('rune_ink_weight'), snap);
    expect(inkWeight.text).toContain('×1.00→×1.14');
    expect(inkWeight.text).toContain('灼烧');

    // rune_first_strike & rune_mercy_cut: live armor-pen / atkSpd
    const firstStrike = computeRewardImpact(makeRuneChoice('rune_first_strike'), tribSnap);
    expect(firstStrike.text).toContain('≥75%血 +30%');
    expect(firstStrike.text).toContain('25%→35%');
    const mercyCut = computeRewardImpact(makeRuneChoice('rune_mercy_cut'), tribSnap);
    expect(mercyCut.text).toContain('≤45%血 +36%');
    expect(mercyCut.text).toContain('+15%→+24%');
  });

  it('M17-2: fixes setup-ult heroes, emblem >=6 warn, choke/cinder/gate/ledger/puzzle/ascension/banner accuracy bugs', () => {
    const mkRune = (runeId: RuneId, extra?: Partial<RewardChoice>): RewardChoice => ({
      index: 0,
      kind: 'rune',
      runeId,
      title: RUNE_DEFS[runeId].name,
      badge: '灵品符文',
      color: RUNE_DEFS[runeId].color,
      headline: RUNE_DEFS[runeId].shortEffect,
      subline: RUNE_DEFS[runeId].desc,
      willStarUp: null,
      synergyDeltas: [],
      ...extra,
    });

    // 1) SETUP_ULT_HERO_IDS recognizes moxiao, chiwei, yingfeng for rune_combo_tempo + HERO_CARD_SUMMARY tags them
    for (const heroId of ['moxiao', 'chiwei', 'yingfeng'] as const) {
      const meta = getRewardCardMeta({
        index: 0,
        kind: 'hero',
        heroId,
        title: HERO_DEFS[heroId].name,
        badge: '招募英雄',
        color: HERO_DEFS[heroId].color,
        headline: '',
        subline: '',
        willStarUp: null,
        synergyDeltas: [],
      });
      expect(meta.ultShort).toContain('（先手可起手）');

      const pairSnap = new RunelineSim(17210, {
        waveSet: 'm1_full',
        startWave: 2,
        starterHeroes: [heroId, 'xingren'],
      }).getSnapshot();
      const tempo = computeRewardImpact(mkRune('rune_combo_tempo'), pairSnap);
      expect(tempo.tone).toBe('good');
      expect(tempo.text).toContain(HERO_DEFS[heroId].name);
    }

    // 2) pickRecommendedRewardIndex checks FROST_CONTROL_HERO_IDS for pact_frost_shatter (even without 霜(2))
    const frostSoloSnap: SimSnapshot = {
      ...new RunelineSim(17211, {
        waveSet: 'm1_full',
        startWave: 35,
        starterHeroes: ['linyan', 'xingren'], // only 1 frost hero (no 霜(2)), 0 armor-break heroes
      }).getSnapshot(),
      endlessMode: true,
      baseHp: 20,
      maxBaseHp: 20,
      rerolls: 4,
      endlessAffixes: ['swift_ink'],
      nextEndlessAffixes: ['swift_ink'],
    };
    const frostShatterChoice: RewardChoice = {
      index: 0,
      kind: 'pact',
      pactId: 'pact_frost_shatter',
      title: ENDLESS_PACT_DEFS.pact_frost_shatter.name,
      badge: '无尽奇策',
      color: 'cyan',
      headline: ENDLESS_PACT_DEFS.pact_frost_shatter.headline,
      subline: ENDLESS_PACT_DEFS.pact_frost_shatter.subline,
      willStarUp: null,
      synergyDeltas: [],
    };
    const neutralFortifyChoice: RewardChoice = {
      index: 1,
      kind: 'pact',
      pactId: 'pact_gate_fortify',
      title: ENDLESS_PACT_DEFS.pact_gate_fortify.name,
      badge: '无尽奇策',
      color: 'gold',
      headline: ENDLESS_PACT_DEFS.pact_gate_fortify.headline,
      subline: ENDLESS_PACT_DEFS.pact_gate_fortify.subline,
      willStarUp: null,
      synergyDeltas: [],
    };
    // With linyan recognized via FROST_CONTROL_HERO_IDS, pact_frost_shatter scores 82 vs fortify 52 -> recommended!
    expect(pickRecommendedRewardIndex([frostShatterChoice, neutralFortifyChoice], frostSoloSnap)).toBe(0);

    // 3) All 6 Emblems at cur >= 6 return { text: '已满6阶（仅享副词条收益）', tone: 'warn' }
    const maxedSnap = new RunelineSim(17212, {
      waveSet: 'm1_full',
      starterHeroes: ['jinge'],
      bonusTagCounts: { 焰: 6, 霜: 6, 锋: 6, 盾: 6, 星: 6, 影: 6 },
    }).getSnapshot();
    const EMBLEMS: readonly RuneId[] = [
      'rune_emblem_flame',
      'rune_emblem_frost',
      'rune_emblem_blade',
      'rune_emblem_shield',
      'rune_emblem_star',
      'rune_emblem_shadow',
    ];
    for (const eid of EMBLEMS) {
      expect(computeRewardImpact(mkRune(eid), maxedSnap)).toEqual({
        text: '已满6阶（仅享副词条收益）',
        tone: 'warn',
      });
    }

    // 4) rune_choke_furnace distinguishes splash vs non-splash heroes on choke
    // Slot 1 on qingya_trail is choke: linyan (splashRadius=0) vs chizhu (splashRadius=58)
    const nonSplashChokeSnap = new RunelineSim(17213, {
      starterHeroes: ['jinge', 'linyan'], // slot 0 highland (jinge), slot 1 choke (linyan)
    }).getSnapshot();
    const furnaceSingle = computeRewardImpact(mkRune('rune_choke_furnace'), nonSplashChokeSnap);
    expect(furnaceSingle.tone).toBe('neutral');
    expect(furnaceSingle.text).toContain('凛砚');
    expect(furnaceSingle.text).toContain('仅大招受益');

    const splashChokeSnap = new RunelineSim(17214, {
      starterHeroes: ['jinge', 'chizhu'], // slot 1 choke (chizhu, splashRadius=58)
    }).getSnapshot();
    const furnaceSplash = computeRewardImpact(mkRune('rune_choke_furnace'), splashChokeSnap);
    expect(furnaceSplash.tone).toBe('good');
    expect(furnaceSplash.text).toContain('赤烛');
    expect(furnaceSplash.text).toContain('溅射');

    // 5) rune_choke_knock names choke hero when 0 knockback heroes + highlights horn_charger on W12
    const w12NoKbSnap = new RunelineSim(17215, {
      waveSet: 'm1_full',
      startWave: 12,
      starterHeroes: ['xingren', 'chizhu'], // 0 knockback heroes, chizhu on slot 1 (choke)
    }).getSnapshot();
    const chokeKnock = computeRewardImpact(mkRune('rune_choke_knock'), w12NoKbSnap);
    expect(chokeKnock.tone).toBe('good');
    expect(chokeKnock.text).toContain('赤烛');
    expect(chokeKnock.text).toContain('下波含冲阵角魅');

    // 6) rune_cinder_oil keeps tone: 'warn' when 0 burn heroes and notes 仍享穿甲+8%
    const cinderWarn = computeRewardImpact(mkRune('rune_cinder_oil'), nonSplashChokeSnap);
    expect(cinderWarn.tone).toBe('warn');
    expect(cinderWarn.text).toContain('仍享穿甲+8%');

    // 7) rune_gate_bastion includes 击退+20%/近阵眼+25%
    const bastionImpact = computeRewardImpact(mkRune('rune_gate_bastion'), nonSplashChokeSnap);
    expect(bastionImpact.text).toContain('击退+20%/近阵眼+25%');

    // 8) rune_craft_ledger notes 已达+12%上限 when afterCount >= 8
    const sevenRunesSnap = new RunelineSim(17216, {
      starterHeroes: ['jinge'],
      starterRunes: [
        'rune_long_sight',
        'rune_wave_charge',
        'rune_rapid_brush',
        'rune_wide_seal',
        'rune_ink_weight',
        'rune_ult_power',
        'rune_first_strike',
      ],
    }).getSnapshot();
    const ledgerCapped = computeRewardImpact(mkRune('rune_craft_ledger'), sevenRunesSnap);
    expect(ledgerCapped.text).toContain('已达+12%上限');

    // 9) getUpcomingWaveDef handles snapshot.puzzleId (pz_01_highland_antiair has gale_moth)
    const puzzleSnap = new RunelineSim(17217, { puzzleId: 'pz_01_highland_antiair' }).getSnapshot();
    const puzzlePills = formatRewardContextPills(puzzleSnap);
    expect(puzzlePills.some((p) => p.text.includes('飞行'))).toBe(true);
    expect(computeRewardImpact(mkRune('rune_sky_hunter'), puzzleSnap).text).toContain(
      '下波含飞行/潜行敌',
    );

    // 10) Ascension veiledStealthSec / vanguardShieldRatio + mut_overclock_boss in sky_hunter & ink_breaker
    // Wave 7 (scroll_summoner, no base stealth/flying) under abyss_seal (veiledStealthSec > 0)
    const w7AbyssSnap = new RunelineSim(17218, {
      waveSet: 'm1_full',
      difficulty: 'abyss_seal',
      startWave: 7,
      starterHeroes: ['jinge'],
    }).getSnapshot();
    expect(computeRewardImpact(mkRune('rune_sky_hunter'), w7AbyssSnap).text).toContain(
      '下波含飞行/潜行敌',
    );
    // Wave 2 (stone_brute, no base shield) under ink_tribulation (vanguardShieldRatio > 0)
    const w2TribSnap = new RunelineSim(17219, {
      waveSet: 'm1_full',
      difficulty: 'ink_tribulation',
      startWave: 2,
      starterHeroes: ['jinge'],
    }).getSnapshot();
    expect(computeRewardImpact(mkRune('rune_ink_breaker'), w2TribSnap).text).toContain('下波含墨盾敌');
    // Wave 10 (boss_w10_mistqueen has no base shieldRatio) with mut_overclock_boss
    const w10OverclockSnap = new RunelineSim(17220, {
      waveSet: 'm1_full',
      startWave: 10,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_overclock_boss'],
    }).getSnapshot();
    expect(computeRewardImpact(mkRune('rune_ink_breaker'), w10OverclockSnap).text).toContain(
      '下波含墨盾敌',
    );

    // 11) formatRewardContextPills shows '墨幡' on W14 (banner_spirit) and keeps '护盾' on W6 (ward_turtle)
    const w14Snap = new RunelineSim(17221, {
      waveSet: 'm1_full',
      startWave: 14,
      starterHeroes: ['jinge'],
    }).getSnapshot();
    const w14Pills = formatRewardContextPills(w14Snap);
    expect(w14Pills.some((p) => p.text.includes('墨幡'))).toBe(true);
    const w6Snap = new RunelineSim(17222, {
      waveSet: 'm1_full',
      startWave: 6,
      starterHeroes: ['jinge'],
    }).getSnapshot();
    const w6Pills = formatRewardContextPills(w6Snap);
    expect(w6Pills.some((p) => p.text.includes('护盾'))).toBe(true);
    expect(w6Pills.some((p) => p.text.includes('墨幡'))).toBe(false);
  });

  it('M17-2: formatRewardCardDisplay splits verbose synergy headlines cleanly, gives crisp fitTag, and omits redundant caveatLine on plain stat runes', () => {
    const baseSnap = new RunelineSim(17230, {
      waveSet: 'm1_full',
      startWave: 5,
      starterHeroes: ['jinge', 'linyan', 'chizhu'],
    }).getSnapshot();

    // 1) Verbose >38-char emblem synergy-tier activation headline splits cleanly into headline (<=34) + tierBonusLine
    const flameTier4 = SYNERGY_DEFS['焰'].tiers[1]!;
    const emblemChoice: RewardChoice = {
      index: 0,
      kind: 'rune',
      runeId: 'rune_emblem_flame',
      title: RUNE_DEFS.rune_emblem_flame.name,
      badge: '激活 焰(4)',
      color: 'vermilion',
      headline: `${RUNE_DEFS.rune_emblem_flame.shortEffect} · 启「${flameTier4.label}」：${flameTier4.desc}`,
      subline: RUNE_DEFS.rune_emblem_flame.desc,
      willStarUp: null,
      synergyDeltas: [{ tag: '焰', fromCount: 3, toCount: 4, activatesTier: 4, missingForNext: 2 }],
    };
    expect(emblemChoice.headline.length).toBeGreaterThan(38);
    const emblemDisplay = formatRewardCardDisplay(emblemChoice, baseSnap);
    expect(emblemDisplay.headline.length).toBeLessThanOrEqual(34);
    expect(emblemDisplay.headline).toBe(RUNE_DEFS.rune_emblem_flame.shortEffect);
    expect(emblemDisplay.tierBonusLine).toContain('焰(4)');
    expect(emblemDisplay.tierBonusLine).toContain('爆燃');
    expect(emblemDisplay.caveatLine).toBe('');
    expect(emblemDisplay.fitTag).toEqual({ label: '✦ 启羁绊', tone: 'spike' });

    // 2) Plain stat runes have ZERO redundant caveatLine; critical-rule runes surface strictly 1 concise caveat
    const PLAIN_STAT_RUNES: readonly RuneId[] = [
      'rune_rapid_brush',
      'rune_long_sight',
      'rune_wide_seal',
      'rune_pierce_stone',
      'rune_crit_edge',
      'rune_keen_blade',
      'rune_ult_power',
      'rune_first_strike',
      'rune_mercy_cut',
      'rune_highland_crown',
    ];
    for (const rid of PLAIN_STAT_RUNES) {
      const disp = formatRewardCardDisplay(
        {
          index: 0,
          kind: 'rune',
          runeId: rid,
          title: RUNE_DEFS[rid].name,
          badge: '凡品符文',
          color: RUNE_DEFS[rid].color,
          headline: RUNE_DEFS[rid].shortEffect,
          subline: RUNE_DEFS[rid].desc,
          willStarUp: null,
          synergyDeltas: [],
        },
        baseSnap,
      );
      expect(disp.headline.length).toBeLessThanOrEqual(34);
      expect(disp.caveatLine, `${rid} should omit redundant caveatLine`).toBe('');
    }

    const inkWeightDisp = formatRewardCardDisplay(
      {
        index: 0,
        kind: 'rune',
        runeId: 'rune_ink_weight',
        title: RUNE_DEFS.rune_ink_weight.name,
        badge: '凡品符文',
        color: 'gold',
        headline: RUNE_DEFS.rune_ink_weight.shortEffect,
        subline: RUNE_DEFS.rune_ink_weight.desc,
        willStarUp: null,
        synergyDeltas: [],
      },
      baseSnap,
    );
    expect(inkWeightDisp.caveatLine).toContain('不增灼烧DoT');
    expect(inkWeightDisp.fitTag).toEqual({ label: '✓ 立即可用', tone: 'good' });

    const execDisp = formatRewardCardDisplay(
      {
        index: 0,
        kind: 'rune',
        runeId: 'rune_execute_seal',
        title: RUNE_DEFS.rune_execute_seal.name,
        badge: '玄品符文',
        color: 'cyan',
        headline: RUNE_DEFS.rune_execute_seal.shortEffect,
        subline: RUNE_DEFS.rune_execute_seal.desc,
        willStarUp: null,
        synergyDeltas: [],
      },
      baseSnap,
    );
    expect(execDisp.caveatLine).toContain('仅非首领生效');
    expect(execDisp.caveatLine).toContain('影(6)');

    // 3) Wave-counter rune gets '✓ 克制下波', missing-prereq rune gets '⚠ 缺前置', star-up gets '★ 合2星'
    const bossSlayerDisp = formatRewardCardDisplay(
      {
        index: 0,
        kind: 'rune',
        runeId: 'rune_boss_slayer',
        title: RUNE_DEFS.rune_boss_slayer.name,
        badge: '玄品符文',
        color: 'vermilion',
        headline: RUNE_DEFS.rune_boss_slayer.shortEffect,
        subline: RUNE_DEFS.rune_boss_slayer.desc,
        willStarUp: null,
        synergyDeltas: [],
      },
      baseSnap,
    );
    expect(bossSlayerDisp.fitTag).toEqual({ label: '✓ 克制下波', tone: 'good' });

    const missingPrereqDisp = formatRewardCardDisplay(
      {
        index: 0,
        kind: 'rune',
        runeId: 'rune_star_resonance',
        title: RUNE_DEFS.rune_star_resonance.name,
        badge: '灵品符文',
        color: 'gold',
        headline: RUNE_DEFS.rune_star_resonance.shortEffect,
        subline: RUNE_DEFS.rune_star_resonance.desc,
        willStarUp: null,
        synergyDeltas: [],
      },
      baseSnap,
    );
    expect(missingPrereqDisp.fitTag).toEqual({ label: '⚠ 缺前置', tone: 'warn' });

    const starUpDisp = formatRewardCardDisplay(
      {
        index: 0,
        kind: 'hero',
        heroId: 'chizhu',
        title: '赤烛',
        badge: '★ 升至2星',
        color: 'vermilion',
        headline: '2★：普攻+55% · 大招+35% · 攻速+12%',
        subline: HERO_DEFS.chizhu.passiveDesc,
        willStarUp: 2,
        synergyDeltas: [],
      },
      baseSnap,
    );
    expect(starUpDisp.fitTag).toEqual({ label: '★ 合2星', tone: 'spike' });
    expect(starUpDisp.caveatLine).toContain('被动：');

    // 4) Double-synergy hero card splits verbose activation cleanly and all 20 heroes provide concise passive without duplicating ultShort
    const doubleHeroDisp = formatRewardCardDisplay(
      {
        index: 1,
        kind: 'hero',
        heroId: 'bingzhang',
        title: '冰嶂',
        badge: '激活 霜(2)',
        color: 'cyan',
        headline: `启「凝寒」：${SYNERGY_DEFS['霜'].tiers[0]!.desc}`,
        subline: HERO_DEFS.bingzhang.passiveDesc,
        willStarUp: null,
        synergyDeltas: [
          { tag: '霜', fromCount: 1, toCount: 2, activatesTier: 2, missingForNext: 2 },
          { tag: '盾', fromCount: 1, toCount: 2, activatesTier: 2, missingForNext: 2 },
        ],
      },
      baseSnap,
    );
    expect(doubleHeroDisp.headline).toBe('双启 霜(2)+盾(2) · 寒钟镇岳');
    expect(doubleHeroDisp.tierBonusLine).toContain('霜(2)');
    expect(doubleHeroDisp.tierBonusLine).toContain('盾(2)');
    expect(doubleHeroDisp.fitTag).toEqual({ label: '✦ 双启羁绊', tone: 'spike' });

    for (const heroId of ALL_HERO_IDS) {
      const hDisp = formatRewardCardDisplay(
        {
          index: 0,
          kind: 'hero',
          heroId,
          title: HERO_DEFS[heroId].name,
          badge: '招募英雄',
          color: HERO_DEFS[heroId].color,
          headline: `${HERO_DEFS[heroId].tags.join(' / ')} · 大招「${HERO_DEFS[heroId].ultName}」`,
          subline: HERO_DEFS[heroId].passiveDesc,
          willStarUp: null,
          synergyDeltas: [],
        },
        baseSnap,
      );
      expect(hDisp.caveatLine.startsWith('被动：')).toBe(true);
      expect(hDisp.caveatLine.length).toBeLessThanOrEqual(30);
    }
    // shuangxing passive must not duplicate ultShort's '回能4'
    const shuangxingDisp = formatRewardCardDisplay(
      {
        index: 0,
        kind: 'hero',
        heroId: 'shuangxing',
        title: '霜星',
        badge: '招募英雄',
        color: 'cyan',
        headline: '',
        subline: HERO_DEFS.shuangxing.passiveDesc,
        willStarUp: null,
        synergyDeltas: [],
      },
      baseSnap,
    );
    expect(shuangxingDisp.caveatLine).not.toContain('回能4');
  });

  it('M18-7 / Block 14 UI: reflects mut_aftershock_pulse & Map 5 bridge shields in threat analysis and mut_bastion_fervor gate-shield AS/crit in live previews', () => {
    const mkRune = (runeId: RuneId): RewardChoice => ({
      index: 0,
      kind: 'rune',
      runeId,
      title: RUNE_DEFS[runeId].name,
      badge: '灵品符文',
      color: RUNE_DEFS[runeId].color,
      headline: RUNE_DEFS[runeId].shortEffect,
      subline: RUNE_DEFS[runeId].desc,
      willStarUp: null,
      synergyDeltas: [],
    });

    const w1Qingya = new RunelineSim(18702, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      startWave: 1,
      enableDraft: false,
      starterHeroes: ['jinge', 'linyan'],
    }).getSnapshot();
    // Baseline W1 on qingya_trail has no shields
    expect(computeRewardImpact(mkRune('rune_ink_breaker'), w1Qingya).text).not.toContain('下波含墨盾敌');

    // 1) mut_aftershock_pulse flags upcoming enemy shields for rune_ink_breaker & reward context pills
    const w1Pulse: SimSnapshot = { ...w1Qingya, weeklyMutators: ['mut_aftershock_pulse'] };
    expect(computeRewardImpact(mkRune('rune_ink_breaker'), w1Pulse).text).toContain('下波含墨盾敌');
    expect(formatRewardContextPills(w1Pulse).some((p) => p.text.includes('护盾'))).toBe(true);

    // 2) Map 5 mirror_crossing (non-puzzle) flags bridge shields for rune_ink_breaker
    const w1Mirror = new RunelineSim(18703, {
      mapId: 'mirror_crossing',
      waveSet: 'm1_full',
      startWave: 1,
      enableDraft: false,
      starterHeroes: ['jinge', 'linyan'],
    }).getSnapshot();
    expect(computeRewardImpact(mkRune('rune_ink_breaker'), w1Mirror).text).toContain('下波含墨盾敌');

    // 3) mut_bastion_fervor scales live team attack speed (+3.5%/shield, cap 8 = +28%) & crit (+4%/shield, cap 8 = +32%)
    const fervor4: SimSnapshot = {
      ...w1Qingya,
      weeklyMutators: ['mut_bastion_fervor'],
      gateShield: 4,
    };
    // 4 shields -> +14% atkSpd; rune_rapid_brush (+0.18) -> 1.18 * 1.14 = 1.3452 (+35%)
    expect(computeRewardImpact(mkRune('rune_rapid_brush'), fervor4).text).toContain('+14%→+35%');
    // 4 shields -> 16% crit; rune_crit_edge (+18%) -> 16%→34%
    expect(computeRewardImpact(mkRune('rune_crit_edge'), fervor4).text).toContain('16%→34%');

    // Capped strictly at 8 stacks even if gateShield === 10 (+28% atkSpd, +32% crit)
    const fervor10: SimSnapshot = { ...fervor4, gateShield: 10 };
    expect(computeRewardImpact(mkRune('rune_rapid_brush'), fervor10).text).toContain('+28%→+51%');
    expect(computeRewardImpact(mkRune('rune_crit_edge'), fervor10).text).toContain('32%→50%');

    // Near 95% crit cap warning triggers accurately when mut_bastion_fervor pushes raw crit over 95%
    const highCritBase = new RunelineSim(18704, {
      waveSet: 'm1_full',
      startWave: 2,
      starterHeroes: ['yingfeng', 'moxiao'],
      bonusTagCounts: { 锋: 6, 影: 6 }, // 70% crit
    }).getSnapshot();
    const highCritFervor: SimSnapshot = {
      ...highCritBase,
      weeklyMutators: ['mut_bastion_fervor'],
      gateShield: 4, // +16% -> 86% crit; +18% rune_crit_edge -> capped at 95%!
    };
    const critCapWarn = computeRewardImpact(mkRune('rune_crit_edge'), highCritFervor);
    expect(critCapWarn.tone).toBe('warn');
    expect(critCapWarn.text).toContain('86%→95%');
  });

  it('M18-9 / Block 20 UI: surfaces mut_overcharge_tide +25 cap & +8%/10 amp in overcharge rune previews', () => {
    const mkRune = (runeId: RuneId): RewardChoice => ({
      index: 0,
      kind: 'rune',
      runeId,
      title: RUNE_DEFS[runeId].name,
      badge: '灵品符文',
      color: RUNE_DEFS[runeId].color,
      headline: RUNE_DEFS[runeId].shortEffect,
      subline: RUNE_DEFS[runeId].desc,
      willStarUp: null,
      synergyDeltas: [],
    });
    const tideSim = new RunelineSim(18901, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      startWave: 1,
      enableDraft: false,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_overcharge_tide'],
    });
    const tideSnap = tideSim.getSnapshot();
    // Overcharge buffer = 65 (40 + 25), amp = 0.08 + 0.06 = 0.14/10 -> 6.5 * 14% = +91% max!
    const ampImpact = computeRewardImpact(mkRune('rune_overcharge_amp'), tideSnap);
    expect(ampImpact.text).toContain('+65能');
    expect(ampImpact.text).toContain('最高大招 +91%');
    expect(ampImpact.text).toContain('蓄势潮涌');

    const ampDisplay = formatRewardCardDisplay(mkRune('rune_overcharge_amp'), tideSnap);
    expect(ampDisplay.caveatLine).toContain('+91%');

    // rune_echo_reservoir shows +65->+80 and notes linkage with mut_overcharge_tide
    const echoImpact = computeRewardImpact(mkRune('rune_echo_reservoir'), tideSnap);
    expect(echoImpact.text).toContain('+65→+80（联动蓄势潮涌）');

    // rune_spring_surge notes linkage with mut_overcharge_tide
    const surgeImpact = computeRewardImpact(mkRune('rune_spring_surge'), tideSnap);
    expect(surgeImpact.text).toContain('联动蓄势潮涌');

    // Empty-board fallback (`heroes: []`) still includes mut_overcharge_tide +25 buffer & +8%/10 amp
    const emptyTideSnap: SimSnapshot = { ...tideSnap, heroes: [] };
    const emptyAmpImpact = computeRewardImpact(mkRune('rune_overcharge_amp'), emptyTideSnap);
    expect(emptyAmpImpact.text).toContain('+65能');
    expect(emptyAmpImpact.text).toContain('最高大招 +91%');
    expect(formatRewardCardDisplay(mkRune('rune_overcharge_amp'), emptyTideSnap).caveatLine).toContain('+91%');
    expect(computeRewardImpact(mkRune('rune_echo_reservoir'), emptyTideSnap).text).toContain('+65→+80（联动蓄势潮涌）');
  });

  it('Audit P1-3: surfaces Block 25 mutator preview linkage (mut_chain_detonation & mut_execution_window) and routes pact_ember_frenzy through computeTeamCritChanceRaw', () => {
    const mkRune = (runeId: RuneId): RewardChoice => ({
      index: 0,
      kind: 'rune',
      runeId,
      title: RUNE_DEFS[runeId].name,
      badge: '灵品符文',
      color: RUNE_DEFS[runeId].color,
      headline: RUNE_DEFS[runeId].shortEffect,
      subline: RUNE_DEFS[runeId].desc,
      willStarUp: null,
      synergyDeltas: [],
    });

    // 1) mut_chain_detonation linkage on burn, frost, and debuff-exploit runes
    const chainSnap = new RunelineSim(251901, {
      mapId: 'mirror_crossing',
      waveSet: 'm1_full',
      startWave: 2,
      enableDraft: false,
      starterHeroes: ['chizhu', 'linyan', 'jinge'],
      weeklyMutators: ['mut_chain_detonation'],
    }).getSnapshot();
    expect(computeRewardImpact(mkRune('rune_burn_spread'), chainSnap).text).toContain('联动蚀痕殉爆');
    expect(computeRewardImpact(mkRune('rune_shatter_chill'), chainSnap).text).toContain('联动蚀痕殉爆');
    expect(computeRewardImpact(mkRune('rune_debuff_surge'), chainSnap).text).toContain('联动蚀痕殉爆');

    // 2) mut_execution_window linkage on rune_first_strike, rune_mercy_cut, and crit runes (+ conditional <=45% 95% cap warn!)
    const execSnap = new RunelineSim(251902, {
      mapId: 'mirror_crossing',
      waveSet: 'm1_full',
      startWave: 2,
      enableDraft: false,
      starterHeroes: ['jinge', 'xingren'],
      weeklyMutators: ['mut_execution_window'],
    }).getSnapshot();
    expect(computeRewardImpact(mkRune('rune_first_strike'), execSnap).text).toContain('联动破壳斩势');
    expect(computeRewardImpact(mkRune('rune_mercy_cut'), execSnap).text).toContain('联动破壳斩势');
    expect(computeRewardImpact(mkRune('rune_crit_edge'), execSnap).text).toContain('联动破壳斩势');
    expect(computeRewardImpact(mkRune('rune_pierce_afterburn'), execSnap).text).toContain('联动破壳斩势');

    const highCritExecSnap = new RunelineSim(251903, {
      waveSet: 'm1_full',
      startWave: 2,
      enableDraft: false,
      starterHeroes: ['jinge', 'xingren'],
      starterRunes: ['rune_keen_blade'], // +8% crit -> 78% base
      bonusTagCounts: { 锋: 6, 影: 6 }, // 70% + 8% = 78%; +18% rune_crit_edge = 96% / +10% rune_pierce_afterburn = 88% (+15% <=45% = 103% > 95%!)
      weeklyMutators: ['mut_execution_window'],
    }).getSnapshot();
    const execCapWarn = computeRewardImpact(mkRune('rune_crit_edge'), highCritExecSnap);
    expect(execCapWarn.tone).toBe('warn');
    expect(execCapWarn.text).toContain(' · 暴伤');
    expect(execCapWarn.text).toContain('仅享+25%暴伤');

    // Audit R2 P1-2 & P2-2: rune_pierce_afterburn under mut_execution_window <=45% crit overflow maps to '⚠ 收益溢出' (NOT '⚠ 缺前置'),
    // while deploying zero single-target heroes still maps to '⚠ 缺前置', and non-near-cap execCritOverflow preserves spacing!
    const midCritExecSnap = new RunelineSim(251905, {
      waveSet: 'm1_full',
      startWave: 2,
      enableDraft: false,
      starterHeroes: ['jinge', 'xingren'],
      bonusTagCounts: { 锋: 6, 影: 6 }, // 70% + 18% rune_crit_edge = 88% (+15% = 103% > 95%, nearCritCap=false, execCritOverflow=true!)
      weeklyMutators: ['mut_execution_window'],
    }).getSnapshot();
    const midCritEdge = computeRewardImpact(mkRune('rune_crit_edge'), midCritExecSnap);
    expect(midCritEdge.tone).toBe('warn');
    expect(midCritEdge.text).toContain('70%→88% · 暴伤');
    expect(midCritEdge.text).toContain('将触95%上限');

    const pierceOverflowImpact = computeRewardImpact(mkRune('rune_pierce_afterburn'), highCritExecSnap);
    expect(pierceOverflowImpact.tone).toBe('warn');
    expect(pierceOverflowImpact.text).toContain('将触95%上限');
    const pierceOverflowDisplay = formatRewardCardDisplay(mkRune('rune_pierce_afterburn'), highCritExecSnap);
    expect(pierceOverflowDisplay.fitTag.label).toBe('⚠ 收益溢出');

    const noSingleExecSnap = new RunelineSim(251906, {
      waveSet: 'm1_full',
      startWave: 2,
      enableDraft: false,
      starterHeroes: ['chizhu'], // splash-only hero, 0 single-target heroes
      weeklyMutators: ['mut_execution_window'],
    }).getSnapshot();
    expect(formatRewardCardDisplay(mkRune('rune_pierce_afterburn'), noSingleExecSnap).fitTag.label).toBe('⚠ 缺前置');

    // 3) pact_ember_frenzy includes mut_bastion_fervor shield crit via computeTeamCritChanceRaw
    const fervorSnap: SimSnapshot = {
      ...new RunelineSim(251904, {
        waveSet: 'm1_full',
        startWave: 2,
        enableDraft: false,
        starterHeroes: ['jinge'],
        weeklyMutators: ['mut_bastion_fervor'],
      }).getSnapshot(),
      gateShield: 5, // +20% crit from mut_bastion_fervor
    };
    const emberPactChoice: RewardChoice = {
      index: 0,
      kind: 'pact',
      pactId: 'pact_ember_frenzy',
      title: '焚血灵引',
      badge: '无尽奇策',
      color: 'vermilion',
      headline: '',
      subline: '',
      willStarUp: null,
      synergyDeltas: [],
    };
    expect(computeRewardImpact(emberPactChoice, fervorSnap).text).toContain('暴击 20%→34%');
  });

  it('M18-10: surfaces active mutator & leyline context pills, open ideal-terrain slot counts, Tri-Balance/Mirror hero cues, armor-pen cap & 0-enabler pact_frost_shatter warn', () => {
    // 1) Context pills include active Ascension leyline (missing Tri-Balance) + active mutators
    const triMutSim = new RunelineSim(181010, {
      mapId: 'qingya_trail',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu'], // slot 0 highland, slot 1 choke -> spring missing!
      weeklyMutators: ['mut_execution_window', 'mut_overcharge_tide'],
    });
    const triMutSnap = triMutSim.getSnapshot();
    const pills = formatRewardContextPills(triMutSnap);
    expect(pills.some((p) => p.text.includes('三才未齐') && p.text.includes('泉眼') && p.tone === 'warn')).toBe(true);
    expect(pills.some((p) => p.text.includes('奇局：') && p.text.includes('破壳斩势') && p.text.includes('蓄势潮涌'))).toBe(
      true,
    );

    // 2) New Spring hero card highlights open Spring slots AND ✦立启三才阵!
    const linyanChoice: RewardChoice = {
      index: 0,
      kind: 'hero',
      heroId: 'linyan',
      title: '凛砚',
      badge: '招募英雄',
      color: 'cyan',
      headline: '',
      subline: '',
      willStarUp: null,
      synergyDeltas: [],
    };
    const linyanImpact = computeRewardImpact(linyanChoice, triMutSnap);
    expect(linyanImpact.text).toContain('推荐「泉眼」(空2位)');
    expect(linyanImpact.text).toContain('✦立启三才阵!');

    // 3) Map #5 new hero sharing tag with opposite occupied slot surfaces ⇄可镜映
    const map5Snap = new RunelineSim(181011, {
      mapId: 'mirror_crossing',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'], // slot 0 (锋/盾), opposite slot 7 empty!
    }).getSnapshot();
    const qingsuoChoice: RewardChoice = {
      index: 0,
      kind: 'hero',
      heroId: 'qingsuo', // 星/盾 -> shares 盾 with jinge on opposite slot 0!
      title: '青梭',
      badge: '招募英雄',
      color: 'cyan',
      headline: '',
      subline: '',
      willStarUp: null,
      synergyDeltas: [],
    };
    expect(computeRewardImpact(qingsuoChoice, map5Snap).text).toContain('⇄可镜映(金戈)');

    // 4) pact_frost_shatter with 0 control/armor-break enablers warns ⚠ 缺前置
    const zeroEnablerSnap = new RunelineSim(181012, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['chizhu', 'xingren'], // neither frost nor armor-break!
    }).getSnapshot();
    const frostPact: RewardChoice = {
      index: 0,
      kind: 'pact',
      pactId: 'pact_frost_shatter',
      title: '镇煞玄镜',
      badge: '无尽奇策',
      color: 'cyan',
      headline: '',
      subline: '代价：无尽敌军护甲永久 +10',
      willStarUp: null,
      synergyDeltas: [],
    };
    const frostPactImpact = computeRewardImpact(frostPact, zeroEnablerSnap);
    expect(frostPactImpact.tone).toBe('warn');
    expect(frostPactImpact.text).toContain('0 名控场/破甲手');
    expect(formatRewardCardDisplay(frostPact, zeroEnablerSnap).fitTag).toEqual({
      label: '⚠ 缺前置',
      tone: 'warn',
    });

    // 5) mut_ascendant_stars exact mutator name ('星芒齐辉') on rune_star_resonance + armor-pen 100% cap note
    const starMutSnap = new RunelineSim(181013, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'jinge', 'jinge'], // 2★ jinge
      weeklyMutators: ['mut_ascendant_stars'],
    }).getSnapshot();
    const starResRune: RewardChoice = {
      index: 0,
      kind: 'rune',
      runeId: 'rune_star_resonance',
      title: RUNE_DEFS.rune_star_resonance.name,
      badge: '灵品符文',
      color: 'gold',
      headline: RUNE_DEFS.rune_star_resonance.shortEffect,
      subline: RUNE_DEFS.rune_star_resonance.desc,
      willStarUp: null,
      synergyDeltas: [],
    };
    expect(computeRewardImpact(starResRune, starMutSnap).text).toContain('联动星芒齐辉');

    const highPenSnap = new RunelineSim(181014, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
      bonusTagCounts: { 锋: 6 }, // 50% pen
      starterRunes: ['rune_pierce_stone', 'rune_first_strike'], // +30% + 10% -> 90% >= 85%
    }).getSnapshot();
    const firstStrikeRune: RewardChoice = {
      index: 0,
      kind: 'rune',
      runeId: 'rune_first_strike',
      title: RUNE_DEFS.rune_first_strike.name,
      badge: '凡品符文',
      color: 'gold',
      headline: RUNE_DEFS.rune_first_strike.shortEffect,
      subline: RUNE_DEFS.rune_first_strike.desc,
      willStarUp: null,
      synergyDeltas: [],
    };
    expect(computeRewardImpact(firstStrikeRune, highPenSnap).text).toContain('上限100%');
  });

  it('M18-11: completes 16/16 mutator preview parity (mut_ascendant_stars, mut_ideal_resonance, mut_status_amplify burn/debuff/frost+pact, mut_bastion_fervor)', () => {
    const mkRune = (runeId: RuneId): RewardChoice => ({
      index: 0,
      kind: 'rune',
      runeId,
      title: RUNE_DEFS[runeId].name,
      badge: '灵品符文',
      color: RUNE_DEFS[runeId].color,
      headline: RUNE_DEFS[runeId].shortEffect,
      subline: RUNE_DEFS[runeId].desc,
      willStarUp: null,
      synergyDeltas: [],
    });

    // 1) mut_ascendant_stars full numerical linkage on both star-up hero & rune_star_resonance
    const ascStarsSnap = new RunelineSim(181101, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'jinge', 'jinge'],
      weeklyMutators: ['mut_ascendant_stars'],
    }).getSnapshot();
    const starUpHero: RewardChoice = {
      index: 0,
      kind: 'hero',
      heroId: 'jinge',
      title: '金戈',
      badge: '★ 升至3星',
      color: 'gold',
      headline: '',
      subline: '',
      willStarUp: 3,
      synergyDeltas: [],
    };
    expect(computeRewardImpact(starUpHero, ascStarsSnap).text).toContain(
      '联动星芒齐辉（非散阵大招+35%/普攻+12%/攻速+10%）',
    );
    expect(computeRewardImpact(mkRune('rune_star_resonance'), ascStarsSnap).text).toContain(
      '联动星芒齐辉（非散阵大招+35%/普攻+12%/攻速+10%）',
    );

    // 2) mut_ideal_resonance linkage ONLY when ideal-resonant hero occupies terrain (never on neutral/non-ideal!) + rune_tri_terrain
    const idealResSnap = new RunelineSim(181102, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu'], // slot 0 highland (jinge ideal), slot 1 choke (chizhu ideal)
      weeklyMutators: ['mut_ideal_resonance'],
    }).getSnapshot();
    const newSpringHero: RewardChoice = {
      index: 0,
      kind: 'hero',
      heroId: 'linyan',
      title: '凛砚',
      badge: '招募英雄',
      color: 'cyan',
      headline: '',
      subline: '',
      willStarUp: null,
      synergyDeltas: [],
    };
    expect(computeRewardImpact(newSpringHero, idealResSnap).text).toContain('联动地脉同调');
    expect(computeRewardImpact(mkRune('rune_highland_crown'), idealResSnap).text).toContain(
      '联动地脉同调（绝配+12%暴击/+15%穿甲/+10%回能）',
    );
    expect(computeRewardImpact(mkRune('rune_tri_terrain'), idealResSnap).text).toContain(
      '联动地脉同调（2名绝配）',
    );
    const terrainPact: RewardChoice = {
      index: 0,
      kind: 'pact',
      pactId: 'pact_terrain_resonance',
      title: '山河共鸣',
      badge: '无尽奇策',
      color: 'gold',
      headline: '',
      subline: '',
      willStarUp: null,
      synergyDeltas: [],
    };
    expect(computeRewardImpact(terrainPact, idealResSnap).text).toContain('联动地脉同调');

    // Negative guard: non-ideal heroes (chizhu on highland is good, jinge on choke is neutral) MUST NOT claim 联动地脉同调 or inflate fitTag!
    const nonIdealSnap = new RunelineSim(181105, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['chizhu', 'jinge'], // slot 0 highland (chizhu=good), slot 1 choke (jinge=neutral!)
      weeklyMutators: ['mut_ideal_resonance'],
    }).getSnapshot();
    expect(computeRewardImpact(mkRune('rune_highland_crown'), nonIdealSnap).text).not.toContain('联动地脉同调');
    expect(formatRewardCardDisplay(mkRune('rune_highland_crown'), nonIdealSnap).fitTag.label).toBe('✓ 立即可用');
    expect(computeRewardImpact(mkRune('rune_choke_furnace'), nonIdealSnap).text).not.toContain('联动地脉同调');
    expect(computeRewardImpact(terrainPact, nonIdealSnap).text).not.toContain('联动地脉同调');

    // 3) mut_status_amplify: burn DoT +25% (NOT rune_burn_catalyst direct-hit!), debuff +40%/+10%, frost CC resist warn & pure armor-break pact!
    const statusAmpSnap = new RunelineSim(181103, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['chizhu', 'linyan', 'jinge'],
      weeklyMutators: ['mut_status_amplify'],
    }).getSnapshot();
    expect(computeRewardImpact(mkRune('rune_cinder_oil'), statusAmpSnap).text).toContain(
      '联动蚀墨烈痕（灼烧+25%）',
    );
    // Negative guard: rune_burn_catalyst is vsBurningDamageMult direct-hit only, MUST NOT claim 灼烧+25% or inflate fitTag!
    const catalystImpact = computeRewardImpact(mkRune('rune_burn_catalyst'), statusAmpSnap);
    expect(catalystImpact.text).not.toContain('联动蚀墨烈痕');
    expect(formatRewardCardDisplay(mkRune('rune_burn_catalyst'), statusAmpSnap).fitTag.label).toBe('✓ 立即可用');
    expect(computeRewardImpact(mkRune('rune_debuff_surge'), statusAmpSnap).text).toContain(
      '联动蚀墨烈痕（破防时长+40%/直伤+10%）',
    );
    const frostImpact = computeRewardImpact(mkRune('rune_deep_frost'), statusAmpSnap);
    expect(frostImpact.text).toContain(' · ⚠ 蚀墨烈痕敌控抗+15%');
    expect(frostImpact.text).not.toContain('）（⚠');
    const frostPact: RewardChoice = {
      index: 0,
      kind: 'pact',
      pactId: 'pact_frost_shatter',
      title: '镇煞玄镜',
      badge: '无尽奇策',
      color: 'cyan',
      headline: '',
      subline: '',
      willStarUp: null,
      synergyDeltas: [],
    };
    expect(computeRewardImpact(frostPact, statusAmpSnap).text).toContain('⚠ 蚀墨烈痕敌控抗+15%');
    // Pure armor-break squad (jinge only, 0 frost) gets positive debuff linkage rather than CC-resist warning
    const armorBreakOnlySnap = new RunelineSim(181106, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_status_amplify'],
    }).getSnapshot();
    expect(computeRewardImpact(frostPact, armorBreakOnlySnap).text).toContain('联动蚀墨烈痕破防+40%');

    // 4) mut_bastion_fervor linkage on rune_shield_bulwark (only when shield source exists) & rune_ult_shield
    const fervorSnap = new RunelineSim(181104, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['luodun', 'jinge'],
      weeklyMutators: ['mut_bastion_fervor'],
    }).getSnapshot();
    expect(computeRewardImpact(mkRune('rune_shield_bulwark'), fervorSnap).text).toContain(
      '联动玄盾激锋（持盾叠攻速/暴击）',
    );
    expect(computeRewardImpact(mkRune('rune_ult_shield'), fervorSnap).text).toContain(
      '联动玄盾激锋（持盾叠攻速/暴击）',
    );
    const noShieldFervorSnap = new RunelineSim(181107, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['chizhu'], // 0 shield source
      weeklyMutators: ['mut_bastion_fervor'],
    }).getSnapshot();
    expect(computeRewardImpact(mkRune('rune_shield_bulwark'), noShieldFervorSnap).text).not.toContain(
      '联动玄盾激锋',
    );
  });

  it('M18-12: computes context-aware Opening Draft fit cues, remaining ideal slots, concise passives & clean Endless Pact live impacts', () => {
    // 1) Map #1 (qingya_trail) Ascension Tri-Balance progression: 0 picked -> no spam, 1 picked -> 补三才·地形, 2 picked -> 补齐三才阵
    const pTri0 = computeDraftCandidatePreview('luodun', [], 'qingya_trail', {
      difficulty: 'ink_tribulation',
    });
    expect(pTri0.fitCue).toBeNull();
    expect(pTri0.remainingTerrainSlots).toBe(3);
    expect(pTri0.concisePassive).toContain('被动：');

    const pTri1 = computeDraftCandidatePreview('luodun', ['jinge'], 'qingya_trail', {
      difficulty: 'ink_tribulation',
    });
    expect(pTri1.fitCue).toEqual({ label: '✦ 补三才·隘口', tone: 'good' });

    const pTri2 = computeDraftCandidatePreview('luodun', ['jinge', 'linyan'], 'qingya_trail', {
      difficulty: 'ink_tribulation',
    });
    expect(pTri2.fitCue).toEqual({ label: '✦ 补齐三才阵', tone: 'good' });

    // Terrain saturation warning when remaining ideal slots reach 0 on Ascension or terrain mutators
    // qingya_trail has 2 spring slots; picking 2 spring heroes saturates spring for a 3rd spring candidate
    const pFull = computeDraftCandidatePreview('shuangxing', ['linyan', 'xuanpan'], 'qingya_trail', {
      difficulty: 'ink_tribulation',
    });
    expect(pFull.remainingTerrainSlots).toBe(0);
    expect(pFull.fitCue).toEqual({ label: '⚠ 绝配位已满', tone: 'warn' });

    // Already-picked hero never shows stale fitCue
    const pAlreadyPicked = computeDraftCandidatePreview('linyan', ['linyan', 'jinge'], 'qingya_trail', {
      difficulty: 'ink_tribulation',
    });
    expect(pAlreadyPicked.fitCue).toBeNull();

    // 2) Map #5 (mirror_crossing) cross-bank Mirror Link partner detection (even at Tier 1!)
    const pMirror = computeDraftCandidatePreview('chigang', ['shuangzhu'], 'mirror_crossing', {
      difficulty: 'normal',
    });
    expect(pMirror.fitCue).toEqual({ label: '⇄ 镜映(霜烛)', tone: 'mirror' });

    // 3) Map #2/3/4 Ascension leyline ideal-terrain match
    expect(
      computeDraftCandidatePreview('linyan', [], 'youjian_ravine', { difficulty: 'ink_tribulation' })
        .fitCue,
    ).toEqual({ label: '✦ 契合幽泉脉', tone: 'good' });
    expect(
      computeDraftCandidatePreview('jinge', [], 'star_summit', { difficulty: 'ink_tribulation' })
        .fitCue,
    ).toEqual({ label: '✦ 契合孤峰高台', tone: 'good' });
    expect(
      computeDraftCandidatePreview('luodun', [], 'ink_spiral', { difficulty: 'ink_tribulation' })
        .fitCue,
    ).toEqual({ label: '✦ 契合墨涡隘口', tone: 'good' });

    // 4) Mutator & Tier-3 veiled_raiders counter cues (stealth cue stops once 1 detector is picked)
    expect(
      computeDraftCandidatePreview('luodun', [], 'qingya_trail', {
        difficulty: 'normal',
        weeklyMutators: ['mut_bastion_fervor'],
      }).fitCue,
    ).toEqual({ label: '✦ 契合玄盾激锋', tone: 'good' });
    expect(
      computeDraftCandidatePreview('linyan', [], 'qingya_trail', {
        difficulty: 'abyss_seal',
      }).fitCue,
    ).toEqual({ label: '✦ 反隐破暗雾', tone: 'good' });
    // Once 1 stealth detector is picked, another stealth hero won't redundantly show 反隐破暗雾 (here Tri-Balance or null)
    const pAfterStealth = computeDraftCandidatePreview('jinsha', ['linyan'], 'star_summit', {
      difficulty: 'abyss_seal',
    });
    expect(pAfterStealth.fitCue?.label).not.toBe('✦ 反隐破暗雾');

    // 5) Endless Pact computeRewardImpact: live computePerfectUltMult on pact_overdrive_ult & no duplicate static 代价 on cost-line pacts
    const pactSnap = new RunelineSim(181201, {
      waveSet: 'm1_full',
      difficulty: 'ink_tribulation', // diffBonus = +0.10 -> 1.60x base perfect ult
      enableDraft: false,
      starterHeroes: ['jinge', 'linyan', 'luodun'],
    }).getSnapshot();
    const mkPact = (pactId: (typeof ALL_ENDLESS_PACT_IDS)[number]): RewardChoice => ({
      index: 0,
      kind: 'pact',
      pactId,
      title: ENDLESS_PACT_DEFS[pactId].name,
      badge: '无尽奇策',
      color: ENDLESS_PACT_DEFS[pactId].color,
      headline: ENDLESS_PACT_DEFS[pactId].headline,
      subline: ENDLESS_PACT_DEFS[pactId].subline,
      willStarUp: pactId === 'pact_star_ascend' ? 3 : null,
      synergyDeltas: [],
    });

    const overdriveImp = computeRewardImpact(mkPact('pact_overdrive_ult'), pactSnap);
    expect(overdriveImp.text).toBe('破阵绝机 1.60×→1.95× · 大招碎盾 2.2×');
    expect(overdriveImp.text).not.toContain('代价');

    for (const pid of [
      'pact_star_ascend',
      'pact_frost_shatter',
      'pact_terrain_resonance',
      'pact_blood_forge',
    ] as const) {
      expect(computeRewardImpact(mkPact(pid), pactSnap).text).not.toContain('代价');
    }

    // 6) Edge cases: duplicate pickedIds dedup, 2+ Mirror partners, Tier-1 terrain mutator saturation,
    //    splash-only mut_chain_detonation contrast, and stacked/flux/resonance_surge pact_overdrive_ult
    const pDupPicked = computeDraftCandidatePreview(
      'shuangxing',
      ['linyan', 'linyan'],
      'qingya_trail',
      { difficulty: 'ink_tribulation' },
    );
    expect(pDupPicked.remainingTerrainSlots).toBe(1);
    expect(pDupPicked.fitCue?.tone).not.toBe('warn');

    const pMultiMirror = computeDraftCandidatePreview(
      'shuangzhu',
      ['chigang', 'bingzhang'],
      'mirror_crossing',
      { difficulty: 'normal' },
    );
    expect(pMultiMirror.fitCue).toEqual({ label: '⇄ 镜映(赤罡等)', tone: 'mirror' });

    const pTier1MutFull = computeDraftCandidatePreview(
      'shuangxing',
      ['linyan', 'xuanpan'],
      'qingya_trail',
      { difficulty: 'normal', weeklyMutators: ['mut_ideal_resonance'] },
    );
    expect(pTier1MutFull.fitCue).toEqual({ label: '⚠ 绝配位已满', tone: 'warn' });

    const pTier1ChokeFull = computeDraftCandidatePreview(
      'shuangxing',
      ['linyan', 'xuanpan'],
      'qingya_trail',
      { difficulty: 'normal', weeklyMutators: ['mut_choke_mastery'] },
    );
    expect(pTier1ChokeFull.fitCue).toEqual({ label: '⚠ 绝配位已满', tone: 'warn' });

    // mut_chain_detonation highlights splash basic-attack status spreaders (luodun) and stays clean on ult-only debuffers (jinge)
    expect(
      computeDraftCandidatePreview('luodun', [], 'qingya_trail', {
        difficulty: 'normal',
        weeklyMutators: ['mut_chain_detonation'],
      }).fitCue,
    ).toEqual({ label: '✦ 群挂状态殉爆', tone: 'good' });
    expect(
      computeDraftCandidatePreview('jinge', [], 'qingya_trail', {
        difficulty: 'normal',
        weeklyMutators: ['mut_chain_detonation'],
      }).fitCue,
    ).toBeNull();

    // pact_overdrive_ult with stacked pact + resonance_flux (+0.25) + mut_resonance_surge (1.3x)
    const stackedFluxSnap: SimSnapshot = {
      ...pactSnap,
      endlessPacts: ['pact_overdrive_ult'],
      endlessAffixes: ['resonance_flux'],
      weeklyMutators: ['mut_resonance_surge'],
    };
    // base = (1.5 + 0.35 + 0.10 + 0.25) * 1.3 = 2.20 * 1.3 = 2.86 -> next = 2.55 * 1.3 = 3.315 -> 3.32x
    expect(computeRewardImpact(mkPact('pact_overdrive_ult'), stackedFluxSnap).text).toBe(
      '破阵绝机 2.86×→3.32× · 大招碎盾 2.2×',
    );
  });

  it('v11 P1-3/P1-4: aligns computeEffectiveWaveStartShield with mut_glass_cannon/mut_iron_vanguard/pacts & xuanpan ally-only copy', () => {
    const mkRuneChoice = (runeId: RuneId): RewardChoice => ({
      index: 0,
      kind: 'rune',
      runeId,
      title: RUNE_DEFS[runeId].name,
      badge: '符文',
      color: RUNE_DEFS[runeId].color,
      headline: RUNE_DEFS[runeId].shortEffect,
      subline: RUNE_DEFS[runeId].desc,
      willStarUp: null,
      synergyDeltas: [],
    });

    // 1) mut_glass_cannon with 0 base shield: +1 waveStartShield rounds down via floor(1/2)=0 and warns!
    const glassSim = new RunelineSim(51141, {
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_glass_cannon'],
    });
    const glassSnap = glassSim.getSnapshot();
    expect(computeEffectiveWaveStartShield(glassSnap, 0, 0)).toBe(0);
    expect(computeEffectiveWaveStartShield(glassSnap, 1, 1)).toBe(0);
    const jadeGlass = computeRewardImpact(mkRuneChoice('rune_jade_repair'), glassSnap);
    expect(jadeGlass.text).toContain('每波护盾 0→0（背水破釜减半取整）');
    expect(jadeGlass.tone).toBe('warn');

    // 2) mut_iron_vanguard with 盾(2) (raw 3 -> effective 6): rune_gate_bastion (+2 raw -> effective 10)
    const ironSim = new RunelineSim(51142, {
      starterHeroes: ['jinge', 'luodun'],
      weeklyMutators: ['mut_iron_vanguard'],
    });
    const ironSnap = ironSim.getSnapshot();
    expect(computeEffectiveWaveStartShield(ironSnap, 0, 0)).toBe(6);
    expect(computeEffectiveWaveStartShield(ironSnap, 2, 2)).toBe(10);
    const bastionIron = computeRewardImpact(mkRuneChoice('rune_gate_bastion'), ironSnap);
    expect(bastionIron.text).toContain('每波护盾 6→10');

    // 3) pact_gate_fortify (+2 raw) & pact_dual_echo cap clamping mirror engine.ts:2758-2771
    const pactShieldSnap: SimSnapshot = {
      ...ironSnap,
      weeklyMutators: [],
      endlessPacts: ['pact_gate_fortify'],
    };
    expect(computeEffectiveWaveStartShield(pactShieldSnap, 0, 0)).toBe(5);
    const dualEchoCappedSnap: SimSnapshot = {
      ...ironSnap,
      weeklyMutators: [],
      endlessPacts: ['pact_dual_echo', 'pact_dual_echo'], // cap = max(4,3) - 2 = 2, clamps 盾(2) raw 3 -> 2
    };
    expect(computeEffectiveWaveStartShield(dualEchoCappedSnap, 0, 0)).toBe(2);

    // 4) xuanpan hero card summary says 友军回能8 (not 全队回能8)
    const xuanpanMeta = getRewardCardMeta({
      index: 0,
      kind: 'hero',
      heroId: 'xuanpan',
      title: HERO_DEFS.xuanpan.name,
      badge: '新上阵',
      color: 'gold',
      headline: '',
      subline: '',
      willStarUp: null,
      synergyDeltas: [],
    });
    expect(xuanpanMeta.ultShort).toContain('友军回能8');
    expect(xuanpanMeta.ultShort).not.toContain('全队回能8');
  });

  it('M18-15: surfaces Ascension/heavy-armor threats in context pills, hero counter & saturation cues, emblem live stats, effective shield caps & overcharge caveat', () => {
    const mkRuneChoice = (runeId: RuneId, activatesTier: 0 | 2 | 4 | 6 = 0): RewardChoice => ({
      index: 0,
      kind: 'rune',
      runeId,
      title: RUNE_DEFS[runeId].name,
      badge: '符文',
      color: RUNE_DEFS[runeId].color,
      headline: RUNE_DEFS[runeId].shortEffect,
      subline: RUNE_DEFS[runeId].desc,
      willStarUp: null,
      synergyDeltas: RUNE_DEFS[runeId].effects.bonusTag
        ? [
            {
              tag: RUNE_DEFS[runeId].effects.bonusTag!,
              fromCount: 1,
              toCount: 2,
              activatesTier,
              missingForNext: activatesTier > 0 ? 2 : 1,
            },
          ]
        : [],
    });
    const mkHeroChoice = (heroId: HeroId): RewardChoice => ({
      index: 0,
      kind: 'hero',
      heroId,
      title: HERO_DEFS[heroId].name,
      badge: '招募英雄',
      color: HERO_DEFS[heroId].color,
      headline: '',
      subline: '',
      willStarUp: null,
      synergyDeltas: [],
    });

    // 1) Context pills mirror analyzeUpcomingWaveThreats (heavy armor + Ascension vanguard shield + veiled stealth)
    const w2TribPills = formatRewardContextPills(
      new RunelineSim(181511, {
        waveSet: 'm1_full',
        difficulty: 'ink_tribulation',
        startWave: 2,
        starterHeroes: ['jinge'],
      }).getSnapshot(),
    );
    const w2TraitPill = w2TribPills.find((p) => p.text.includes('下波第2波'));
    expect(w2TraitPill?.text).toContain('护盾');
    expect(w2TraitPill?.text).toContain('重甲');

    const w7AbyssPills = formatRewardContextPills(
      new RunelineSim(181512, {
        waveSet: 'm1_full',
        difficulty: 'abyss_seal',
        startWave: 7,
        starterHeroes: ['jinge'],
      }).getSnapshot(),
    );
    expect(w7AbyssPills.some((p) => p.text.includes('隐身'))).toBe(true);

    // 2) Hero missing-counter cues (anti-stealth, charge-breaker, anti-air) & Ascension ideal-terrain saturation
    const w7AbyssSnap = new RunelineSim(181513, {
      waveSet: 'm1_full',
      difficulty: 'abyss_seal',
      startWave: 7,
      starterHeroes: ['jinge'], // no anti-stealth
    }).getSnapshot();
    expect(computeRewardImpact(mkHeroChoice('linyan'), w7AbyssSnap).text).toContain('下波含隐身·补反隐');

    const w12NoBreakerSnap = new RunelineSim(181514, {
      waveSet: 'm1_full',
      startWave: 12,
      starterHeroes: ['xingren', 'hanfeng'], // hanfeng is slow-only (no knockback/freeze), NOT a charge breaker!
    }).getSnapshot();
    expect(computeRewardImpact(mkHeroChoice('jinge'), w12NoBreakerSnap).text).toContain('下波含冲阵·补断冲');
    expect(computeRewardImpact(mkHeroChoice('xueya'), w12NoBreakerSnap).text).not.toContain('补断冲');
    expect(computeRewardImpact(mkHeroChoice('xuanshu'), w12NoBreakerSnap).text).not.toContain('补断冲');

    const w15NoAirSnap = new RunelineSim(181515, {
      waveSet: 'm1_full',
      startWave: 15, // gale_moth flying
      starterHeroes: ['chizhu'],
    });
    expect(w15NoAirSnap.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 })).toBe(true); // move chizhu off highland
    expect(computeRewardImpact(mkHeroChoice('jinge'), w15NoAirSnap.getSnapshot()).text).toContain(
      '下波含飞行·补防空',
    );

    // Map 5 (mirror_crossing) has 2 highland slots (#0 and #4); fill both with highland-ideal heroes on ink_tribulation
    const satSim = new RunelineSim(181516, {
      mapId: 'mirror_crossing',
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'xingren'],
    });
    expect(satSim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 4 })).toBe(true);
    const satImpact = computeRewardImpact(mkHeroChoice('xueya'), satSim.getSnapshot());
    expect(satImpact.text).toContain('⚠绝配位已满');
    expect(satImpact.tone).toBe('warn');

    // 3) All 6 Synergy Emblems surface live secondary stat/cap deltas (incl. newly activated tier bonuses!)
    const embSnap = new RunelineSim(181517, {
      waveSet: 'm1_full',
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
    }).getSnapshot();
    expect(computeRewardImpact(mkRuneChoice('rune_emblem_shadow', 2), embSnap).text).toContain('暴击 0%→12%');
    expect(computeRewardImpact(mkRuneChoice('rune_emblem_shadow', 4), embSnap).text).toContain('暴击 0%→32%');
    expect(computeRewardImpact(mkRuneChoice('rune_emblem_blade'), embSnap).text).toContain('穿甲 0%→15%');
    expect(computeRewardImpact(mkRuneChoice('rune_emblem_blade', 2), embSnap).text).toContain('穿甲 0%→40%');
    expect(computeRewardImpact(mkRuneChoice('rune_emblem_shield'), embSnap).text).toContain('每波盾 0→2');
    expect(computeRewardImpact(mkRuneChoice('rune_emblem_shield', 2), embSnap).text).toContain('每波盾 0→5');
    expect(computeRewardImpact(mkRuneChoice('rune_emblem_flame'), embSnap).text).toContain('灼烧伤+18%(1名)');
    expect(computeRewardImpact(mkRuneChoice('rune_emblem_frost'), embSnap).text).toContain('控时+8%(1名)');
    expect(computeRewardImpact(mkRuneChoice('rune_emblem_star'), embSnap).text).toContain('回能+5%');

    // 4) Effective shield caps under mut_iron_vanguard (2x) in rune_shield_bulwark & pact_gate_fortify
    const ironSnap = new RunelineSim(181518, {
      waveSet: 'm1_full',
      starterHeroes: ['luodun'],
      weeklyMutators: ['mut_iron_vanguard'],
    }).getSnapshot();
    expect(computeRewardImpact(mkRuneChoice('rune_shield_bulwark'), ironSnap).text).toContain('盾上限 8→12');
    const fortifyChoice: RewardChoice = {
      index: 0,
      kind: 'pact',
      pactId: 'pact_gate_fortify',
      title: ENDLESS_PACT_DEFS.pact_gate_fortify.name,
      badge: '无尽奇策',
      color: 'gold',
      headline: ENDLESS_PACT_DEFS.pact_gate_fortify.headline,
      subline: ENDLESS_PACT_DEFS.pact_gate_fortify.subline,
      willStarUp: null,
      synergyDeltas: [],
    };
    expect(computeRewardImpact(fortifyChoice, ironSnap).text).toContain('每波盾 0→4 / 上限 8→16');

    // 5) pact_ember_frenzy warns when crit chance is already capped at 95%
    const critCappedSnap: SimSnapshot = {
      ...embSnap,
      synergyBonuses: { ...embSnap.synergyBonuses, critChance: 0.95 },
    };
    const emberChoice: RewardChoice = {
      index: 0,
      kind: 'pact',
      pactId: 'pact_ember_frenzy',
      title: ENDLESS_PACT_DEFS.pact_ember_frenzy.name,
      badge: '无尽奇策',
      color: 'vermilion',
      headline: ENDLESS_PACT_DEFS.pact_ember_frenzy.headline,
      subline: ENDLESS_PACT_DEFS.pact_ember_frenzy.subline,
      willStarUp: null,
      synergyDeltas: [],
    };
    const emberImpact = computeRewardImpact(emberChoice, critCappedSnap);
    expect(emberImpact.tone).toBe('warn');
    expect(emberImpact.text).toContain('暴击 95%（满上限）');

    // 6) rune_overcharge_amp caveat warns about early/conflict forfeiture
    expect(formatRewardCardDisplay(mkRuneChoice('rune_overcharge_amp'), embSnap).caveatLine).toContain(
      '早放/冲突清空蓄势',
    );
  });

  it('M18-16: wires Block 28 exact R7 values (mut_crossfire_tempo & mut_gate_crescendo) across draft, hero, rune, caveat & pact previews', () => {
    const mkRuneChoice = (runeId: RuneId): RewardChoice => ({
      index: 0,
      kind: 'rune',
      runeId,
      title: RUNE_DEFS[runeId].name,
      badge: '符文',
      color: RUNE_DEFS[runeId].color,
      headline: RUNE_DEFS[runeId].shortEffect,
      subline: RUNE_DEFS[runeId].desc,
      willStarUp: null,
      synergyDeltas: [],
    });
    const mkHeroChoice = (heroId: HeroId): RewardChoice => ({
      index: 0,
      kind: 'hero',
      heroId,
      title: HERO_DEFS[heroId].name,
      badge: '招募英雄',
      color: HERO_DEFS[heroId].color,
      headline: '',
      subline: '',
      willStarUp: null,
      synergyDeltas: [],
    });
    const mkPactChoice = (pactId: (typeof ALL_ENDLESS_PACT_IDS)[number]): RewardChoice => ({
      index: 0,
      kind: 'pact',
      pactId,
      title: ENDLESS_PACT_DEFS[pactId].name,
      badge: '无尽奇策',
      color: ENDLESS_PACT_DEFS[pactId].color,
      headline: ENDLESS_PACT_DEFS[pactId].headline,
      subline: ENDLESS_PACT_DEFS[pactId].subline,
      willStarUp: null,
      synergyDeltas: [],
    });

    // 1) Draft fitCues for mut_crossfire_tempo & mut_gate_crescendo
    expect(
      computeDraftCandidatePreview('qingsuo', [], 'star_summit', {
        difficulty: 'normal',
        weeklyMutators: ['mut_crossfire_tempo'],
      }).fitCue,
    ).toEqual({ label: '✦ 接力充能核', tone: 'good' });
    expect(
      computeDraftCandidatePreview('jinge', ['xingren'], 'star_summit', {
        difficulty: 'normal',
        weeklyMutators: ['mut_crossfire_tempo'],
      }).fitCue,
    ).toEqual({ label: '✦ 补起手铺窗', tone: 'good' });
    expect(
      computeDraftCandidatePreview('chigang', [], 'youjian_ravine', {
        difficulty: 'normal',
        weeklyMutators: ['mut_gate_crescendo'],
      }).fitCue,
    ).toEqual({ label: '✦ 临关灼烧核', tone: 'good' });
    expect(
      computeDraftCandidatePreview('chizhu', [], 'youjian_ravine', {
        difficulty: 'normal',
        weeklyMutators: ['mut_gate_crescendo'],
      }).fitCue,
    ).toEqual({ label: '✦ 灼烧免前段税', tone: 'good' });
    expect(
      computeDraftCandidatePreview('xuanshu', [], 'youjian_ravine', {
        difficulty: 'normal',
        weeklyMutators: ['mut_gate_crescendo'],
      }).fitCue,
    ).toEqual({ label: '✦ 后段碎盾核', tone: 'good' });
    // Dual Block 28 mutators: non-crossfire heroes fall through to mut_gate_crescendo cues; moxiao has no shield-shatter mechanic
    expect(
      computeDraftCandidatePreview('chigang', ['qingsuo'], 'youjian_ravine', {
        difficulty: 'normal',
        weeklyMutators: ['mut_crossfire_tempo', 'mut_gate_crescendo'],
      }).fitCue,
    ).toEqual({ label: '✦ 临关灼烧核', tone: 'good' });
    expect(
      computeDraftCandidatePreview('luodun', ['qingsuo'], 'youjian_ravine', {
        difficulty: 'normal',
        weeklyMutators: ['mut_crossfire_tempo', 'mut_gate_crescendo'],
      }).fitCue,
    ).toEqual({ label: '✦ 灼烧免前段税', tone: 'good' });
    expect(
      computeDraftCandidatePreview('moxiao', [], 'youjian_ravine', {
        difficulty: 'normal',
        weeklyMutators: ['mut_gate_crescendo'],
      }).fitCue,
    ).toBeNull();

    // 2) mut_crossfire_tempo: duplicate hero warns 同名不触异将接力, synergistic runes & pacts surface exact +22%/+10/-6%/4.5s values
    const cfSnap = new RunelineSim(181611, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu'],
      weeklyMutators: ['mut_crossfire_tempo'],
    }).getSnapshot();
    expect(computeRewardImpact(mkHeroChoice('jinge'), cfSnap).text).toContain('同名不触异将接力');
    expect(computeRewardImpact(mkHeroChoice('qingsuo'), cfSnap).text).toContain('联动连阵交锋');
    expect(computeRewardImpact(mkRuneChoice('rune_perfect_echo'), cfSnap).text).toContain(
      '联动连阵交锋（叠异将接力+22%/返10能）',
    );
    expect(computeRewardImpact(mkRuneChoice('rune_combo_chain'), cfSnap).text).toContain(
      '助异将4.5s内续接',
    );
    expect(computeRewardImpact(mkRuneChoice('rune_echo_reservoir'), cfSnap).text).toContain(
      '3s余韵叠+12%攻速/抵-6%能税',
    );
    expect(computeRewardImpact(mkRuneChoice('rune_emblem_star'), cfSnap).text).toContain(
      '抵连阵-6%回能税',
    );
    expect(computeRewardImpact(mkPactChoice('pact_overdrive_ult'), cfSnap).text).toContain(
      '联动连阵交锋(+22%/返10能)',
    );
    expect(computeRewardImpact(mkPactChoice('pact_spirit_reforge'), cfSnap).text).toContain(
      '反超-6%回能税',
    );

    // 3) mut_gate_crescendo: exact R7 >=60% 1.50x shatter & <42% -20% burn DoT exemption (strictly excluding direct-hit rune_burn_catalyst!)
    const gateSnap = new RunelineSim(181612, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['chizhu', 'luodun', 'jinge'],
      weeklyMutators: ['mut_gate_crescendo'],
    }).getSnapshot();
    expect(computeRewardImpact(mkRuneChoice('rune_cinder_oil'), gateSnap).text).toContain(
      '灼烧DoT免前段<42%-20%',
    );
    expect(computeRewardImpact(mkRuneChoice('rune_burn_catalyst'), gateSnap).text).not.toContain(
      '灼烧DoT免前段',
    );
    expect(computeRewardImpact(mkRuneChoice('rune_ink_breaker'), gateSnap).text).toContain(
      '≥60%后段叠1.50×碎盾',
    );
    expect(computeRewardImpact(mkRuneChoice('rune_gate_bastion'), gateSnap).text).toContain(
      '≥78%叠+20%临关伤',
    );
    expect(computeRewardImpact(mkRuneChoice('rune_choke_knock'), gateSnap).text).toContain(
      '⚠ 临关绝斩勿在前段<42%早推',
    );
    expect(formatRewardCardDisplay(mkRuneChoice('rune_choke_knock'), gateSnap).caveatLine).toContain(
      '推回减伤区',
    );
    expect(formatRewardCardDisplay(mkRuneChoice('rune_first_strike'), gateSnap).caveatLine).toContain(
      '<42%直伤-20%',
    );
    expect(computeRewardImpact(mkPactChoice('pact_overdrive_ult'), gateSnap).text).toContain(
      '≥60%叠1.50×碎盾',
    );
    expect(computeRewardImpact(mkPactChoice('pact_ember_frenzy'), gateSnap).text).toContain(
      '免前段减伤灼烧DoT',
    );
  });
});
