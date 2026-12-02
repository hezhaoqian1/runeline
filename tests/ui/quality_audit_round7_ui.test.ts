import { describe, expect, it } from 'vitest';
import { isTextEntryElement } from '../../src/ui/hotkeyCheatsheet';
import { resolveWeeklyRuleStripLabel, shouldShowWelcomeModal } from '../../src/ui/hud';

describe('M16-2B: Round-7 Audit Batch 2 UI/Keyboard Helpers', () => {
  it('P1-2: hides Welcome modal underneath Cheatsheet (?) and all other top-level modals', () => {
    const base = {
      hasReplay: false,
      welcomeOpen: true,
      phase: 'draft' as const,
      settingsOpen: false,
      metaOpen: false,
      cheatsheetOpen: false,
      customOpen: false,
      puzzleOpen: false,
    };

    expect(shouldShowWelcomeModal(base)).toBe(true);
    expect(shouldShowWelcomeModal({ ...base, cheatsheetOpen: true })).toBe(false);
    expect(shouldShowWelcomeModal({ ...base, settingsOpen: true })).toBe(false);
    expect(shouldShowWelcomeModal({ ...base, metaOpen: true })).toBe(false);
    expect(shouldShowWelcomeModal({ ...base, customOpen: true })).toBe(false);
    expect(shouldShowWelcomeModal({ ...base, puzzleOpen: true })).toBe(false);
    expect(shouldShowWelcomeModal({ ...base, hasReplay: true })).toBe(false);
    expect(shouldShowWelcomeModal({ ...base, phase: 'prep' })).toBe(false);
  });

  it('P2-5: does not treat range sliders or checkboxes as text-entry inputs blocking ?', () => {
    // Non-text controls must NOT block `?`
    expect(isTextEntryElement(null)).toBe(false);
    expect(isTextEntryElement({ tagName: 'INPUT', type: 'range' } as unknown as EventTarget)).toBe(false);
    expect(isTextEntryElement({ tagName: 'INPUT', type: 'checkbox' } as unknown as EventTarget)).toBe(false);
    expect(isTextEntryElement({ tagName: 'INPUT', type: 'radio' } as unknown as EventTarget)).toBe(false);
    expect(isTextEntryElement({ tagName: 'INPUT', type: 'button' } as unknown as EventTarget)).toBe(false);
    expect(isTextEntryElement({ tagName: 'INPUT', type: 'file' } as unknown as EventTarget)).toBe(false);
    expect(isTextEntryElement({ tagName: 'BUTTON' } as unknown as EventTarget)).toBe(false);
    expect(isTextEntryElement({ tagName: 'DIV', isContentEditable: false } as unknown as EventTarget)).toBe(false);

    // Genuine text-entry controls MUST keep blocking `?`
    expect(isTextEntryElement({ tagName: 'INPUT', type: 'text' } as unknown as EventTarget)).toBe(true);
    expect(isTextEntryElement({ tagName: 'INPUT', type: 'search' } as unknown as EventTarget)).toBe(true);
    expect(isTextEntryElement({ tagName: 'INPUT', type: 'number' } as unknown as EventTarget)).toBe(true);
    expect(isTextEntryElement({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true);
    expect(isTextEntryElement({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(isTextEntryElement({ tagName: 'SELECT' } as unknown as EventTarget)).toBe(true);
    expect(isTextEntryElement({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)).toBe(true);
  });

  it('P2-8: distinguishes Custom Challenge replays (奇局规则) from Weekly Challenge replays (周赛规则)', () => {
    // Live runs
    expect(
      resolveWeeklyRuleStripLabel({
        isReplay: false,
        isCustomMode: true,
        runMode: 'standard',
        activeRunWeeklyKey: '2026-W49',
        difficulty: 'normal',
        mutatorCount: 2,
        replayLabel: null,
      }),
    ).toBe('奇局规则');

    expect(
      resolveWeeklyRuleStripLabel({
        isReplay: false,
        isCustomMode: false,
        runMode: 'weekly',
        activeRunWeeklyKey: '2026-W49',
        difficulty: 'normal',
        mutatorCount: 2,
        replayLabel: null,
      }),
    ).toBe('周赛 W49');

    // Replays: custom via difficulty / mutator count / label
    expect(
      resolveWeeklyRuleStripLabel({
        isReplay: true,
        isCustomMode: false,
        runMode: 'standard',
        activeRunWeeklyKey: '2026-W49',
        difficulty: 'ink_tribulation',
        mutatorCount: 2,
        replayLabel: '导入回放',
      }),
    ).toBe('奇局规则');

    expect(
      resolveWeeklyRuleStripLabel({
        isReplay: true,
        isCustomMode: false,
        runMode: 'standard',
        activeRunWeeklyKey: '2026-W49',
        difficulty: 'normal',
        mutatorCount: 3,
        replayLabel: '导入回放',
      }),
    ).toBe('奇局规则');

    expect(
      resolveWeeklyRuleStripLabel({
        isReplay: true,
        isCustomMode: false,
        runMode: 'standard',
        activeRunWeeklyKey: '2026-W49',
        difficulty: 'normal',
        mutatorCount: 1,
        replayLabel: '导入回放',
      }),
    ).toBe('奇局规则');

    expect(
      resolveWeeklyRuleStripLabel({
        isReplay: true,
        isCustomMode: false,
        runMode: 'standard',
        activeRunWeeklyKey: '2026-W49',
        difficulty: 'normal',
        mutatorCount: 2,
        replayLabel: '奇局回放 #7788',
      }),
    ).toBe('奇局规则');

    // Genuine weekly replay (normal + 2 mutators + non-custom label)
    expect(
      resolveWeeklyRuleStripLabel({
        isReplay: true,
        isCustomMode: false,
        runMode: 'standard',
        activeRunWeeklyKey: '2026-W49',
        difficulty: 'normal',
        mutatorCount: 2,
        replayLabel: '周赛 2026-W49',
      }),
    ).toBe('周赛规则');
  });
});
