import { describe, expect, it } from 'vitest';
import {
  ALL_ENDLESS_PACT_IDS,
  ALL_MAP_IDS,
  ENDLESS_PACT_DEFS,
} from '../../src/sim';
import {
  formatEndlessMatrixMarkdown,
  runEndlessMatrix,
  runSingleSimulation,
} from '../../src/headless';

describe('Block 17: Endless Mode (W31-W60+) Headless Simulation & Matrix Telemetry', () => {
  it(
    'enters Endless automatically upon Wave 30 victory when maxEndlessWave is set, and stays deterministic',
    () => {
      // Run across deterministic seeds until one clears Wave 30 and advances into Endless (fast cap maxEndlessWave=36)
      let endlessRun = null;
      for (let s = 0; s < 12; s++) {
        const res = runSingleSimulation({
          seed: 20261700 + s * 13,
          archetype: 'flame_choke',
          ultPolicy: 'smart_ult',
          placementPolicy: 'optimal',
          maxEndlessWave: 36,
          simOptions: {
            enableDraft: true,
            enableRewards: true,
            waveSet: 'm1_full',
            mapId: 'mirror_crossing',
            difficulty: 'normal',
          },
        });
        if (res.enteredEndless) {
          endlessRun = res;
          break;
        }
      }

      expect(endlessRun).not.toBeNull();
      expect(endlessRun!.victory).toBe(true);
      expect(endlessRun!.enteredEndless).toBe(true);
      expect(endlessRun!.finalWave).toBeGreaterThanOrEqual(31);
      expect(endlessRun!.finalWave).toBeLessThanOrEqual(37);
      expect(Array.isArray(endlessRun!.endlessPacts)).toBe(true);

      // Deterministic repeatability
      const replayCheck = runSingleSimulation({
        seed: endlessRun!.seed,
        archetype: 'flame_choke',
        ultPolicy: 'smart_ult',
        placementPolicy: 'optimal',
        maxEndlessWave: 36,
        simOptions: {
          enableDraft: true,
          enableRewards: true,
          waveSet: 'm1_full',
          mapId: 'mirror_crossing',
          difficulty: 'normal',
        },
      });
      expect(replayCheck).toEqual(endlessRun);

      // Without maxEndlessWave, standard runs preserve legacy shape (no enteredEndless/endlessPacts keys)
      const stdRun = runSingleSimulation({
        seed: endlessRun!.seed,
        archetype: 'flame_choke',
        ultPolicy: 'smart_ult',
        placementPolicy: 'optimal',
        simOptions: {
          enableDraft: true,
          enableRewards: true,
          waveSet: 'm1_full',
          mapId: 'mirror_crossing',
          difficulty: 'normal',
        },
      });
      expect(stdRun.victory).toBe(true);
      expect(stdRun.finalWave).toBe(30);
      expect(stdRun.enteredEndless).toBeUndefined();
      expect(stdRun.endlessPacts).toBeUndefined();
    },
    25_000,
  );

  it(
    'runs deterministic Endless matrix including Map 5 mirror_crossing and formats Markdown summary with all 10 Pacts',
    () => {
      const report = runEndlessMatrix({
        baseSeed: 202617,
        runsPerCell: 1,
        difficulty: 'normal',
        maxEndlessWave: 36,
        maps: ['qingya_trail', 'mirror_crossing'],
        archetypes: ['flame_choke', 'frost_shatter'],
      });

      expect(report.overall.runs).toBe(4);
      expect(report.cells).toHaveLength(4);
      expect(report.byMap).toHaveLength(2);
      expect(report.byArchetype).toHaveLength(2);
      expect(report.pactStats).toHaveLength(ALL_ENDLESS_PACT_IDS.length);
      expect(report.maxEndlessWave).toBe(36);
      expect(report.overall.campaignClears).toBeGreaterThanOrEqual(1);
      expect(report.overall.maxWave).toBeGreaterThanOrEqual(31);
      expect(report.overall.avgEndlessWave).toBeGreaterThanOrEqual(31);
      expect(report.overall.reachW40Rate).toBeGreaterThanOrEqual(0);
      expect(report.overall.reachW40Rate).toBeLessThanOrEqual(1);

      // Verify all 10 Endless Pacts appear in pactStats with valid bounded metrics
      const pactIds = new Set(report.pactStats.map((p) => p.id));
      for (const pid of ALL_ENDLESS_PACT_IDS) {
        expect(pactIds.has(pid)).toBe(true);
      }

      const md = formatEndlessMatrixMarkdown(report);
      expect(md).toContain('# Runeline Endless Matrix');
      expect(md).toContain('青崖山径');
      expect(md).toContain('镜湖双渡');
      expect(md).toContain('焰爆隘口流');
      expect(md).toContain('玄霜控杀流');
      expect(md).toContain('无尽奇策深度表现');
      expect(md).toContain(ENDLESS_PACT_DEFS.pact_dual_echo.name);
      expect(md).toContain(ENDLESS_PACT_DEFS.pact_blood_forge.name);
      expect(ALL_MAP_IDS).toContain('mirror_crossing');
    },
    25_000,
  );
});
