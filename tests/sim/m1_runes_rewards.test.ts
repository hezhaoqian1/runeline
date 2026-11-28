import { describe, expect, it } from 'vitest';
import {
  ALL_RUNE_IDS,
  HERO_DEFS,
  RUNE_DEFS,
  RunelineSim,
  TICK_RATE,
  type HeroId,
} from '../../src/sim';

describe('M1-3 & M1-6a: 40 original combo runes, 5-choose-3 draft, and 2s-readable 3-choose-1 rewards', () => {
  it('defines 40 original combo runes across 4 categories and 3 rarities with concise 2-second readable effects', () => {
    expect(ALL_RUNE_IDS).toHaveLength(40);
    const names = new Set(ALL_RUNE_IDS.map((id) => RUNE_DEFS[id].name));
    expect(names.size).toBe(40);
    const rarities = new Set(ALL_RUNE_IDS.map((id) => RUNE_DEFS[id].rarity));
    expect(rarities).toEqual(new Set(['common', 'rare', 'epic']));
    const categories = new Set(ALL_RUNE_IDS.map((id) => RUNE_DEFS[id].category));
    expect(categories).toEqual(new Set(['stat', 'mechanic', 'economy', 'synergy']));
    const emblems = ALL_RUNE_IDS.filter((id) => RUNE_DEFS[id].category === 'synergy');
    expect(emblems).toHaveLength(6);
    for (const id of ALL_RUNE_IDS) {
      expect(RUNE_DEFS[id].shortEffect.length).toBeGreaterThan(4);
      expect(RUNE_DEFS[id].shortEffect.length).toBeLessThanOrEqual(26);
    }
  });

  it('combos 三曜回潮符 (28% refund on >=3 hits) + 绝机回响符 (+18% perfect dmg) + 连环阵印符 (+3 ally energy) while preserving 0-tick anti-loop', () => {
    const baseSim = new RunelineSim(7101, { starterHeroes: ['jinge', 'linyan'] });
    const comboSim = new RunelineSim(7101, {
      starterHeroes: ['jinge', 'linyan'],
      starterRunes: ['rune_ult_tri_refund', 'rune_perfect_echo', 'rune_combo_chain'],
    });

    // Clear Wave 1 so jinge starts Wave 2 at 55 carryover energy on bottom spring (slot 5)
    for (const sim of [baseSim, comboSim]) {
      sim.issueCommand({ type: 'start_wave' });
    }
    while (baseSim.getSnapshot().phase === 'wave' || comboSim.getSnapshot().phase === 'wave') {
      if (baseSim.getSnapshot().phase === 'wave') {
        baseSim.step(1);
        baseSim.drainEvents();
      }
      if (comboSim.getSnapshot().phase === 'wave') {
        comboSim.step(1);
        comboSim.drainEvents();
      }
    }
    expect(baseSim.getSnapshot().wave).toBe(2);
    expect(comboSim.getSnapshot().wave).toBe(2);
    // Put linyan on slot 1 (choke) and jinge on slot 2 (spring) for Wave 2 freeze -> perfect ult combo
    for (const sim of [baseSim, comboSim]) {
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 });
      sim.issueCommand({ type: 'start_wave' });
    }

    // Step until both heroes are >=100 energy and linyan can freeze a >=3 cluster (non-perfect so both sims deal identical freeze damage),
    // dropping linyan below 90 energy and immediately setting up jinge's >=3-hit 破阵绝机 combo!
    let castDone = false;
    for (let i = 0; i < TICK_RATE * 60 && !castDone; i++) {
      baseSim.step(1);
      comboSim.step(1);
      baseSim.drainEvents();
      comboSim.drainEvents();
      const sBase = baseSim.getSnapshot();
      const lBase = sBase.slots[1]!;
      const jBase = sBase.slots[2]!;
      const pLin = baseSim.previewUlt(1);
      const pJinPre = baseSim.previewUlt(2);
      if (
        lBase.energy >= 100 &&
        jBase.energy >= 100 &&
        pLin &&
        pJinPre &&
        pLin.grade !== 'perfect' &&
        pLin.hitCount >= 3 &&
        pJinPre.hitCount >= 3
      ) {
        // 1) Cast linyan freeze setup identically in both sims (non-perfect -> identical damage & freeze, drops linyan <= 65 energy)
        expect(baseSim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
        expect(comboSim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
        baseSim.drainEvents();
        comboSim.drainEvents();

        const pBase = baseSim.previewUlt(2);
        const pCombo = comboSim.previewUlt(2);
        if (!pBase || !pCombo || pBase.grade !== 'perfect' || pCombo.grade !== 'perfect' || pCombo.hitCount < 3) {
          continue;
        }

        const allyBaseBefore = baseSim.getSnapshot().slots[1]!.energy;
        const allyComboBefore = comboSim.getSnapshot().slots[1]!.energy;
        expect(allyComboBefore).toBeLessThan(90);

        expect(pCombo.damageMult).toBeCloseTo(1.68, 4); // 1.5 + 0.18 from 绝机回响符
        expect(pBase.damageMult).toBeCloseTo(1.5, 4);
        const expectedRefund = pCombo.refundEnergy;
        expect(expectedRefund).toBeGreaterThanOrEqual(22);
        expect(expectedRefund).toBeLessThanOrEqual(28.01);

        // 2) Cast jinge's 破阵绝机 into the frozen pack
        expect(baseSim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
        expect(comboSim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);

        const baseDmg = baseSim
          .drainEvents()
          .find((e) => e.type === 'damage' && e.heroId === 'jinge' && e.source === 'ult');
        const comboEvs = comboSim.drainEvents();
        const comboDmg = comboEvs.find(
          (e) => e.type === 'damage' && e.heroId === 'jinge' && e.source === 'ult',
        );
        const comboImp = comboEvs.find((e) => e.type === 'ult_impact' && e.heroId === 'jinge');

        expect(
          (comboDmg?.type === 'damage' ? comboDmg.amount : 0) /
            (baseDmg?.type === 'damage' ? baseDmg.amount : 1),
        ).toBeCloseTo(1.68 / 1.5, 2);
        expect(comboImp?.type === 'ult_impact' ? comboImp.energyRefund : -1).toBeCloseTo(
          expectedRefund,
          4,
        );
        // Post-cast energy is strictly capped <= 65 so 0-tick loop remains mathematically impossible!
        expect(comboSim.getSnapshot().slots[2]!.energy).toBeLessThanOrEqual(65.01);
        expect(comboSim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(false);

        // 连环阵印符 unconditionally granted ally (linyan) +3 energy
        const allyComboAfter = comboSim.getSnapshot().slots[1]!.energy;
        expect(allyComboAfter - allyComboBefore).toBeCloseTo(3, 2);
        expect(baseSim.getSnapshot().slots[1]!.energy).toBeCloseTo(allyBaseBefore, 4);
        castDone = true;
      }
    }
    expect(castDone).toBe(true);
  });

  it('combos 泉眼涌流符 (+15% spring energy & +10 overcharge cap) with 蓄势待发符 (+4% ult dmg per 10 overcharge)', () => {
    const sim = new RunelineSim(7102, {
      starterHeroes: ['jinge'],
      starterRunes: ['rune_spring_surge', 'rune_overcharge_amp'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 }); // jinge on spring
    sim.issueCommand({ type: 'start_wave' });

    let verifiedOverchargeCast = false;
    for (let i = 0; i < TICK_RATE * 90; i++) {
      sim.step(1);
      const j = sim.getSnapshot().slots[5]!;
      if (j.energy >= 148) {
        expect(j.maxOvercharge).toBe(150); // 100 + 40 + 10
        const preview = sim.previewUlt(5)!;
        const baseGradeMult =
          preview.grade === 'perfect' ? 1.5 : preview.grade === 'early' ? 0.45 : 1.0;
        expect(preview.damageMult / baseGradeMult).toBeGreaterThanOrEqual(1.19);

        sim.drainEvents();
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
        const ultDmg = sim
          .drainEvents()
          .find((e) => e.type === 'damage' && e.heroId === 'jinge' && e.source === 'ult');
        // Actual ult damage must match preview.damageMult * 170 exactly!
        expect(ultDmg?.type === 'damage' ? ultDmg.amount : 0).toBeCloseTo(
          170 * preview.damageMult,
          2,
        );
        verifiedOverchargeCast = true;
        break;
      }
    }
    expect(verifiedOverchargeCast).toBe(true);
  });

  it('combos 高台瞰岳符, 隘口焚炉符, 墨澜余波符, 燎原纸符, 寒脆裂甲符, 破锋锐符, and 镇岳血誓符 cleanly', () => {
    // 1) 高台瞰岳符: +12% range & +20% basic dmg on highland
    const highBase = new RunelineSim(7103, { starterHeroes: ['jinge'] });
    const highRune = new RunelineSim(7103, {
      starterHeroes: ['jinge'],
      starterRunes: ['rune_highland_crown'],
    });
    expect(highRune.getSnapshot().slots[0]!.effectiveRange).toBeCloseTo(
      HERO_DEFS.jinge.range * (1.25 + 0.12),
      4,
    );
    highBase.issueCommand({ type: 'start_wave' });
    highRune.issueCommand({ type: 'start_wave' });
    let baseHit = 0;
    let runeHit = 0;
    for (let i = 0; i < TICK_RATE * 10 && (!baseHit || !runeHit); i++) {
      highBase.step(1);
      highRune.step(1);
      if (!baseHit) {
        const ev = highBase.drainEvents().find((e) => e.type === 'damage' && e.source === 'basic');
        if (ev?.type === 'damage') baseHit = ev.amount;
      }
      if (!runeHit) {
        const ev = highRune.drainEvents().find((e) => e.type === 'damage' && e.source === 'basic');
        if (ev?.type === 'damage') runeHit = ev.amount;
      }
    }
    expect(runeHit / baseHit).toBeCloseTo(1.2, 3);

    // 2) 隘口焚炉符 (+16% choke AoE) + 墨澜余波符 (secondary splash 60% -> 85%) + 燎原纸符 (burn death explode without 焰4)
    const fireCombo = new RunelineSim(7104, {
      starterHeroes: ['chizhu'],
      starterRunes: ['rune_choke_furnace', 'rune_splash_edge', 'rune_burn_spread'],
    });
    fireCombo.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 }); // chizhu -> choke
    fireCombo.issueCommand({ type: 'start_wave' });
    let chokePrimary = 0;
    let chokeSecondary = 0;
    let sawBurnExplode = false;
    for (let i = 0; i < TICK_RATE * 30; i++) {
      const armorMap = new Map(fireCombo.getSnapshot().enemies.map((e) => [e.id, e.effectiveArmor]));
      fireCombo.step(1);
      for (const ev of fireCombo.drainEvents()) {
        if (ev.type === 'damage' && ev.heroId === 'chizhu') {
          const armor = armorMap.get(ev.enemyId) ?? 0;
          if (!chokePrimary && ev.source === 'basic' && armor === 0) chokePrimary = ev.amount;
          if (!chokeSecondary && ev.source === 'splash' && armor === 0) chokeSecondary = ev.amount;
          if (ev.source === 'synergy') sawBurnExplode = true;
        }
      }
    }
    // Primary on choke with 隘口焚炉符 = 22 * (1.25 + 0.16) = 31.02; secondary = 31.02 * 0.85
    expect(chokePrimary).toBeCloseTo(HERO_DEFS.chizhu.damage * 1.41, 4);
    expect(chokeSecondary).toBeCloseTo(HERO_DEFS.chizhu.damage * 1.41 * 0.85, 4);
    expect(sawBurnExplode).toBe(true);

    // 3) 镇岳血誓符 grants +2 wave shield & +2 rerolls, and 破锋锐符 + 寒脆裂甲符 boost DPS & pen cleanly
    const bastionSim = new RunelineSim(7105, {
      starterHeroes: ['linyan'],
      starterRunes: ['rune_gate_bastion', 'rune_keen_blade', 'rune_shatter_chill'],
    });
    expect(bastionSim.getSnapshot().rerolls).toBe(4); // 2 initial + 2 from rune_gate_bastion
    bastionSim.issueCommand({ type: 'start_wave' });
    expect(bastionSim.getSnapshot().gateShield).toBe(2);
    expect(bastionSim.getSnapshot().runeBonuses.attackSpeedMult).toBeCloseTo(1.08, 5);
    expect(bastionSim.getSnapshot().runeBonuses.vsControlledArmorPen).toBeCloseTo(0.1, 5);
  });

  it('runs deterministic 5-choose-3 opening draft, post-wave 3-choose-1 rewards with reroll, and replays bit-exactly', () => {
    const sim = new RunelineSim(7106, { enableDraft: true, enableRewards: true });
    const draftSnap = sim.getSnapshot();
    expect(draftSnap.phase).toBe('draft');
    expect(draftSnap.draft?.candidates).toHaveLength(5);
    expect(draftSnap.draft?.picksNeeded).toBe(3);

    // Invalid start_wave during draft must be rejected
    expect(sim.issueCommand({ type: 'start_wave' })).toBe(false);

    // Pick 3 unique heroes from the 5 candidates -> transitions to prep
    const picks: HeroId[] = draftSnap.draft!.candidates.slice(0, 3);
    expect(sim.issueCommand({ type: 'pick_draft_hero', heroId: picks[0]! })).toBe(true);
    expect(sim.issueCommand({ type: 'pick_draft_hero', heroId: picks[0]! })).toBe(false); // duplicate rejected
    expect(sim.issueCommand({ type: 'pick_draft_hero', heroId: picks[1]! })).toBe(true);
    expect(sim.issueCommand({ type: 'pick_draft_hero', heroId: picks[2]! })).toBe(true);

    const prepSnap = sim.getSnapshot();
    expect(prepSnap.phase).toBe('prep');
    expect(prepSnap.heroes).toHaveLength(3);
    expect(prepSnap.draft).toBeNull();

    // Clear Wave 1 -> transitions to 'reward' with 3 distinct 2-second readable choices
    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
    for (let i = 0; i < TICK_RATE * 120; i++) {
      sim.step(1);
      const s = sim.getSnapshot();
      if (s.phase !== 'wave') break;
      for (const h of s.heroes) {
        if (h.energy >= h.maxEnergy && s.enemies.length > 0) {
          const p = sim.previewUlt(h.slotIndex);
          if (p && p.grade !== 'early') {
            sim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex });
            break;
          }
        }
      }
    }

    const rewardSnap = sim.getSnapshot();
    expect(rewardSnap.phase).toBe('reward');
    expect(rewardSnap.wave).toBe(2);
    expect(rewardSnap.rewardChoices).toHaveLength(3);
    for (const c of rewardSnap.rewardChoices) {
      expect(c.headline.length).toBeGreaterThan(2);
      expect(c.badge.length).toBeGreaterThan(1);
    }

    // Reroll decreases rerolls by 1 and produces a fresh 3-choice offer
    const rerollsBefore = rewardSnap.rerolls;
    expect(sim.issueCommand({ type: 'reroll_reward' })).toBe(true);
    const afterReroll = sim.getSnapshot();
    expect(afterReroll.rerolls).toBe(rerollsBefore - 1);
    expect(afterReroll.rewardChoices).toHaveLength(3);

    // Pick choice 0 -> transitions cleanly to prep for Wave 2
    const chosen = afterReroll.rewardChoices[0]!;
    expect(sim.issueCommand({ type: 'pick_reward', choiceIndex: 0 })).toBe(true);
    const afterPick = sim.getSnapshot();
    expect(afterPick.phase).toBe('prep');
    expect(afterPick.rewardChoices).toHaveLength(0);
    if (chosen.kind === 'rune' && chosen.runeId) {
      expect(afterPick.runes).toContain(chosen.runeId);
    } else if (chosen.kind === 'hero') {
      expect(afterPick.heroes.length).toBe(4);
    }

    // Start Wave 2, clear it, test skip_reward, and verify 100% bit-exact replay across draft + wave + reroll + pick + skip!
    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);
    for (let i = 0; i < TICK_RATE * 140; i++) {
      sim.step(1);
      const s = sim.getSnapshot();
      if (s.phase !== 'wave') break;
      for (const h of s.heroes) {
        if (h.energy >= h.maxEnergy && s.enemies.length > 0) {
          const p = sim.previewUlt(h.slotIndex);
          if (p && p.grade !== 'early') {
            sim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex });
            break;
          }
        }
      }
    }
    expect(sim.getSnapshot().phase).toBe('reward');
    expect(sim.issueCommand({ type: 'skip_reward' })).toBe(true);
    expect(sim.getSnapshot().phase).toBe('prep');

    const replayed = RunelineSim.replay(sim.exportReplay());
    expect(replayed.getStateHash()).toBe(sim.getStateHash());
    expect(replayed.getSnapshot()).toEqual(sim.getSnapshot());
  });

  it('wires 6 synergy emblems (reaching 6-tier naturally with 5 heroes) and new combat/economy runes accurately', () => {
    // 1) 5 霜 heroes + 玄霜纹章符 naturally unlocks 霜(6) without bonusTagCounts!
    const frostSim = new RunelineSim(7201, {
      starterHeroes: ['linyan', 'hanfeng', 'bingzhang', 'shuangxing', 'shuangzhu'],
      starterRunes: ['rune_emblem_frost'],
    });
    const frostSyn = frostSim.getSnapshot().synergies.find((s) => s.tag === '霜')!;
    expect(frostSyn.count).toBe(6);
    expect(frostSyn.activeTier).toBe(6);
    expect(frostSim.getSnapshot().synergyBonuses.frostUltRadiusMult).toBeCloseTo(1.18, 5);

    // 2) 蓄锋迎敌符 (+18 wave start energy capped < 100), 望山远眸符 (+14% global range),
    //    重墨凝锋符 (+14% dmg), 聚星升华符 (+22% on 2★), 灵签改命符 (+4 rerolls)
    const baseHeroSim = new RunelineSim(7202, { starterHeroes: ['jinge', 'jinge', 'jinge'] }); // auto-merges to 2★ jinge
    const buffHeroSim = new RunelineSim(7202, {
      starterHeroes: ['jinge', 'jinge', 'jinge'],
      starterRunes: [
        'rune_wave_charge',
        'rune_long_sight',
        'rune_ink_weight',
        'rune_star_resonance',
        'rune_scroll_reroll',
      ],
    });
    expect(buffHeroSim.getSnapshot().rerolls).toBe(6); // 2 + 4
    expect(buffHeroSim.getSnapshot().slots[0]!.effectiveRange).toBeCloseTo(
      baseHeroSim.getSnapshot().slots[0]!.effectiveRange * 1.14,
      4,
    );

    baseHeroSim.issueCommand({ type: 'start_wave' });
    buffHeroSim.issueCommand({ type: 'start_wave' });
    // 蓄锋迎敌符 boosted start energy by +18 (28 -> 46, strictly < 100)
    expect(buffHeroSim.getSnapshot().slots[0]!.energy).toBeCloseTo(
      baseHeroSim.getSnapshot().slots[0]!.energy + 18,
      4,
    );
    expect(buffHeroSim.getSnapshot().slots[0]!.energy).toBeLessThan(100);

    let baseDmg = 0;
    let buffDmg = 0;
    for (let i = 0; i < TICK_RATE * 10 && (!baseDmg || !buffDmg); i++) {
      baseHeroSim.step(1);
      buffHeroSim.step(1);
      if (!baseDmg) {
        const ev = baseHeroSim.drainEvents().find((e) => e.type === 'damage' && e.source === 'basic');
        if (ev?.type === 'damage') baseDmg = ev.amount;
      }
      if (!buffDmg) {
        const ev = buffHeroSim.drainEvents().find((e) => e.type === 'damage' && e.source === 'basic');
        if (ev?.type === 'damage') buffDmg = ev.amount;
      }
    }
    // 2★ jinge gains both 重墨凝锋符 (1.14) and 聚星升华符 (1.22) -> 1.14 * 1.22 = 1.3908x
    expect(buffDmg / baseDmg).toBeCloseTo(1.14 * 1.22, 2);

    // 3) 化劲筑垣符 grants +1 gate shield on 破阵绝机 ult; 绝命断煞符 sets 7% execute; 汲墨蓄灵符 stays capped
    const shieldSim = new RunelineSim(7203, {
      starterHeroes: ['jinge'],
      starterRunes: ['rune_ult_shield', 'rune_execute_seal', 'rune_kill_siphon'],
    });
    shieldSim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 5 });
    shieldSim.issueCommand({ type: 'start_wave' });
    expect(shieldSim.getSnapshot().gateShield).toBe(0);

    let gotPerfectShield = false;
    for (let i = 0; i < TICK_RATE * 90 && !gotPerfectShield; i++) {
      shieldSim.step(1);
      shieldSim.drainEvents();
      const j = shieldSim.getSnapshot().slots[5]!;
      const p = shieldSim.previewUlt(5);
      if (j.energy >= 100 && p && p.grade === 'perfect') {
        expect(shieldSim.issueCommand({ type: 'cast_ult', slotIndex: 5 })).toBe(true);
        expect(shieldSim.getSnapshot().gateShield).toBe(1);
        gotPerfectShield = true;
      }
    }
    expect(gotPerfectShield).toBe(true);
    expect(shieldSim.getSnapshot().runeBonuses.executeThreshold).toBeCloseTo(0.07, 5);

    // 4) Verify emblem reward card computes exact synergyDeltas & activatesTier preview in 3-choose-1 rewards
    const emblemRewardSim = new RunelineSim(7204, {
      starterHeroes: ['linyan', 'hanfeng', 'bingzhang', 'shuangxing', 'shuangzhu'],
      starterRunes: ALL_RUNE_IDS.filter((id) => id !== 'rune_emblem_frost'),
      enableRewards: true,
    });
    emblemRewardSim.issueCommand({ type: 'start_wave' });
    for (let i = 0; i < TICK_RATE * 120; i++) {
      emblemRewardSim.step(1);
      emblemRewardSim.drainEvents();
      if (emblemRewardSim.getSnapshot().phase !== 'wave') break;
    }
    const rewardSnap = emblemRewardSim.getSnapshot();
    expect(rewardSnap.phase).toBe('reward');
    const emblemChoice = rewardSnap.rewardChoices.find((c) => c.runeId === 'rune_emblem_frost');
    expect(emblemChoice).toBeDefined();
    expect(emblemChoice!.badge).toBe('激活 霜(6)');
    expect(emblemChoice!.synergyDeltas).toHaveLength(1);
    expect(emblemChoice!.synergyDeltas[0]!.fromCount).toBe(5);
    expect(emblemChoice!.synergyDeltas[0]!.toCount).toBe(6);
    expect(emblemChoice!.synergyDeltas[0]!.activatesTier).toBe(6);
  });
});
