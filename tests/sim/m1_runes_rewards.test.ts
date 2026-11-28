import { describe, expect, it } from 'vitest';
import {
  ALL_RUNE_IDS,
  HERO_DEFS,
  RUNE_DEFS,
  RunelineSim,
  TICK_RATE,
  type HeroId,
} from '../../src/sim';

describe('M1-3: 12 mutually-combining core runes, 5-choose-3 draft, and 2s-readable 3-choose-1 rewards', () => {
  it('defines 12 original combo runes across 3 rarities with concise 2-second readable effects', () => {
    expect(ALL_RUNE_IDS).toHaveLength(12);
    const names = new Set(ALL_RUNE_IDS.map((id) => RUNE_DEFS[id].name));
    expect(names.size).toBe(12);
    const rarities = new Set(ALL_RUNE_IDS.map((id) => RUNE_DEFS[id].rarity));
    expect(rarities).toEqual(new Set(['common', 'rare', 'epic']));
    for (const id of ALL_RUNE_IDS) {
      expect(RUNE_DEFS[id].shortEffect.length).toBeGreaterThan(4);
      expect(RUNE_DEFS[id].shortEffect.length).toBeLessThanOrEqual(26);
    }
  });

  it('combos 三曜回潮符 (50% refund on >=3 hits) + 绝机回响符 (+30% perfect dmg) + 连环阵印符 while preserving 0-tick anti-loop', () => {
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

        expect(pCombo.damageMult).toBeCloseTo(1.8, 4); // 1.5 + 0.30 from 绝机回响符
        expect(pBase.damageMult).toBeCloseTo(1.5, 4);
        const expectedRefund = pCombo.refundEnergy;
        expect(expectedRefund).toBeGreaterThanOrEqual(25);
        expect(expectedRefund).toBeLessThanOrEqual(50);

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
        ).toBeCloseTo(1.8 / 1.5, 2);
        expect(comboImp?.type === 'ult_impact' ? comboImp.energyRefund : -1).toBeCloseTo(
          expectedRefund,
          4,
        );
        // Post-cast energy is strictly capped <= 65 so 0-tick loop remains mathematically impossible!
        expect(comboSim.getSnapshot().slots[2]!.energy).toBeLessThanOrEqual(65.01);
        expect(comboSim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(false);

        // 连环阵印符 unconditionally granted ally (linyan) +10 energy
        const allyComboAfter = comboSim.getSnapshot().slots[1]!.energy;
        expect(allyComboAfter - allyComboBefore).toBeCloseTo(10, 2);
        expect(baseSim.getSnapshot().slots[1]!.energy).toBeCloseTo(allyBaseBefore, 4);
        castDone = true;
      }
    }
    expect(castDone).toBe(true);
  });

  it('combos 泉眼涌流符 (+25% spring energy & +15 overcharge cap) with 蓄势待发符 (+10% ult dmg per 10 overcharge)', () => {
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
      if (j.energy >= 150) {
        expect(j.maxOvercharge).toBe(155); // 100 + 40 + 15
        const preview = sim.previewUlt(5)!;
        const baseGradeMult =
          preview.grade === 'perfect' ? 1.5 : preview.grade === 'early' ? 0.45 : 1.0;
        expect(preview.damageMult / baseGradeMult).toBeGreaterThanOrEqual(1.5);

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

    // 2) 隘口焚炉符 (+25% choke AoE) + 墨澜余波符 (secondary splash 60% -> 85%) + 燎原纸符 (burn death explode without 焰4)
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
    // Primary on choke with 隘口焚炉符 = 22 * (1.25 + 0.25) = 33; secondary = 33 * 0.85 = 28.05
    expect(chokePrimary).toBeCloseTo(HERO_DEFS.chizhu.damage * 1.5, 4);
    expect(chokeSecondary).toBeCloseTo(HERO_DEFS.chizhu.damage * 1.5 * 0.85, 4);
    expect(sawBurnExplode).toBe(true);

    // 3) 镇岳血誓符 grants +2 wave shield & +2 rerolls, and 破锋锐符 + 寒脆裂甲符 boost DPS & pen cleanly
    const bastionSim = new RunelineSim(7105, {
      starterHeroes: ['linyan'],
      starterRunes: ['rune_gate_bastion', 'rune_keen_blade', 'rune_shatter_chill'],
    });
    expect(bastionSim.getSnapshot().rerolls).toBe(4); // 2 initial + 2 from rune_gate_bastion
    bastionSim.issueCommand({ type: 'start_wave' });
    expect(bastionSim.getSnapshot().gateShield).toBe(2);
    expect(bastionSim.getSnapshot().runeBonuses.attackSpeedMult).toBeCloseTo(1.14, 5);
    expect(bastionSim.getSnapshot().runeBonuses.vsControlledArmorPen).toBeCloseTo(0.2, 5);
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
});
