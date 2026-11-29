import { describe, expect, it } from 'vitest';
import { RunelineSim, TICK_RATE, type RewardChoice } from '../../src/sim';
import {
  computeRewardDeltaChips,
  computeRewardImpact,
  formatRewardContextStrip,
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
});
