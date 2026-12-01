import { describe, expect, it } from 'vitest';
import {
  HERO_DEFS,
  RunelineSim,
  TICK_RATE,
  computeProjectedHeroRange,
  getTerrainBonus,
} from '../../src/sim';

describe('Round-5 four-dimension quality audit regressions (sim & weekly rules)', () => {
  it('P0-1: mut_glass_cannon mid-game bosses (W15) do not trigger W30 seal-breaker shield shatter', () => {
    const sim = new RunelineSim(42, {
      waveSet: 'm1_full',
      startWave: 15,
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['chizhu', 'linyan', 'luodun', 'bingzhang'],
      starterRunes: ['rune_gate_bastion', 'rune_ult_shield'],
      bonusTagCounts: { 盾: 6 },
      weeklyMutators: ['mut_glass_cannon'],
    });
    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);

    // Clear trash mobs while letting the W15 boss walk to the gate with active gateShield >= 2
    let bossLeak: { damage: number; remainingShield: number; shieldBefore: number } | null = null;
    for (let t = 0; t < TICK_RATE * 120; t++) {
      const beforeSnap = sim.getSnapshot();
      const boss = beforeSnap.enemies.find((e) => e.type === 'boss_w15_frostgale');
      // Cast clutch shield ult once boss enters leak-danger zone (>=0.78 -> perfect ult) to ensure shield >= 2
      if (boss && boss.dangerRatio >= 0.8 && beforeSnap.gateShield < 2) {
        const shielder = beforeSnap.heroes.find(
          (h) => (h.id === 'luodun' || h.id === 'bingzhang') && h.energy >= h.maxEnergy,
        );
        if (shielder) sim.issueCommand({ type: 'cast_ult', slotIndex: shielder.slotIndex });
      }
      const shieldBefore = sim.getSnapshot().gateShield;
      sim.step(1);
      const evs = sim.drainEvents();
      for (const ev of evs) {
        if (ev.type === 'enemy_leaked' && ev.enemyType === 'boss_w15_frostgale') {
          bossLeak = { damage: ev.damage, remainingShield: ev.remainingShield, shieldBefore };
        }
      }
      if (bossLeak || sim.getSnapshot().phase !== 'wave') break;
    }

    expect(bossLeak).not.toBeNull();
    expect(bossLeak!.shieldBefore).toBeGreaterThanOrEqual(1);
    // Mid-game W15 boss has leakDamage=10 (< difficultyDef.baseHp=20), so gateShield MUST absorb up to 3 damage
    // instead of being shattered for 0 absorption!
    const expectedAbsorb = Math.min(3, bossLeak!.shieldBefore);
    expect(bossLeak!.damage).toBe(10 - expectedAbsorb);
    expect(bossLeak!.remainingShield).toBe(bossLeak!.shieldBefore - expectedAbsorb);
  });

  it('P0-2: mut_overclock_boss interrupt refund respects hard cap (<100), blocks same-tick double ult, and reports energyRefund', () => {
    const sim = new RunelineSim(99060, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['jinge', 'linyan', 'bingzhang'],
      starterRunes: ['rune_spring_surge'],
      weeklyMutators: ['mut_overclock_boss'],
    });
    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);

    let checked = false;
    for (let t = 0; t < TICK_RATE * 40; t++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      const boss = snap.enemies.find((e) => e.isBoss);
      const bing = snap.heroes.find((h) => h.id === 'bingzhang');
      if (boss && boss.bossTelegraphTimer > 0 && bing && bing.energy >= 145) {
        const preview = sim.previewUlt(bing.slotIndex);
        expect(preview).not.toBeNull();
        expect(preview!.willInterruptBoss).toBe(true);

        const beforeOvercharge = bing.energy - bing.maxEnergy;
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: bing.slotIndex })).toBe(true);
        const evs = sim.drainEvents();
        const afterBing = sim.getSnapshot().slots[bing.slotIndex]!;
        const impact = evs.find((e) => e.type === 'ult_impact' && e.heroId === 'bingzhang');

        // Must never hit 100 energy in a single cast or allow an instant same-tick second ult
        expect(afterBing.energy).toBeLessThanOrEqual(75);
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: bing.slotIndex })).toBe(false);
        expect(impact && impact.type === 'ult_impact' ? impact.energyRefund : 0).toBeGreaterThan(0);
        if (impact && impact.type === 'ult_impact') {
          expect(impact.energyRefund).toBeCloseTo(afterBing.energy - beforeOvercharge, 1);
          expect(preview!.refundEnergy).toBeCloseTo(impact.energyRefund, 1);
        }
        checked = true;
        break;
      }
    }
    expect(checked).toBe(true);
  });

  it('P2-3: mut_rich_reroll grants the Wave 30 (+1 per 5 waves) reroll upon entering endless mode', () => {
    const sim = new RunelineSim(777, {
      waveSet: 'm1_full',
      startWave: 30,
      enableDraft: false,
      enableRewards: true,
      starterHeroes: ['chizhu', 'jinge', 'linyan', 'bingzhang', 'xuanpan', 'xingren', 'chiwei', 'hanfeng'],
      starterRunes: [
        'rune_ult_power',
        'rune_perfect_echo',
        'rune_ult_tri_refund',
        'rune_combo_chain',
        'rune_shatter_chill',
        'rune_pierce_stone',
        'rune_crit_edge',
        'rune_execute_seal',
        'rune_star_resonance',
        'rune_burn_spread',
        'rune_choke_furnace',
        'rune_spring_surge',
      ],
      bonusTagCounts: { 焰: 6, 霜: 6, 锋: 6, 星: 6, 影: 6, 盾: 6 },
      weeklyMutators: ['mut_rich_reroll', 'mut_glass_cannon'],
    });
    // Upgrade core carries to 3★ in prep so W30 clears cleanly and deterministically
    for (const id of ['chizhu', 'jinge', 'linyan', 'xingren', 'chiwei'] as const) {
      for (let k = 0; k < 8; k++) sim.recruitHero(id);
    }
    const beforeRerolls = sim.getSnapshot().rerolls;
    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);

    for (let t = 0; t < TICK_RATE * 120 && sim.getSnapshot().phase === 'wave'; t += 6) {
      sim.step(6);
      sim.drainEvents();
      const s = sim.getSnapshot();
      for (const h of s.heroes) {
        if (h.energy >= h.maxEnergy) {
          sim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex });
        }
      }
    }
    expect(sim.getSnapshot().phase).toBe('victory');
    expect(sim.issueCommand({ type: 'enter_endless' })).toBe(true);
    expect(sim.getSnapshot().wave).toBe(31);
    expect(sim.getSnapshot().rerolls).toBe(beforeRerolls + 1);
  });

  it('P1-2 & P1-6 (sim snapshot): exposes combat stats on benched heroes and activeBoss on SimSnapshot', () => {
    const sim = new RunelineSim(1234, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['jinge', 'linyan', 'chizhu', 'bingzhang'],
    });
    expect(sim.getSnapshot().activeBoss).toBeNull();
    expect(sim.issueCommand({ type: 'start_wave' })).toBe(true);

    let sawActiveBoss = false;
    for (let t = 0; t < TICK_RATE * 120 && sim.getSnapshot().phase === 'wave'; t += 6) {
      sim.step(6);
      sim.drainEvents();
      const s = sim.getSnapshot();
      if (s.activeBoss && s.activeBoss.isBoss) sawActiveBoss = true;
      for (const h of s.heroes) {
        if (h.energy >= h.maxEnergy) {
          sim.issueCommand({ type: 'cast_ult', slotIndex: h.slotIndex });
        }
      }
    }
    expect(sawActiveBoss).toBe(true);
    expect(sim.getSnapshot().phase).toBe('prep');

    const jingeBefore = sim.getSnapshot().slots[0]!;
    expect(jingeBefore.totalDamage).toBeGreaterThan(0);
    expect(sim.issueCommand({ type: 'move_to_bench', slotIndex: 0 })).toBe(true);
    const benched = sim.getSnapshot().bench.find((b) => b.id === 'jinge');
    expect(benched).toBeDefined();
    expect(benched!.totalDamage).toBeCloseTo(jingeBefore.totalDamage, 3);
    expect(benched!.kills).toBe(jingeBefore.kills);
    expect(benched!.ultCasts).toBe(jingeBefore.ultCasts);
  });

  it('P2-1: computeProjectedHeroRange accounts for mut_choke_mastery doubled highland range', () => {
    const sim = new RunelineSim(99030, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_choke_mastery'],
    });
    const snap = sim.getSnapshot();
    const heroOnHighland = snap.slots[0]!;
    const projected = computeProjectedHeroRange(
      heroOnHighland.id,
      'highland',
      snap.runeBonuses,
      snap.weeklyMutators,
    );
    expect(projected).toBeCloseTo(heroOnHighland.effectiveRange, 2);
    expect(projected).toBeCloseTo(HERO_DEFS.jinge.range * 1.5, 2);
    expect(getTerrainBonus('highland', ['mut_choke_mastery']).rangeMult).toBeCloseTo(1.5, 4);
  });

  it('P1-4: mut_glass_cannon halves gateShield cap and tones damage bonus; mut_rich_reroll caps heavy armor', () => {
    const baseGlass = new RunelineSim(99010, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge'],
      starterRunes: ['rune_gate_bastion'],
      bonusTagCounts: { 盾: 6 },
    });
    const modGlass = new RunelineSim(99010, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['jinge'],
      starterRunes: ['rune_gate_bastion'],
      bonusTagCounts: { 盾: 6 },
      weeklyMutators: ['mut_glass_cannon'],
    });
    baseGlass.issueCommand({ type: 'start_wave' });
    modGlass.issueCommand({ type: 'start_wave' });
    expect(modGlass.getSnapshot().gateShield).toBeLessThanOrEqual(
      Math.floor(baseGlass.getSnapshot().gateShield / 2),
    );
    // Compare first direct hit damage against high-HP Wave 5 enemy to avoid overkill clamping
    let baseHit = 0;
    let modHit = 0;
    for (let t = 0; t < TICK_RATE * 10 && (baseHit === 0 || modHit === 0); t++) {
      if (baseHit === 0) {
        baseGlass.step(1);
        const ev = baseGlass.drainEvents().find((e) => e.type === 'damage');
        if (ev && ev.type === 'damage') baseHit = ev.amount;
      }
      if (modHit === 0) {
        modGlass.step(1);
        const ev = modGlass.drainEvents().find((e) => e.type === 'damage');
        if (ev && ev.type === 'damage') modHit = ev.amount;
      }
    }
    expect(baseHit).toBeGreaterThan(0);
    const dmgRatio = modHit / baseHit;
    expect(dmgRatio).toBeGreaterThan(1.16);
    expect(dmgRatio).toBeLessThan(1.24);

    // mut_rich_reroll caps W28 stone_brute (base armor 48) at 56 rather than 60
    const w28Reroll = new RunelineSim(202708, {
      waveSet: 'm1_full',
      startWave: 28,
      enableDraft: false,
      starterHeroes: ['jinge'],
      weeklyMutators: ['mut_rich_reroll'],
    });
    w28Reroll.issueCommand({ type: 'start_wave' });
    w28Reroll.step(TICK_RATE * 3);
    const brute = w28Reroll.getSnapshot().enemies.find((e) => e.type === 'stone_brute');
    expect(brute).toBeDefined();
    expect(brute!.armor).toBeLessThanOrEqual(56);
  });
});
