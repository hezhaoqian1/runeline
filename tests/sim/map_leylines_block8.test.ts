import { describe, expect, it } from 'vitest';
import {
  ALL_MAP_IDS,
  MAP_DEFS,
  RunelineSim,
  TICK_RATE,
  type MapId,
} from '../../src/sim';
import { defaultCustomChallengeConfig } from '../../src/meta/customChallenge';
import { renderCustomModalBody } from '../../src/ui/customModal';

describe('Block 8: 4 Ascension Map-Signature Leylines (飞升山径地脉 · 一图一策)', () => {
  it('defines 4 distinct Ascension leylines, stays strictly inert on Normal & Puzzles, and surfaces in customModal', () => {
    const ids = ALL_MAP_IDS.map((m) => MAP_DEFS[m].ascensionLeyline.id);
    expect(new Set(ids).size).toBe(5);
    expect(ids).toEqual([
      'leyline_tri_balance',
      'leyline_spring_echo',
      'leyline_highland_pierce',
      'leyline_spiral_vortex',
      'leyline_mirror_tide',
    ]);

    for (const m of ALL_MAP_IDS) {
      const ley = MAP_DEFS[m].ascensionLeyline;
      expect(ley.name.length).toBeGreaterThan(2);
      expect(ley.shortTag.length).toBeGreaterThan(8);
      expect(ley.desc.length).toBeGreaterThan(15);
      expect(ley.counterHint.length).toBeGreaterThan(10);

      // Normal tier -> strictly inactive
      const normSim = new RunelineSim(180001, { mapId: m, difficulty: 'normal', enableDraft: false });
      expect(normSim.getSnapshot().activeMapLeyline).toBeUndefined();

      // Ascension tier (2 & 3) -> active
      const inkSim = new RunelineSim(180002, {
        mapId: m,
        difficulty: 'ink_tribulation',
        enableDraft: false,
      });
      expect(inkSim.getSnapshot().activeMapLeyline).toEqual(ley);
      const abyssSim = new RunelineSim(180003, {
        mapId: m,
        difficulty: 'abyss_seal',
        enableDraft: false,
      });
      expect(abyssSim.getSnapshot().activeMapLeyline).toEqual(ley);
    }

    // Ascension Puzzle Trials stay strictly isolated from map leylines
    const pzSim = new RunelineSim(130303, { puzzleId: 'pz_03_boss_interrupt' });
    expect(pzSim.getSnapshot().difficulty).toBe('ink_tribulation');
    expect(pzSim.getSnapshot().activeMapLeyline).toBeUndefined();

    // Custom workshop shows map leyline tag on Ascension and keeps Normal concise
    const normalHtml = renderCustomModalBody({
      open: true,
      draftConfig: { ...defaultCustomChallengeConfig(20261202), difficulty: 'normal' },
      statusMessage: '',
    });
    expect(normalHtml).not.toContain('地脉「孤峰裂甲势」');
    const ascHtml = renderCustomModalBody({
      open: true,
      draftConfig: { ...defaultCustomChallengeConfig(20261202), difficulty: 'ink_tribulation' },
      statusMessage: '',
    });
    expect(ascHtml).toContain('地脉「三才镇岳阵」');
    expect(ascHtml).toContain('地脉「幽泉回潮脉」');
    expect(ascHtml).toContain('地脉「孤峰裂甲势」');
    expect(ascHtml).toContain('地脉「墨涡聚势流」');
    expect(ascHtml).toContain('地脉「镜湖双映脉」');
  });

  it('Map 1 qingya_trail (leyline_tri_balance): rewards non-neutral tri-terrain with +12% perfect ult (synced with previewUlt), +1 perfect-ult shield, and +8%/+16% shielded dmg', () => {
    const measureQingyaBasic = (
      starterHeroes: ('jinge' | 'chizhu' | 'luodun' | 'linyan' | 'xingren')[],
      rearLayout = false,
    ) => {
      const sim = new RunelineSim(180101, {
        mapId: 'qingya_trail',
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 2,
        enableDraft: false,
        starterHeroes,
        starterRunes: rearLayout ? ['rune_gate_bastion'] : [],
        weeklyMutators: rearLayout ? ['mut_iron_vanguard'] : [],
      });
      if (rearLayout) {
        // Park jinge on slot 6 (rear highland) & luodun on slot 7 (rear choke) while linyan stays on slot 2 (top spring)
        // mut_iron_vanguard + rune_gate_bastion keeps gateShield > 0 on Wave 2 (no Boss skill shock!) when stone_brute hits dangerRatio >= 0.78!
        sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
        if (starterHeroes.length >= 2) sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 });
      }
      // Slot 0/6 = highland, slot 1/7 = choke, slot 2 = spring
      sim.issueCommand({ type: 'start_wave' });
      const startSnap = sim.getSnapshot();
      for (let t = 0; t < TICK_RATE * 65; t++) {
        const pre = sim.getSnapshot();
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic') {
            const b = preById.get(ev.enemyId);
            if (!b || b.type !== 'stone_brute') continue;
            if (rearLayout ? b.dangerRatio >= 0.78 : b.dangerRatio < 0.78) {
              return { dmg: ev.amount, startSnap, sim };
            }
          }
        }
      }
      return null;
    };

    // Only highland + choke (zero 盾(2) synergy) -> tri-balance NOT active
    const twoTerrain = measureQingyaBasic(['jinge', 'chizhu'])!;
    expect(twoTerrain.startSnap.triBalanceLeylineActive).toBe(false);
    expect(twoTerrain.startSnap.gateShield).toBe(0);

    // Highland (jinge) + NEUTRAL choke (xingren) + spring (linyan) -> tri-balance NOT active
    const neutralChoke = measureQingyaBasic(['jinge', 'xingren', 'linyan'])!;
    expect(neutralChoke.startSnap.triBalanceLeylineActive).toBe(false);
    expect(neutralChoke.startSnap.gateShield).toBe(0);

    // Non-neutral tri-terrain with 0 shield -> triBalanceLeylineActive=true, NO free shield, NO passive basic buff!
    const triNoShield = measureQingyaBasic(['jinge', 'chizhu', 'linyan'])!;
    expect(triNoShield.startSnap.triBalanceLeylineActive).toBe(true);
    expect(triNoShield.startSnap.gateShield).toBe(0);
    expect(triNoShield.dmg / twoTerrain.dmg).toBeCloseTo(1.0, 4);

    // Same comparison WITH active Gate Shield via 盾(2) (luodun+jinge: 3 shields, 0 synergy dmg bonus):
    // early lane = exact 1.08x; near-gate (dangerRatio >= 0.78) = exact 1.16x!
    const twoShieldedEarly = measureQingyaBasic(['jinge', 'luodun'], false)!;
    const triShieldedEarly = measureQingyaBasic(['jinge', 'luodun', 'linyan'], false)!;
    expect(twoShieldedEarly.startSnap.gateShield).toBeGreaterThan(0);
    expect(triShieldedEarly.startSnap.triBalanceLeylineActive).toBe(true);
    expect(triShieldedEarly.dmg / twoShieldedEarly.dmg).toBeCloseTo(1.08, 2);

    const twoShieldedGate = measureQingyaBasic(['jinge', 'luodun'], true)!;
    const triShieldedGate = measureQingyaBasic(['jinge', 'luodun', 'linyan'], true)!;
    expect(triShieldedGate.dmg / twoShieldedGate.dmg).toBeCloseTo(1.16, 2);

    // Perfect ult on Wave 5 Boss telegraph with tri-terrain:
    // previewUlt.damageMult AND real ult dmg both scale by exact 1.12x, AND perfect ult grants +1 Gate Shield!
    const measureQingyaPerfectUlt = (withThirdSpringHero: boolean) => {
      const sim = new RunelineSim(180105, {
        mapId: 'qingya_trail',
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: withThirdSpringHero ? ['jinge', 'chizhu', 'linyan'] : ['jinge', 'chizhu'],
        starterRunes: ['rune_wave_charge'],
      });
      // Park all heroes in rear slots so Boss reaches telegraph undisturbed
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 }); // highland
      sim.issueCommand({ type: 'swap_slot', fromSlot: 1, toSlot: 7 }); // choke
      if (withThirdSpringHero) {
        sim.issueCommand({ type: 'swap_slot', fromSlot: 2, toSlot: 5 }); // spring
      }
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 45; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        const hero = snap.slots[3];
        const boss = snap.enemies.find((e) => e.type === 'boss_w5_rocklord');
        if (!hero || !boss || hero.energy < hero.maxEnergy || boss.bossTelegraphTimer <= 0.1) continue;
        const preview = sim.previewUlt(3);
        if (preview && preview.grade === 'perfect' && Math.hypot(boss.x - preview.x, boss.y - preview.y) <= preview.radius) {
          const shieldBefore = snap.gateShield;
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 3 })).toBe(true);
          const dmgEv = sim
            .drainEvents()
            .find(
              (e) =>
                e.type === 'damage' &&
                e.heroId === 'jinge' &&
                e.source === 'ult' &&
                e.enemyId === boss.id,
            );
          const shieldAfter = sim.getSnapshot().gateShield;
          return {
            previewMult: preview.damageMult,
            dealt: dmgEv && dmgEv.type === 'damage' ? dmgEv.amount : 0,
            shieldGain: shieldAfter - shieldBefore,
            sim,
          };
        }
      }
      return null;
    };
    const perfTwo = measureQingyaPerfectUlt(false)!;
    const perfTri = measureQingyaPerfectUlt(true)!;
    expect(perfTwo).not.toBeNull();
    expect(perfTri).not.toBeNull();
    expect(perfTwo.shieldGain).toBe(0);
    expect(perfTri.shieldGain).toBe(1);
    expect(perfTri.previewMult / perfTwo.previewMult).toBeCloseTo(1.12, 4);
    expect(perfTri.dealt / perfTwo.dealt).toBeCloseTo(1.12, 2);

    // Shield cap +2 (2-terrain ult cap = max(4,3) + 2 [rune_ult_shield] = 6; tri-balance cap = 8)
    // AND single-cast +2 hard cap preserved (luodun(+1) + rune_ult_shield(+1) + tri(+1) = 3 raw -> strictly clamped to +2/cast!)
    const measureTriShieldCapAndSingleCast = (withThirdSpring: boolean) => {
      const sim = new RunelineSim(180107, {
        mapId: 'qingya_trail',
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 4,
        enableDraft: false,
        starterHeroes: withThirdSpring ? ['jinge', 'luodun', 'linyan'] : ['jinge', 'luodun'],
        starterRunes: ['rune_wave_charge', 'rune_ult_shield'],
        weeklyMutators: ['mut_turbo_energy'],
      });
      sim.issueCommand({ type: 'start_wave' });
      let beforeCast1 = -1;
      let afterCast1 = -1;
      let afterCast2 = -1;
      for (let t = 0; t < TICK_RATE * 40; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        if (beforeCast1 < 0) {
          const luodun = snap.slots[1];
          if (!luodun || luodun.energy < luodun.maxEnergy) continue;
          const p = sim.previewUlt(1);
          if (p && p.grade === 'perfect') {
            beforeCast1 = snap.gateShield;
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
            afterCast1 = sim.getSnapshot().gateShield;
          }
        } else if (afterCast2 < 0) {
          const jinge = snap.slots[0];
          if (!jinge || jinge.energy < jinge.maxEnergy) continue;
          const p = sim.previewUlt(0);
          if (p && p.grade === 'perfect' && !p.ultConflict) {
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
            afterCast2 = sim.getSnapshot().gateShield;
            break;
          }
        }
      }
      return { beforeCast1, afterCast1, afterCast2, cast1Gain: afterCast1 - beforeCast1 };
    };
    const capTwo = measureTriShieldCapAndSingleCast(false);
    const capTri = measureTriShieldCapAndSingleCast(true);
    expect(capTwo.beforeCast1).toBe(3);
    expect(capTwo.afterCast1).toBe(5);
    expect(capTwo.afterCast2).toBe(6); // 2-terrain ult cap = max(4,3) + 2 = 6
    expect(capTri.beforeCast1).toBe(3);
    expect(capTri.cast1Gain).toBe(2); // luodun(+1)+rune_ult_shield(+1)+tri(+1) strictly clamped at +2/cast -> 5!
    expect(capTri.afterCast2).toBe(7); // tri-balance cap = 8 -> exceeds 2-terrain cap 6!

    // Unshielded near-gate rush (+12% enemy speed when gateShield === 0 & dangerRatio >= 0.78 on qingya_trail)
    const measureNearGateStep = (withShield: boolean) => {
      const sim = new RunelineSim(180109, {
        mapId: 'qingya_trail',
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 1,
        enableDraft: false,
        starterHeroes: ['jinge'],
        starterRunes: withShield ? ['rune_gate_bastion'] : [],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 3 }); // top-right far from bottom lane
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 60; t++) {
        sim.step(1);
        const snap = sim.getSnapshot();
        const runner = snap.enemies.find((e) => e.type === 'ink_runner' && e.dangerRatio >= 0.8 && e.slowTimer === 0 && e.hasteTimer === 0);
        if (runner) {
          const p0 = runner.progress;
          sim.step(1);
          const after = sim.getSnapshot().enemies.find((e) => e.id === runner.id);
          if (after) return after.progress - p0;
        }
      }
      return 0;
    };
    const stepShielded = measureNearGateStep(true);
    const stepUnshielded = measureNearGateStep(false);
    expect(stepShielded).toBeGreaterThan(0);
    expect(stepUnshielded / stepShielded).toBeCloseTo(1.12, 2);

    const ver = RunelineSim.verifyReplay(perfTri.sim.exportReplay(), perfTri.sim.getStateHash());
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });

  it('Map 2 youjian_ravine (leyline_spring_echo): grants +24% spring energy, +15% spring ctrl duration, +22% dmg / +30% direct shield shatter vs controlled/setup, and +4% non-Boss speed (Boss exempt in v14)', () => {
    const runSpringSim = (mapId: 'qingya_trail' | 'youjian_ravine') => {
      const sim = new RunelineSim(180201, {
        mapId,
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 2,
        enableDraft: false,
        starterHeroes: ['linyan'],
      });
      // Park linyan on a rear spring so passive energy is isolated from attacks
      const springSlot = mapId === 'qingya_trail' ? 5 : 6;
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: springSlot });
      sim.issueCommand({ type: 'start_wave' });
      const e0 = sim.getSnapshot().slots[springSlot]!.energy;
      sim.step(TICK_RATE * 4);
      const snap = sim.getSnapshot();
      const e1 = snap.slots[springSlot]!.energy;
      const runner = snap.enemies.find((e) => e.type === 'ink_runner')!;
      return { energyDelta: e1 - e0, speed: runner.speed, sim };
    };
    const qy = runSpringSim('qingya_trail');
    const yj = runSpringSim('youjian_ravine');

    // Spring energy: (1.30 + 0.24) / 1.30 = 1.1846
    expect(yj.energyDelta / qy.energyDelta).toBeCloseTo(1.54 / 1.3, 2);
    // Ravine winds enemy speed: exact 1.04x
    expect(yj.speed / qy.speed).toBeCloseTo(1.04, 3);

    // Controlled target +22% bonus: compare linyan clean hit vs slowed hit on unshielded gale_moth (Wave 3: 0 barrier shield on Ascension!)
    const measureSlowRatio = (mapId: 'qingya_trail' | 'youjian_ravine') => {
      const sim = new RunelineSim(180202, {
        mapId,
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 3,
        enableDraft: false,
        starterHeroes: ['linyan'],
      });
      // Put linyan on a front slot (qingya #0 highland / youjian #0 spring) — both non-neutral!
      sim.issueCommand({ type: 'start_wave' });
      let cleanHit: number | null = null;
      let slowedHit: number | null = null;
      for (let t = 0; t < TICK_RATE * 30 && (cleanHit === null || slowedHit === null); t++) {
        const pre = sim.getSnapshot();
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'linyan' && ev.source === 'basic') {
            const b = preById.get(ev.enemyId);
            if (!b || b.type !== 'gale_moth') continue;
            if (b.slowTimer === 0 && cleanHit === null) cleanHit = ev.amount;
            else if (b.slowTimer > 0 && slowedHit === null) slowedHit = ev.amount;
          }
        }
      }
      expect(cleanHit).not.toBeNull();
      expect(slowedHit).not.toBeNull();
      return { ratio: slowedHit! / cleanHit!, sim };
    };
    const qySlow = measureSlowRatio('qingya_trail');
    const yjSlow = measureSlowRatio('youjian_ravine');
    expect(yjSlow.ratio / qySlow.ratio).toBeCloseTo(1.22, 2);

    // Spring-slot ult control duration +15% (linyan frost_seal zone duration on spring: youjian vs qingya exact 1.15x!)
    const measureSpringCtrlDur = (mapId: 'qingya_trail' | 'youjian_ravine') => {
      const sim = new RunelineSim(180205, {
        mapId,
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['linyan'],
        starterRunes: ['rune_wave_charge'],
      });
      const springSlot = mapId === 'qingya_trail' ? 5 : 6;
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: springSlot });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 45; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        const h = snap.slots[springSlot];
        const boss = snap.enemies.find((e) => e.type === 'boss_w5_rocklord');
        if (!h || !boss || h.energy < h.maxEnergy || boss.bossTelegraphTimer <= 0.1) continue;
        const p = sim.previewUlt(springSlot);
        if (p && p.grade === 'perfect') {
          expect(sim.issueCommand({ type: 'cast_ult', slotIndex: springSlot })).toBe(true);
          const frostZone = sim.getSnapshot().zones.find((z) => z.kind === 'frost_seal');
          return frostZone ? frostZone.duration : 0;
        }
      }
      return 0;
    };
    const qyCtrl = measureSpringCtrlDur('qingya_trail');
    const yjCtrl = measureSpringCtrlDur('youjian_ravine');
    expect(qyCtrl).toBeGreaterThan(0);
    expect(yjCtrl / qyCtrl).toBeCloseTo(1.15, 2);

    // Uncontrolled ultSetupTimer > 0 target +22% damage (jinge armorBreak + ultSetupTimer -> basic hit ratio 1.22x once freeze ends!)
    const measureSetupOnlyRatio = (mapId: 'qingya_trail' | 'youjian_ravine') => {
      const sim = new RunelineSim(180206, {
        mapId,
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['jinge'],
        starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
        weeklyMutators: ['mut_turbo_energy'],
      });
      // Slot 1 on both qingya_trail & youjian_ravine is front choke (non-neutral for jinge, covers early Boss march)
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 });
      sim.issueCommand({ type: 'start_wave' });
      let cleanBasic: number | null = null;
      let setupBasic: number | null = null;
      let ultCast = false;
      for (let t = 0; t < TICK_RATE * 55 && (cleanBasic === null || setupBasic === null); t++) {
        const pre = sim.getSnapshot();
        const bossPre = pre.enemies.find((e) => e.type === 'boss_w5_rocklord');
        const h = pre.slots[1];
        if (
          cleanBasic !== null &&
          bossPre &&
          (bossPre.ultSetupTimer ?? 0) === 0 &&
          h &&
          h.energy >= h.maxEnergy
        ) {
          const p = sim.previewUlt(1);
          if (p && p.grade !== 'early' && Math.hypot(bossPre.x - p.x, bossPre.y - p.y) <= p.radius) {
            expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
            sim.drainEvents();
            ultCast = true;
            continue;
          }
        }
        const preTick = sim.getSnapshot();
        const byId = new Map(preTick.enemies.map((e) => [e.id, e]));
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic') {
            const b = byId.get(ev.enemyId);
            if (!b || b.type !== 'boss_w5_rocklord') continue;
            const setupT = b.ultSetupTimer ?? 0;
            if (!ultCast && setupT === 0 && b.slowTimer === 0 && b.freezeTimer === 0 && cleanBasic === null) {
              cleanBasic = ev.amount;
            } else if (
              ultCast &&
              setupT > 0 &&
              b.slowTimer === 0 &&
              b.freezeTimer === 0 &&
              setupBasic === null
            ) {
              setupBasic = ev.amount;
            }
          }
        }
      }
      expect(cleanBasic).not.toBeNull();
      expect(setupBasic).not.toBeNull();
      return setupBasic! / cleanBasic!;
    };
    const qySetup = measureSetupOnlyRatio('qingya_trail');
    const yjSetup = measureSetupOnlyRatio('youjian_ravine');
    expect(yjSetup / qySetup).toBeCloseTo(1.22, 2);

    const ver = RunelineSim.verifyReplay(yjSlow.sim.exportReplay(), yjSlow.sim.getStateHash());
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });

  it('Map 3 star_summit (leyline_highland_pierce): grants highland +28% pen / +20% dmg / +12% atkSpeed / +45% shield shatter and +4 enemy armor', () => {
    const measureSummit = (slotIndex: 0 | 1) => {
      // star_summit slot 0 = highland, slot 1 = spring (both non-neutral for jinge!)
      const sim = new RunelineSim(180301, {
        mapId: 'star_summit',
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 6,
        enableDraft: false,
        starterHeroes: ['jinge'],
      });
      if (slotIndex !== 0) {
        sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: slotIndex });
      }
      sim.issueCommand({ type: 'start_wave' });
      let fireCooldown = 0;
      for (let t = 0; t < TICK_RATE * 30; t++) {
        const pre = sim.getSnapshot();
        const preById = new Map(pre.enemies.map((e) => [e.id, e]));
        sim.step(1);
        const curSnap = sim.getSnapshot();
        const jingeCur = curSnap.slots[slotIndex];
        if (fireCooldown === 0 && jingeCur && jingeCur.attackCooldown > 0) {
          fireCooldown = jingeCur.attackCooldown;
        }
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.heroId === 'jinge' && ev.source === 'basic') {
            const b = preById.get(ev.enemyId);
            const after = curSnap.enemies.find((e) => e.id === ev.enemyId);
            if (!b || !after || b.type !== 'ward_turtle' || b.shield < 80 || after.shield <= 0) continue;
            return {
              dmg: ev.amount,
              armor: b.effectiveArmor,
              shieldFactor: (b.shield - after.shield) / ev.amount,
              fireCooldown,
              sim,
            };
          }
        }
      }
      return null;
    };

    const onHighland = measureSummit(0)!;
    const onSpring = measureSummit(1)!;
    // ward_turtle base armor 22 + ink_tribulation 4 + leyline 4 = 30
    expect(onHighland.armor).toBe(30);
    expect(onSpring.armor).toBe(30);
    // Highland shield shatter exact 1.45x vs spring 1.0x
    expect(onSpring.shieldFactor).toBeCloseTo(1.0, 2);
    expect(onHighland.shieldFactor).toBeCloseTo(1.45, 2);
    // Highland dmg ratio vs spring = 1.20 * ((100 + 30) / (100 + 30 * 0.72))
    const expectedDmgRatio = 1.2 * ((100 + 30) / (100 + 30 * 0.72));
    expect(onHighland.dmg / onSpring.dmg).toBeCloseTo(expectedDmgRatio, 2);
    // Highland attack speed exact 1.12x (cooldown ratio spring / highland === 1.12)
    expect(onHighland.fireCooldown).toBeGreaterThan(0);
    expect(onSpring.fireCooldown / onHighland.fireCooldown).toBeCloseTo(1.12, 2);

    // Burn DoT from a highland hero (chizhu) must NOT freeload +28% highland armor pen (isDirectHit guard!)
    const measureSummitBurn = (slotIndex: 0 | 1) => {
      const sim = new RunelineSim(180302, {
        mapId: 'star_summit',
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['chizhu'],
      });
      if (slotIndex !== 0) {
        sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: slotIndex });
      }
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 30; t++) {
        sim.step(1);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'damage' && ev.source === 'burn' && ev.amount > 0) {
            return ev.amount;
          }
        }
      }
      return 0;
    };
    // chizhu is neutral on both highland (slot 0) & spring (slot 1) on star_summit -> identical burn DoT proves 0% highland pen leak!
    const burnHighland = measureSummitBurn(0);
    const burnSpring = measureSummitBurn(1);
    expect(burnHighland).toBeGreaterThan(0);
    expect(burnHighland / burnSpring).toBeCloseTo(1.0, 4);

    const ver = RunelineSim.verifyReplay(onHighland.sim.exportReplay(), onHighland.sim.getStateHash());
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });

  it('Map 4 ink_spiral (leyline_spiral_vortex): grants choke +15% AoE/ult dmg, +12% ult radius, +25% knockback, and +6% non-boss HP', () => {
    // 1) Non-boss HP 1.06x vs Boss HP 1.0x
    const measureHp = (mapId: MapId, startWave: number, type: string) => {
      const sim = new RunelineSim(180401, {
        mapId,
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave,
        enableDraft: false,
        starterHeroes: ['jinge'],
      });
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 6 });
      sim.issueCommand({ type: 'start_wave' });
      for (let t = 0; t < TICK_RATE * 10; t++) {
        sim.step(1);
        const e = sim.getSnapshot().enemies.find((x) => x.type === type);
        if (e) return e.maxHp;
      }
      return 0;
    };
    const bruteSpiral = measureHp('ink_spiral', 2, 'stone_brute');
    const bruteQingya = measureHp('qingya_trail', 2, 'stone_brute');
    expect(bruteSpiral / bruteQingya).toBeCloseTo(1.06, 2);
    const bossSpiral = measureHp('ink_spiral', 5, 'boss_w5_rocklord');
    const bossQingya = measureHp('qingya_trail', 5, 'boss_w5_rocklord');
    expect(bossSpiral).toBe(bossQingya);

    // 2) Choke splash aoeDamageMult (1.40 vs 1.25) + actual cast_ult on Wave 5 Boss telegraph:
    //    impact radius exact 1.12x, choke ult dmg exact 1.40/1.25 = 1.12x, and knockback distance exact 1.25x!
    const measureSpiralChoke = (mapId: 'qingya_trail' | 'ink_spiral') => {
      const sim = new RunelineSim(180402, {
        mapId,
        difficulty: 'ink_tribulation',
        waveSet: 'm1_full',
        startWave: 5,
        enableDraft: false,
        starterHeroes: ['luodun'],
        starterRunes: ['rune_wave_charge'],
      });
      // Both maps have slot 1 = choke!
      sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 1 });
      sim.issueCommand({ type: 'start_wave' });
      let projAoeMult = 0;
      let previewRadius = 0;
      let impactRadius = 0;
      let ultBossDmg = 0;
      let kbRetreat = 0;
      for (let t = 0; t < TICK_RATE * 45; t++) {
        sim.step(1);
        sim.drainEvents();
        const snap = sim.getSnapshot();
        if (projAoeMult === 0 && snap.projectiles.length > 0) {
          projAoeMult = snap.projectiles[0]!.aoeDamageMult;
        }
        const h = snap.slots[1];
        const boss = snap.enemies.find((e) => e.type === 'boss_w5_rocklord');
        if (!h || !boss || h.energy < h.maxEnergy || boss.bossTelegraphTimer <= 0.1) continue;
        const p = sim.previewUlt(1);
        if (!p || p.grade !== 'perfect' || Math.hypot(boss.x - p.x, boss.y - p.y) > p.radius) continue;
        previewRadius = p.radius;
        const progBefore = boss.progress;
        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
        const evs = sim.drainEvents();
        const imp = evs.find((e) => e.type === 'ult_impact' && e.heroId === 'luodun');
        if (imp && imp.type === 'ult_impact') impactRadius = imp.radius;
        const dmgEv = evs.find(
          (e) => e.type === 'damage' && e.heroId === 'luodun' && e.source === 'ult' && e.enemyId === boss.id,
        );
        if (dmgEv && dmgEv.type === 'damage') ultBossDmg = dmgEv.amount;
        const bossAfter = sim.getSnapshot().enemies.find((e) => e.id === boss.id);
        if (bossAfter) kbRetreat = progBefore - bossAfter.progress;
        break;
      }
      return { projAoeMult, previewRadius, impactRadius, ultBossDmg, kbRetreat, sim };
    };
    const qyChoke = measureSpiralChoke('qingya_trail');
    const spChoke = measureSpiralChoke('ink_spiral');
    expect(qyChoke.projAoeMult).toBeCloseTo(1.25, 4);
    expect(spChoke.projAoeMult).toBeCloseTo(1.4, 4);
    expect(spChoke.previewRadius / qyChoke.previewRadius).toBeCloseTo(1.12, 3);
    expect(spChoke.impactRadius / qyChoke.impactRadius).toBeCloseTo(1.12, 3);
    expect(spChoke.ultBossDmg / qyChoke.ultBossDmg).toBeCloseTo(1.4 / 1.25, 2);
    expect(spChoke.kbRetreat / qyChoke.kbRetreat).toBeCloseTo(1.25, 2);

    const ver = RunelineSim.verifyReplay(spChoke.sim.exportReplay(), spChoke.sim.getStateHash());
    expect(ver.ok).toBe(true);
    expect(ver.hashMatched).toBe(true);
  });
});
