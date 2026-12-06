import { describe, expect, it } from 'vitest';
import {
  RUNE_DEFS,
  RunelineSim,
  type RewardChoice,
  type RuneId,
  type SimSnapshot,
} from '../../src/sim';
import { pickRecommendedReward } from '../../src/ui/rewardPreview';

describe('R10 Quality Audit Regressions (5 P1s + P2 parity)', () => {
  it('[R10 P1-1] Ascension energy saturation favors payoff runes (rare & common rune_vanguard_oath) over rune_echo_reservoir', () => {
    const sim = new RunelineSim(10001, {
      mapId: 'qingya_trail',
      difficulty: 'ink_tribulation',
      starterHeroes: ['chizhu', 'yexing', 'qingsuo', 'xingren'],
    });
    const base = sim.getSnapshot();
    const saturatedSnap: SimSnapshot = {
      ...base,
      synergies: base.synergies.map((s) =>
        s.tag === '星' ? { ...s, count: 4, activeTier: 4, nextTier: 6 } : s,
      ),
    };

    const makeRuneChoice = (index: number, runeId: RuneId): RewardChoice => {
      const def = RUNE_DEFS[runeId];
      return {
        index,
        kind: 'rune',
        runeId,
        title: def.name,
        badge: def.rarity,
        color: def.color,
        headline: def.desc,
        subline: def.desc,
        willStarUp: null,
        synergyDeltas: [],
      };
    };

    // Rare saturation payoff (rune_ult_power) MUST beat epic counted-energy rune_echo_reservoir
    const offer1: RewardChoice[] = [
      makeRuneChoice(0, 'rune_echo_reservoir'),
      makeRuneChoice(1, 'rune_ult_power'),
      makeRuneChoice(2, 'rune_spring_surge'),
    ];
    const rec1 = pickRecommendedReward(offer1, saturatedSnap);
    expect(rec1).not.toBeNull();
    expect(rec1!.index).toBe(1);
    expect(rec1!.reason).toBe('补单发伤');

    // Common saturation payoff (rune_vanguard_oath) MUST clear the recommendation threshold over saturated energy runes (including full HP & vs rune_echo_reservoir)
    const offer2: RewardChoice[] = [
      makeRuneChoice(0, 'rune_vanguard_oath'),
      makeRuneChoice(1, 'rune_spring_surge'),
      makeRuneChoice(2, 'rune_wave_charge'),
    ];
    const rec2 = pickRecommendedReward(offer2, saturatedSnap);
    expect(rec2).not.toBeNull();
    expect(rec2!.index).toBe(0);
    expect(rec2!.reason).toBe('补单发伤');

    const offer3: RewardChoice[] = [
      makeRuneChoice(0, 'rune_echo_reservoir'),
      makeRuneChoice(1, 'rune_vanguard_oath'),
      makeRuneChoice(2, 'rune_spring_surge'),
    ];
    const rec3 = pickRecommendedReward(offer3, saturatedSnap);
    expect(rec3).not.toBeNull();
    expect(rec3!.index).toBe(1);
    expect(rec3!.reason).toBe('补单发伤');

    // All-energy saturated offer must NOT falsely recommend rune_echo_reservoir as 玄品优选
    const offer4: RewardChoice[] = [
      makeRuneChoice(0, 'rune_echo_reservoir'),
      makeRuneChoice(1, 'rune_spring_surge'),
      makeRuneChoice(2, 'rune_wave_charge'),
    ];
    expect(pickRecommendedReward(offer4, saturatedSnap)).toBeNull();
  });
});
