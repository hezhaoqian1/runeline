import { describe, expect, it } from 'vitest';
import {
  ENDLESS_PACT_DEFS,
  HERO_DEFS,
  LEAK_DANGER_RATIO,
  RunelineSim,
  TICK_RATE,
  type SimEvent,
} from '../../src/sim';
import { computeEnemyRimBudget } from '../../src/render/combatFeel';
import { computeRewardImpact } from '../../src/ui/rewardPreview';

describe('Round-6 Strict 4-Axis Quality Audit (v12) Regression Suite', () => {
  it('[P0-1] yanzhui ult burn detonation does NOT quadratically double-dip evalRes.damageMult^2 on Ascension or inflate Dual Echo aftershock', () => {
    // On abyss_seal (perfect damageMult = 1.95x), chizhu perfect ult applies ultBurn with 1.95x already baked in.
    // When yanzhui detonates that burn with a perfect ult (1.95x) under mut_aftershock_pulse (0.30x):
    //   1) detonateBurn MUST NOT apply evalRes.damageMult a 2nd time (1.95^2 = 3.80x -> must be 1.95x total!).
    //   2) Dual Echo aftershock MUST echo only yanzhui's direct 125*ultScale hit (NOT detonateBurn!).
    const sim = new RunelineSim(9502, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['chizhu', 'yanzhui'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
      weeklyMutators: ['mut_aftershock_pulse', 'mut_turbo_energy'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 }); // chizhu on mid choke
    sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 3 }); // yanzhui on highland
    sim.issueCommand({ type: 'start_wave' });

    let chizhuBurned = false;
    let verified = false;
    for (let t = 0; t < TICK_RATE * 50 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      const boss = snap.activeBoss;
      const chizhu = snap.slots[6];
      const yanzhui = snap.slots[3];
      if (!chizhuBurned && boss && boss.dangerRatio >= 0.30 && chizhu && chizhu.energy >= chizhu.maxEnergy) {
        const cp = sim.previewUlt(6);
        if (
          cp &&
          cp.grade === 'perfect' &&
          !cp.ultConflict &&
          (boss.x - cp.x) * (boss.x - cp.x) + (boss.y - cp.y) * (boss.y - cp.y) <= cp.radius * cp.radius
        ) {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 6 })).toBe(true);
          sim.step(16); // let 0.25s chizhu telegraph detonate and apply 1.95x ultBurn (50.7 DPS)
          sim.drainEvents();
          chizhuBurned = true;
          continue;
        }
      }
      if (
        chizhuBurned &&
        boss &&
        boss.burnDps > 45 &&
        boss.burnTimer > 0.3 &&
        yanzhui &&
        yanzhui.energy >= yanzhui.maxEnergy
      ) {
        const yp = sim.previewUlt(3);
        if (
          !yp ||
          yp.grade !== 'perfect' ||
          yp.ultConflict ||
          (yp.effectiveHitCount ?? yp.hitCount) < 3 ||
          (boss.x - yp.x) * (boss.x - yp.x) + (boss.y - yp.y) * (boss.y - yp.y) > yp.radius * yp.radius
        ) {
          continue;
        }
        const bossBurnDpsBefore = boss.burnDps; // ALREADY includes chizhu's 1.95x timing scale (50.7 DPS)!
        expect(bossBurnDpsBefore).toBeCloseTo(26 * 1.95, 1);
        const bossBurnTimerBefore = boss.burnTimer;
        const bossArmor = boss.effectiveArmor;
        const burnMult = snap.synergyBonuses.burnDamageMult * snap.runeBonuses.burnDamageMult;

        sim.drainEvents();
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 3 })).toBe(true);
        const evs = sim.drainEvents();
        const bossUltDmgs = evs.filter(
          (ev): ev is Extract<SimEvent, { type: 'damage' }> =>
            ev.type === 'damage' && ev.heroId === 'yanzhui' && ev.source === 'ult' && ev.enemyId === boss.id,
        );
        const bossAftershock = evs.find(
          (ev): ev is Extract<SimEvent, { type: 'damage' }> =>
            ev.type === 'damage' && ev.heroId === 'yanzhui' && ev.source === 'synergy' && ev.enemyId === boss.id,
        );
        expect(bossUltDmgs.length).toBe(2);
        const directHitDmg = bossUltDmgs[0]!.amount;
        const detonateDmg = bossUltDmgs[1]!.amount;

        // Single timing scaling: bossBurnDpsBefore ALREADY has 1.95x, so multiplying again would be ~1.95x too high!
        const expectedSingleScaled =
          bossBurnDpsBefore * Math.min(bossBurnTimerBefore, 4.5) * 0.9 * burnMult * (100 / (100 + bossArmor));
        expect(detonateDmg).toBeCloseTo(expectedSingleScaled, 1);

        // Dual Echo aftershock MUST equal 0.30 * directHitDmg ONLY (not 0.30 * (directHitDmg + detonateDmg))
        expect(bossAftershock).toBeDefined();
        expect(bossAftershock!.amount).toBeCloseTo(directHitDmg * 0.3, 1);
        expect(RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash()).ok).toBe(true);
        verified = true;
        break;
      }
    }
    expect(verified).toBe(true);
  });

  it('[P1-2] 霜(4) (basicBrittleChance > 0) does NOT promote mid-flight-death splash shots from 60% to 100% raw damage', () => {
    const runMidFlightSplash = (withFrost4: boolean) => {
      // Fast snipers (yingfeng 680px/s, jinge 620px/s) kill leading ink_runners while slow splash hero (xuanpan 460px/s)
      // has a splash shot mid-flight on m1_full Wave 2, triggering fallback bystander selection!
      const sim = new RunelineSim(61202, {
        waveSet: 'm1_full',
        startWave: 2,
        enableDraft: false,
        starterHeroes: ['yingfeng', 'xuanpan', 'jinge'],
        bonusTagCounts: withFrost4 ? { 霜: 4 } : { 霜: 2 },
      });
      sim.issueCommand({ type: 'start_wave' });

      const xuanpanBasicHits: number[] = [];
      for (let t = 0; t < TICK_RATE * 20 && sim.getPhase() === 'wave'; t++) {
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'xuanpan' && ev.source === 'basic' && !ev.isCrit) {
            xuanpanBasicHits.push(ev.amount);
          }
        }
      }
      expect(RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash()).ok).toBe(true);
      return xuanpanBasicHits;
    };

    const hitsFrost2 = runMidFlightSplash(false);
    const hitsFrost4 = runMidFlightSplash(true);
    // Confirm a mid-flight-death fallback shot occurred under Frost(2) (60% secondary ~18.75 vs 100% primary ~31.25)
    const minFrost2 = Math.min(...hitsFrost2);
    const maxFrost2 = Math.max(...hitsFrost2);
    expect(minFrost2).toBeLessThan(maxFrost2 * 0.72);
    // Under Frost(4), fallback splash shots MUST still deal 60% secondary scaling (NOT promoted to 100%!)
    const minFrost4 = Math.min(...hitsFrost4);
    expect(minFrost4).toBeCloseTo(minFrost2, 2);
  });

  it('[P1-3] updateAuraZones() does NOT re-arm enemy.ultSetupTimer 1 tick after a payoff ult consumes the setup mark', () => {
    const sim = new RunelineSim(61203, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 15,
      enableDraft: false,
      starterHeroes: ['linyan', 'yanzhui'],
      starterRunes: ['rune_wave_charge', 'rune_deep_frost'],
      weeklyMutators: ['mut_turbo_energy'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 }); // linyan on spring
    sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 3 }); // yanzhui on highland
    sim.issueCommand({ type: 'start_wave' });

    let verifiedConsumedStaysClear = false;
    for (let t = 0; t < TICK_RATE * 45 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      const snap = sim.getSnapshot();
      const linyan = snap.slots[2];
      const yanzhui = snap.slots[3];
      if (!linyan || !yanzhui || linyan.energy < 100 || yanzhui.energy < 100) continue;
      const lp = sim.previewUlt(2);
      if (!lp || lp.grade === 'early' || lp.hitCount < 3) continue;

      // 1) Cast linyan to drop frost_seal (canSetup = true) on ground enemies
      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
      sim.step(2);
      const yp = sim.previewUlt(3);
      if (!yp || yp.comboCount < 2 || yp.ultConflict) continue;

      // 2) Cast yanzhui payoff ult to consume ultSetupTimer on ground enemies inside frost_seal
      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 3 })).toBe(true);
      const survivorsInSeal = sim
        .getSnapshot()
        .enemies.filter(
          (e) =>
            !e.isFlying &&
            (e.x - lp.x) * (e.x - lp.x) + (e.y - lp.y) * (e.y - lp.y) <= lp.radius * lp.radius &&
            (e.x - yp.x) * (e.x - yp.x) + (e.y - yp.y) * (e.y - yp.y) <= yp.radius * yp.radius,
        );
      if (survivorsInSeal.length === 0) continue;

      // 3) Step 3 ticks (~50ms): updateAuraZones() MUST keep slow/vuln active, but MUST NOT re-arm ultSetupTimer!
      sim.step(3);
      const afterSnap = sim.getSnapshot();
      for (const prevEnemy of survivorsInSeal) {
        const cur = afterSnap.enemies.find((e) => e.id === prevEnemy.id);
        if (cur) {
          expect(cur.ultSetupTimer ?? 0).toBe(0);
        }
      }
      expect(RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash()).ok).toBe(true);
      verifiedConsumedStaysClear = true;
      break;
    }
    expect(verifiedConsumedStaysClear).toBe(true);
  });

  it('[P1-4] frost-control ults (linyan/bingzhang/shuangxing/shuangzhu) earn 破阵绝机 clutch save on leaking solo Boss (>= 0.78 danger)', () => {
    const sim = new RunelineSim(61204, {
      difficulty: 'ink_tribulation',
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['bingzhang', 'yingfeng'],
      starterRunes: ['rune_wave_charge'],
    });
    // Park bingzhang on slot 7 (end of trail) and yingfeng on slot 0 (uses ults on escorts so solo Boss marches to >= 0.78!)
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 7 });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 0 });
    sim.issueCommand({ type: 'start_wave' });

    let sawSoloBossClutchPerfect = false;
    for (let t = 0; t < TICK_RATE * 75 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      const snap = sim.getSnapshot();
      const yingfeng = snap.slots[0];
      const boss = snap.activeBoss;
      // Let yingfeng clear non-boss escorts with its leading ult so Boss is genuinely solo when crossing 0.78 danger
      if (yingfeng && yingfeng.energy >= yingfeng.maxEnergy && snap.enemies.length > 1) {
        const lead = snap.enemies.reduce((a, b) => (a.dangerRatio >= b.dangerRatio ? a : b));
        if (!lead.isBoss) {
          sim.issueCommand({ type: 'cast_ult', slotIndex: 0 });
        }
      }
      if (!boss || boss.bossTelegraphTimer > 0 || boss.dangerRatio < LEAK_DANGER_RATIO) continue;
      const prev = sim.previewUlt(7);
      const coversBoss =
        prev !== null &&
        (boss.x - prev.x) * (boss.x - prev.x) + (boss.y - prev.y) * (boss.y - prev.y) <=
          prev.radius * prev.radius;
      if (prev && coversBoss && prev.hitCount <= 2 && prev.maxDangerRatio >= LEAK_DANGER_RATIO && !prev.willInterruptBoss) {
        expect(prev.grade).toBe('perfect');
        sawSoloBossClutchPerfect = true;
        break;
      }
    }
    expect(sawSoloBossClutchPerfect).toBe(true);
  });

  it('[P1-5 & P2] caps high-density rim budget cleanly at 120-150 enemies (no 48->160 spike cliff) and aligns shuangxing ally-only copy', () => {
    // At 120..150 enemies, rim budget MUST stay <= 48 (never jump to 160 and allocate 500+ mid-wave Phaser nodes!)
    expect(computeEnemyRimBudget('high', 120)).toBeLessThanOrEqual(48);
    expect(computeEnemyRimBudget('high', 150)).toBeLessThanOrEqual(48);
    expect(computeEnemyRimBudget('high', 400)).toBe(48);
    // Align shuangxing passive copy with grantAlliesEnergy (excludes self)
    expect(HERO_DEFS.shuangxing.passiveDesc).toContain('其余友军');
    expect(HERO_DEFS.shuangxing.passiveDesc).not.toContain('所有友军');
  });

  it('[R6 Re-Audit P1-1 & P2-5] caps pact_ember_frenzy vuln duration at +105% (2.05x) and aligns rewardPreview caps for pact_ember_frenzy & pact_blood_forge', () => {
    const sim = new RunelineSim(61206, {
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['moyu', 'linyan'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
    });
    // Simulate 4 stacks of pact_ember_frenzy (reachable on Normal maxBaseHp 20 -> 17 -> 14 -> 11 -> 8)
    (sim as unknown as { endlessEmberFrenzyStacks: number }).endlessEmberFrenzyStacks = 4;
    sim.issueCommand({ type: 'start_wave' });

    let maxVulnTimer = 0;
    let castMoyuUlt = false;
    for (let t = 0; t < TICK_RATE * 25 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      const snap = sim.getSnapshot();
      const moyu = snap.heroes.find((h) => h.id === 'moyu');
      if (!castMoyuUlt && moyu && moyu.energy >= moyu.maxEnergy && snap.enemies.length >= 3) {
        const p = sim.previewUlt(moyu.slotIndex);
        if (p && p.grade !== 'early') {
          sim.issueCommand({ type: 'cast_ult', slotIndex: moyu.slotIndex });
          castMoyuUlt = true;
        }
      }
      for (const e of snap.enemies) {
        if (e.vulnTimer > maxVulnTimer) maxVulnTimer = e.vulnTimer;
      }
      if (castMoyuUlt && maxVulnTimer > 0) break;
    }
    // moyu basic vuln is 2.5s: at +105% cap (2.05x), max duration = 5.125s; uncapped 4 stacks (2.40x) produces 6.00s!
    expect(maxVulnTimer).toBeGreaterThan(4.5);
    expect(maxVulnTimer).toBeLessThanOrEqual(2.5 * 2.05 + 0.05);

    const snap = sim.getSnapshot();
    const ember4thPreview = computeRewardImpact(
      {
        index: 0,
        kind: 'pact',
        pactId: 'pact_ember_frenzy',
        title: ENDLESS_PACT_DEFS.pact_ember_frenzy.name,
        badge: '无尽奇策',
        headline: ENDLESS_PACT_DEFS.pact_ember_frenzy.headline,
        subline: ENDLESS_PACT_DEFS.pact_ember_frenzy.subline,
        color: ENDLESS_PACT_DEFS.pact_ember_frenzy.color,
        synergyDeltas: [],
        willStarUp: null,
      },
      {
        ...snap,
        maxBaseHp: 11,
        baseHp: 11,
        endlessPacts: ['pact_ember_frenzy', 'pact_ember_frenzy', 'pact_ember_frenzy'],
      },
    );
    expect(ember4thPreview.text).toContain('105%');
    expect(ember4thPreview.text).not.toContain('时长 +35%');

    const blood3rdPreview = computeRewardImpact(
      {
        index: 0,
        kind: 'pact',
        pactId: 'pact_blood_forge',
        title: ENDLESS_PACT_DEFS.pact_blood_forge.name,
        badge: '无尽奇策',
        headline: ENDLESS_PACT_DEFS.pact_blood_forge.headline,
        subline: ENDLESS_PACT_DEFS.pact_blood_forge.subline,
        color: ENDLESS_PACT_DEFS.pact_blood_forge.color,
        synergyDeltas: [],
        willStarUp: null,
      },
      {
        ...snap,
        wave: 46,
        endlessPacts: ['pact_blood_forge', 'pact_blood_forge'],
      },
    );
    expect(blood3rdPreview.text).toContain('+20能/+3命');
    expect(blood3rdPreview.text).not.toContain('+30能');
  });

  it('[R6 Re-Audit P1-2] consuming an upstream setup does NOT poison an untouched downstream frost_seal', () => {
    // 1) linyan places a frost_seal on a rear cluster while leading enemies are outside the seal ahead of it.
    // 2) jinge primes those leading enemies outside the seal, and xuanpan consumes their setup while still OUTSIDE
    //    the seal AND knocks them back into linyan's untouched frost_seal.
    // 3) 1 tick later, updateAuraZones() MUST prime ultSetupTimer > 0 from the untouched frost_seal!
    const sim = new RunelineSim(61207, {
      mapId: 'mirror_crossing',
      waveSet: 'm1_full',
      startWave: 10,
      enableDraft: false,
      starterHeroes: ['xuanpan', 'jinge', 'linyan'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
      weeklyMutators: ['mut_turbo_energy'],
      bonusTagCounts: { 霜: 2 },
    });
    sim.issueCommand({ type: 'start_wave' });

    let verifiedUntouchedSealPrimed = false;
    for (let t = 0; t < TICK_RATE * 55 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      const snap = sim.getSnapshot();
      const linyan = snap.slots[2];
      const jinge = snap.slots[1];
      const xuanpan = snap.slots[0];
      if (
        !linyan ||
        linyan.energy < linyan.maxEnergy ||
        !jinge ||
        jinge.energy < jinge.maxEnergy ||
        !xuanpan ||
        xuanpan.energy < xuanpan.maxEnergy
      ) {
        continue;
      }
      const lp = sim.previewUlt(2);
      const jp = sim.previewUlt(1);
      if (!lp || lp.grade === 'early' || !jp || jp.grade === 'early' || jp.hitCount < 3) continue;
      // On Map 5's horizontal crossing, leading enemies outside linyan's seal get knocked straight back into the untouched seal by xuanpan
      const sep = Math.hypot(jp.x - lp.x, jp.y - lp.y);
      if (sep <= lp.radius + 15 || sep > lp.radius + 115) continue;

      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
      const seal = sim.getSnapshot().zones.find((z) => z.kind === 'frost_seal');
      expect(seal).toBeDefined();
      const sx = seal!.x;
      const sy = seal!.y;
      const sr = seal!.radius;

      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
      const afterJinge = sim.getSnapshot();
      const primedOutside = afterJinge.enemies.filter(
        (e) => (e.ultSetupTimer ?? 0) > 0 && Math.hypot(e.x - sx, e.y - sy) > sr + 1,
      );
      expect(primedOutside.length).toBeGreaterThanOrEqual(1);

      const xp = sim.previewUlt(0);
      expect(xp?.comboCount ?? 0).toBeGreaterThanOrEqual(2);
      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
      const afterXuanpan = sim.getSnapshot();
      const consumedOutsideIds = new Set(
        primedOutside
          .filter((p) => {
            const ae = afterXuanpan.enemies.find((x) => x.id === p.id);
            return ae && (ae.ultSetupTimer ?? 0) === 0;
          })
          .map((p) => p.id),
      );
      expect(consumedOutsideIds.size).toBeGreaterThan(0);

      // Advance while linyan's untouched frost_seal is active; as soon as any upstream-consumed enemy
      // enters the seal (via walk or knockback), updateAuraZones() MUST prime ultSetupTimer > 0!
      for (let k = 0; k < TICK_RATE * 5 && sim.getPhase() === 'wave'; k++) {
        sim.step(1);
        const cur = sim.getSnapshot();
        if (!cur.zones.some((z) => z.kind === 'frost_seal' && z.remaining > 0.05)) break;
        const entered = cur.enemies.find(
          (e) => consumedOutsideIds.has(e.id) && Math.hypot(e.x - sx, e.y - sy) <= sr - 2,
        );
        if (entered) {
          expect(entered.ultSetupTimer ?? 0).toBeGreaterThan(0);
          verifiedUntouchedSealPrimed = true;
          break;
        }
      }
      break;
    }
    expect(verifiedUntouchedSealPrimed).toBe(true);
  });
});
