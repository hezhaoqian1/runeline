import { describe, expect, it, vi } from 'vitest';
import { RunelineSim, TICK_RATE, type SimEvent } from '../../src/sim';
import { ReplayPlayer } from '../../src/meta/replayPlayer';

describe('Round-7 Strict 4-Axis Quality Audit (v13) Regression Suite', () => {
  it('[P1-1] spirit_surge routes kill energy through grantCappedKillEnergy and preserves the <100 post-cast anti-loop invariant', () => {
    const sim = new RunelineSim(71301, {
      waveSet: 'stress_400',
      enableDraft: false,
      enableRewards: false,
      starterHeroes: ['xingren'],
      starterRunes: ['rune_wave_charge', 'rune_ult_power', 'rune_wide_seal'],
    });
    sim.issueCommand({ type: 'start_wave' });
    // Enable Endless spirit_surge (+3 energy/kill to nearest hero) AFTER start_wave initializes wave affixes
    const internal = sim as unknown as {
      endlessMode: boolean;
      activeEndlessAffixes: string[];
    };
    internal.endlessMode = true;
    internal.activeEndlessAffixes = ['spirit_surge'];

    let verifiedSingleCastCapped = false;
    for (let t = 0; t < TICK_RATE * 30 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      const xingren = snap.slots[0];
      if (!xingren || xingren.energy < 140) continue;
      const prev = sim.previewUlt(0);
      if (!prev || prev.hitCount < 35) continue;

      // Bring the dense pack into AoE finisher range (simulating weakened Endless pack right before AoE ult)
      const enemiesInternal = (
        sim as unknown as {
          enemies: Array<{ x: number; y: number; hp: number; shield: number; leaked: boolean }>;
        }
      ).enemies;
      for (const e of enemiesInternal) {
        if (
          e.hp > 0 &&
          !e.leaked &&
          (e.x - prev.x) * (e.x - prev.x) + (e.y - prev.y) * (e.y - prev.y) <= prev.radius * prev.radius
        ) {
          e.hp = 40;
          e.shield = 0;
        }
      }

      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
      const evs = sim.drainEvents();
      const kills = evs.filter((e) => e.type === 'enemy_killed').length;
      expect(kills).toBeGreaterThanOrEqual(30);

      const afterHero = sim.getSnapshot().slots[0]!;
      // Uncapped spirit_surge granted 30+ * 3 >= +90 on top of +40 overcharge -> >=100 energy & instant double cast!
      expect(afterHero.energy).toBeLessThan(100);
      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(false);
      verifiedSingleCastCapped = true;
      break;
    }
    expect(verifiedSingleCastCapped).toBe(true);
  });

  it('[P1-2] chizhu delayed detonateFireUlt observes mid-fuse ultResonanceComboUsed and forbids 2 combo-exempt ults in one Ascension window', () => {
    const sim = new RunelineSim(71302, {
      difficulty: 'abyss_seal',
      waveSet: 'm1_full',
      startWave: 15,
      enableDraft: false,
      starterHeroes: ['linyan', 'chizhu', 'xingren'],
      starterRunes: ['rune_wave_charge', 'rune_spring_surge'],
      weeklyMutators: ['mut_turbo_energy'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 }); // swaps linyan(0)<->xingren(2): xingren@0, chizhu@1, linyan@2
    sim.issueCommand({ type: 'start_wave' });

    let verifiedSingleComboExempt = false;
    for (let t = 0; t < TICK_RATE * 45 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      sim.drainEvents();
      const snap = sim.getSnapshot();
      const linyan = snap.slots[2];
      const chizhu = snap.slots[1];
      const xingren = snap.slots[0];
      if (
        !linyan ||
        !chizhu ||
        !xingren ||
        linyan.energy < 100 ||
        chizhu.energy < 100 ||
        xingren.energy < 100
      ) {
        continue;
      }
      const lp = sim.previewUlt(2);
      if (!lp || lp.grade === 'early' || lp.hitCount < 4) continue;

      // 1) Cast linyan to drop frost_seal & start the 3.0s Ascension resonance window (ultResonanceComboUsed = false)
      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
      sim.drainEvents();

      // 2) Cast chizhu while its target cluster is temporarily NOT combo-qualified (simulated naturally by
      //    having <2 primed enemies inside chizhu's preview on cast tick, then primed before detonation, OR
      //    recording an unreserved chizhu zone right before xingren consumes the window's single combo slot!)
      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
      const internal = sim as unknown as {
        ultResonanceComboUsed: boolean;
        zones: Array<{
          kind: string;
          resonanceActive?: boolean;
          resonanceComboUsed?: boolean;
          reservedResonanceCombo?: boolean;
        }>;
      };
      // Emulate the exact R7 P1-2 cast-tick condition: chizhu cast during active resonance when preview had <2 primed enemies
      // (so chizhu did NOT reserve combo exemption and ultResonanceComboUsed remained false at cast tick)
      const fireZone = internal.zones.find((z) => z.kind === 'ult_telegraph_fire');
      expect(fireZone).toBeDefined();
      fireZone!.resonanceActive = true;
      fireZone!.resonanceComboUsed = undefined;
      fireZone!.reservedResonanceCombo = undefined;
      internal.ultResonanceComboUsed = false;

      // 3) Next tick: xingren casts and legitimately consumes the window's ONLY combo exemption!
      sim.step(1);
      sim.drainEvents();
      const xp = sim.previewUlt(0);
      if (!xp || xp.comboCount < 2 || xp.ultConflict) continue;
      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 0 })).toBe(true);
      const xingrenEvs = sim.drainEvents();
      const xingrenImpact = xingrenEvs.find(
        (e): e is Extract<SimEvent, { type: 'ult_impact' }> =>
          e.type === 'ult_impact' && e.heroId === 'xingren',
      );
      expect(xingrenImpact).toBeDefined();
      expect(xingrenImpact!.ultConflict).not.toBe(true);
      expect(internal.ultResonanceComboUsed).toBe(true);

      // Ensure 2+ enemies inside chizhu's fuse zone still have ultSetupTimer (e.g. refreshed by another setup or untouched enemies)
      const enemiesInternal = (
        sim as unknown as {
          enemies: Array<{ x: number; y: number; hp: number; leaked: boolean; ultSetupTimer: number }>;
        }
      ).enemies;
      const fireGeom = fireZone as unknown as { x: number; y: number; radius: number };
      let primedInFire = 0;
      for (const e of enemiesInternal) {
        if (
          e.hp > 0 &&
          !e.leaked &&
          (e.x - fireGeom.x) * (e.x - fireGeom.x) + (e.y - fireGeom.y) * (e.y - fireGeom.y) <=
            fireGeom.radius * fireGeom.radius
        ) {
          e.ultSetupTimer = 2.0;
          primedInFire += 1;
        }
      }
      expect(primedInFire).toBeGreaterThanOrEqual(2);

      // 4) Advance 16 ticks until chizhu detonates inside the SAME Ascension resonance window
      let chizhuImpact: Extract<SimEvent, { type: 'ult_impact' }> | undefined;
      for (let k = 0; k < 20 && !chizhuImpact; k++) {
        sim.step(1);
        const evs = sim.drainEvents();
        chizhuImpact = evs.find(
          (e): e is Extract<SimEvent, { type: 'ult_impact' }> =>
            e.type === 'ult_impact' && e.heroId === 'chizhu',
        );
      }
      expect(chizhuImpact).toBeDefined();
      // Window's single combo exemption was ALREADY consumed by xingren -> chizhu MUST conflict!
      expect(chizhuImpact!.ultConflict).toBe(true);
      verifiedSingleComboExempt = true;
      break;
    }
    expect(verifiedSingleComboExempt).toBe(true);
  });

  it('[P2-2] knockback payoff ult (xuanpan) consuming lingering setup outside shadow_seal and pushing enemy back into the SAME seal does NOT re-arm ultSetupTimer', () => {
    const sim = new RunelineSim(71303, {
      mapId: 'qingya_trail',
      waveSet: 'm1_full',
      startWave: 5,
      enableDraft: false,
      starterHeroes: ['yexing', 'xuanpan'],
      starterRunes: ['rune_wave_charge'],
      weeklyMutators: ['mut_turbo_energy'],
    });
    sim.issueCommand({ type: 'swap_slot', fromSlot: 0, toSlot: 2 }); // yexing @ slot 2 (drops 3.5s shadow_seal with 0 knockback/slow), xuanpan @ slot 1
    sim.issueCommand({ type: 'start_wave' });

    let verifiedNoSameSealRearm = false;
    for (let t = 0; t < TICK_RATE * 55 && sim.getPhase() === 'wave'; t++) {
      sim.step(1);
      const snap = sim.getSnapshot();
      const yexing = snap.slots[2];
      const xuanpan = snap.slots[1];
      if (!yexing || !xuanpan || yexing.energy < 100 || xuanpan.energy < 100) continue;
      const yp = sim.previewUlt(2);
      if (!yp || yp.grade === 'early' || yp.hitCount < 3) continue;

      expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 2 })).toBe(true);
      const seal = sim.getSnapshot().zones.find((z) => z.kind === 'shadow_seal');
      expect(seal).toBeDefined();
      const sx = seal!.x;
      const sy = seal!.y;
      const sr = seal!.radius;

      // Step while shadow_seal is active until an enemy walks JUST outside seal.radius (still carrying linger ultSetupTimer > 0!)
      for (let w = 0; w < TICK_RATE * 4 && sim.getPhase() === 'wave'; w++) {
        sim.step(1);
        const cur = sim.getSnapshot();
        if (!cur.zones.some((z) => z.id === seal!.id && z.remaining > 0.25)) break;
        const lingeringOutside = cur.enemies.filter(
          (e) =>
            !e.isFlying &&
            (e.ultSetupTimer ?? 0) > 0 &&
            Math.hypot(e.x - sx, e.y - sy) > sr + 1 &&
            Math.hypot(e.x - sx, e.y - sy) < sr + 55,
        );
        if (lingeringOutside.length === 0) continue;
        const xp = sim.previewUlt(1);
        if (!xp || xp.comboCount < 2) continue;

        const targetIds = new Set(
          lingeringOutside
            .filter((e) => Math.hypot(e.x - xp.x, e.y - xp.y) <= xp.radius)
            .map((e) => e.id),
        );
        if (targetIds.size === 0) continue;

        expect(sim.issueCommand({ type: 'cast_ult', slotIndex: 1 })).toBe(true);
        const afterKb = sim.getSnapshot();
        const knockedBackInside = afterKb.enemies.filter(
          (e) =>
            targetIds.has(e.id) &&
            (e.ultSetupTimer ?? 0) === 0 &&
            Math.hypot(e.x - sx, e.y - sy) <= sr - 1,
        );
        if (knockedBackInside.length === 0) continue;

        // Step 3 ticks: updateAuraZones() MUST NOT re-arm ultSetupTimer from the exact same shadow_seal!
        sim.step(3);
        const afterAura = sim.getSnapshot();
        for (const prevE of knockedBackInside) {
          const curE = afterAura.enemies.find((e) => e.id === prevE.id);
          if (curE) {
            expect(curE.ultSetupTimer ?? 0).toBe(0);
          }
        }
        expect(RunelineSim.verifyReplay(sim.exportReplay(), sim.getStateHash()).ok).toBe(true);
        verifiedNoSameSealRearm = true;
        break;
      }
      if (verifiedNoSameSealRearm) break;
    }
    expect(verifiedNoSameSealRearm).toBe(true);
  });

  it('[P1-4] ReplayPlayer live playback avoids full getSnapshot() deep clones on active-wave commands', () => {
    const recSim = new RunelineSim(71304, {
      waveSet: 'm1_full',
      enableDraft: false,
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
      starterRunes: ['rune_wave_charge'],
    });
    recSim.issueCommand({ type: 'start_wave' });
    let castCount = 0;
    for (let t = 0; t < TICK_RATE * 20 && recSim.getPhase() === 'wave'; t++) {
      recSim.step(1);
      const snap = recSim.getSnapshot();
      for (let s = 0; s < 3; s++) {
        const h = snap.slots[s];
        if (h && h.energy >= h.maxEnergy && castCount < 2) {
          if (recSim.issueCommand({ type: 'cast_ult', slotIndex: s })) {
            castCount += 1;
          }
        }
      }
    }
    expect(castCount).toBeGreaterThanOrEqual(1);
    const replay = recSim.exportReplay();
    const expectedHash = recSim.getStateHash();

    const player = new ReplayPlayer(replay, expectedHash, 'perf-replay');
    const getSnapSpy = vi.spyOn(RunelineSim.prototype, 'getSnapshot');
    try {
      while (!player.getState().finished) {
        player.advanceTicks(10);
      }
      // During active-wave playback commands, ReplayPlayer must NOT invoke deep-cloning getSnapshot()!
      expect(getSnapSpy).toHaveBeenCalledTimes(0);
    } finally {
      getSnapSpy.mockRestore();
    }
    expect(player.getState().hashMatched).toBe(true);
    expect(player.getState().lastActionLabel).toContain('哈希校验一致');
  });
});
