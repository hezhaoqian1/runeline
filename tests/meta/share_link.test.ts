import { describe, expect, it } from 'vitest';
import { RunelineSim, TICK_RATE } from '../../src/sim';
import { ProceduralAudio } from '../../src/audio/sfx';
import { encodeReplayShareCode, decodeReplayShareInput } from '../../src/meta/replayCode';
import {
  decodeCustomChallengeCode,
  encodeCustomChallengeCode,
  normalizeCustomChallengeConfig,
} from '../../src/meta/customChallenge';
import {
  MAX_CUSTOM_SHARE_LINK_CODE_LEN,
  MAX_REPLAY_SHARE_LINK_CODE_LEN,
  buildCustomShareUrl,
  buildReplayShareUrl,
  extractCustomCodeInput,
  extractReplayShareInput,
  parseShareDeepLink,
  stripShareParamsFromUrl,
} from '../../src/meta/shareLink';
import { renderCustomModalBody } from '../../src/ui/customModal';

describe('M16-1: Deep-link share URLs (?replay= & ?custom=)', () => {
  it('builds and parses real RL2 replay share URLs while stripping bench/stale params', () => {
    const sim = new RunelineSim(20261202, {
      enableDraft: false,
      enableRewards: false,
      waveSet: 'm0',
      starterHeroes: ['jinge', 'chizhu', 'linyan'],
    });
    sim.issueCommand({ type: 'start_wave' });
    sim.step(TICK_RATE * 3);
    const replay = sim.exportReplay();
    const expectedHash = sim.getStateHash();
    const code = encodeReplayShareCode(replay, expectedHash);

    const built = buildReplayShareUrl('https://runeline.game/play/?bench=400&utm=test#old', code);
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const parsedUrl = new URL(built.url);
    expect(parsedUrl.searchParams.get('bench')).toBeNull();
    expect(parsedUrl.searchParams.get('utm')).toBe('test');
    expect(parsedUrl.searchParams.get('replay')).toBe(code);

    const target = parseShareDeepLink(parsedUrl.search, parsedUrl.hash);
    expect(target).toEqual({ kind: 'replay', code, fromHash: false });

    // Extracted back from pasted full URL and verified identically
    const extracted = extractReplayShareInput(`  ${built.url}  `);
    expect(extracted).toBe(code);
    const decoded = decodeReplayShareInput(extracted);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.bundle.stateHash).toBe(expectedHash);
      expect(RunelineSim.verifyReplay(decoded.bundle.replay).stateHash).toBe(expectedHash);
    }

    // stripShareParamsFromUrl cleans only replay/custom and keeps utm=test
    const cleaned = stripShareParamsFromUrl(built.url);
    expect(cleaned).toBe('https://runeline.game/play/?utm=test');
    expect(stripShareParamsFromUrl(cleaned!)).toBeNull();
  });

  it('uses hash fragment #replay= for very long RL2 codes (>1800 chars) and round-trips losslessly', () => {
    const longCode = `RL2-${'A'.repeat(2100)}`;
    const built = buildReplayShareUrl('https://runeline.game/', longCode);
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const url = new URL(built.url);
    expect(url.search).toBe('');
    expect(url.hash.startsWith('#replay=')).toBe(true);

    const target = parseShareDeepLink(url.search, url.hash);
    expect(target).toEqual({ kind: 'replay', code: longCode, fromHash: true });
    expect(extractReplayShareInput(built.url)).toBe(longCode);
    expect(stripShareParamsFromUrl(built.url)).toBe('https://runeline.game/');
  });

  it('builds, parses, and extracts RLC custom challenge share URLs and renders the copy link CTA', () => {
    const cfg = normalizeCustomChallengeConfig({
      seed: 778899,
      mapId: 'ink_spiral',
      difficulty: 'ink_tribulation',
      mutators: ['mut_resonance_surge', 'mut_iron_vanguard'],
    });
    const code = encodeCustomChallengeCode(cfg);

    const built = buildCustomShareUrl('http://127.0.0.1:16777/?replay=old&metaBench=1', code);
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const url = new URL(built.url);
    expect(url.searchParams.get('replay')).toBeNull();
    expect(url.searchParams.get('metaBench')).toBeNull();
    expect(url.searchParams.get('custom')).toBe(code);

    const target = parseShareDeepLink(url.search, url.hash);
    expect(target).toEqual({ kind: 'custom', code, fromHash: false });
    expect(extractCustomCodeInput(built.url)).toBe(code);
    expect(extractCustomCodeInput(`?custom=${code}`)).toBe(code);

    const decoded = decodeCustomChallengeCode(extractCustomCodeInput(built.url));
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.config).toEqual(cfg);
    }

    const cleaned = stripShareParamsFromUrl(built.url);
    expect(cleaned).toBe('http://127.0.0.1:16777/');

    const html = renderCustomModalBody({
      open: true,
      draftConfig: cfg,
      statusMessage: '',
    });
    expect(html).toContain('data-action="custom-copy-link"');
    expect(html).toContain('🔗 复制链接');
  });

  it('enforces protocol safety, payload length limits, and passthrough for non-URL inputs', () => {
    // Reject non-http(s) base URLs and invalid prefixes
    expect(buildReplayShareUrl('javascript:alert(1)', 'RL2-abc').ok).toBe(false);
    expect(buildReplayShareUrl('file:///D:/index.html', 'RL2-abc').ok).toBe(false);
    expect(buildReplayShareUrl('https://runeline.game/', 'NOT-A-CODE').ok).toBe(false);
    expect(buildCustomShareUrl('https://runeline.game/', 'RL2-wrong').ok).toBe(false);

    // Reject over-length tokens silently in parseShareDeepLink
    const hugeReplay = `RL2-${'x'.repeat(MAX_REPLAY_SHARE_LINK_CODE_LEN + 5)}`;
    expect(parseShareDeepLink(`?replay=${hugeReplay}`)).toBeNull();
    const hugeCustom = `RLC-${'x'.repeat(MAX_CUSTOM_SHARE_LINK_CODE_LEN + 5)}`;
    expect(parseShareDeepLink(`?custom=${hugeCustom}`)).toBeNull();

    // Raw codes and JSON pass through extractors untouched
    expect(extractReplayShareInput('{"seed":1}')).toBe('{"seed":1}');
    expect(extractCustomCodeInput('RLC-A1-B2')).toBe('RLC-A1-B2');
  });

  it('keeps ProceduralAudio.playEvents silent without instantiating AudioContext before user unlock (autoplay-safe deep-link boot)', () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    let ctorCalls = 0;
    (globalThis as { window?: unknown }).window = {
      AudioContext: class FakeAudioContext {
        state = 'suspended';
        currentTime = 0;
        constructor() {
          ctorCalls += 1;
        }
      },
    };
    try {
      const audio = new ProceduralAudio();
      audio.playEvents([
        { type: 'wave_started', tick: 1, wave: 1, totalWaves: 5, name: '山径初墨' },
        {
          type: 'attack',
          tick: 2,
          heroId: 'jinge',
          slotIndex: 0,
          targetId: 1,
          x: 100,
          y: 100,
          targetX: 200,
          targetY: 120,
          color: 'gold',
        },
      ]);
      expect(ctorCalls).toBe(0);
      expect(audio.getContext()).toBeNull();
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }
  });
});
