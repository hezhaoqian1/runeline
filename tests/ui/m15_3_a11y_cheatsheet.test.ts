import { describe, expect, it } from 'vitest';
import { getTerrainBonus } from '../../src/sim';
import {
  DEFAULT_KEYBINDINGS,
  SETTINGS_STORAGE_KEY,
  SettingsStore,
  defaultSettings,
} from '../../src/meta/settings';
import { MetaProgressStore } from '../../src/meta/storage';
import {
  SAVE_BACKUP_FORMAT,
  computeSaveBackupChecksum,
  exportSaveBackupJson,
  importSaveBackupAtomic,
  validateAndParseSaveBackup,
} from '../../src/meta/backup';
import {
  COLOR_SYMBOL_LEGEND,
  TERRAIN_SYMBOL_LEGEND,
  renderHotkeyCheatsheetBody,
} from '../../src/ui/hotkeyCheatsheet';
import { renderSettingsModalBody } from '../../src/ui/settingsModal';
import type { StorageLike } from '../../src/ui/onboarding';

class MemoryStorage implements StorageLike {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

describe('M15-3: Hotkey cheatsheet overlay & high-contrast shape symbols', () => {
  it('persists highContrastSymbols in SettingsStore and upgrades legacy v1 settings losslessly', () => {
    const storage = new MemoryStorage();
    const store = new SettingsStore(storage);
    expect(store.get().highContrastSymbols).toBe(false);

    store.setHighContrastSymbols(true);
    expect(store.get().highContrastSymbols).toBe(true);

    const reloaded = new SettingsStore(storage);
    expect(reloaded.get().highContrastSymbols).toBe(true);

    reloaded.resetAll();
    expect(reloaded.get().highContrastSymbols).toBe(false);

    // Simulate a legacy pre-M15-3 settings JSON that lacks highContrastSymbols
    const legacyStorage = new MemoryStorage();
    const legacyObj: Record<string, unknown> = { ...defaultSettings(), sfxVolume: 65, quality: 'medium' };
    delete legacyObj.highContrastSymbols;
    legacyStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(legacyObj));

    const migrated = new SettingsStore(legacyStorage);
    expect(migrated.get().sfxVolume).toBe(65);
    expect(migrated.get().quality).toBe('medium');
    expect(migrated.get().highContrastSymbols).toBe(false);
  });

  it('keeps full save backup validation backward-compatible with pre-M15-3 backups and rejects invalid types', () => {
    const metaStore = new MetaProgressStore(new MemoryStorage());
    const settingsStore = new SettingsStore(new MemoryStorage());
    settingsStore.setHighContrastSymbols(true);

    // 1. New backup round-trip preserves highContrastSymbols: true
    const exported = exportSaveBackupJson(metaStore.getData(), settingsStore.get(), 1700000000000);
    const parsedNew = validateAndParseSaveBackup(exported);
    expect(parsedNew.ok).toBe(true);
    if (parsedNew.ok) {
      expect(parsedNew.backup.settings.highContrastSymbols).toBe(true);
    }

    const targetMeta = new MetaProgressStore(new MemoryStorage());
    const targetSettings = new SettingsStore(new MemoryStorage());
    expect(targetSettings.get().highContrastSymbols).toBe(false);
    const importNew = importSaveBackupAtomic(exported, targetMeta, targetSettings);
    expect(importNew.ok).toBe(true);
    expect(targetSettings.get().highContrastSymbols).toBe(true);

    // 2. Legacy pre-M15-3 backup without highContrastSymbols imports cleanly as false
    const legacySettings: Record<string, unknown> = { ...defaultSettings(), sfxVolume: 50 };
    delete legacySettings.highContrastSymbols;
    const legacyMeta = metaStore.getData();
    const legacyBackup = JSON.stringify({
      format: SAVE_BACKUP_FORMAT,
      version: 1,
      exportedAt: 1700000001000,
      checksum: computeSaveBackupChecksum(legacyMeta, legacySettings),
      meta: legacyMeta,
      settings: legacySettings,
    });
    const importLegacy = importSaveBackupAtomic(legacyBackup, targetMeta, targetSettings);
    expect(importLegacy.ok).toBe(true);
    expect(targetSettings.get().highContrastSymbols).toBe(false);
    expect(targetSettings.get().sfxVolume).toBe(50);

    // 3. Corrupted non-boolean highContrastSymbols is strictly rejected without mutating live store
    targetSettings.setHighContrastSymbols(true);
    const badSettings = { ...defaultSettings(), highContrastSymbols: 'yes' };
    const badBackup = JSON.stringify({
      format: SAVE_BACKUP_FORMAT,
      version: 1,
      exportedAt: 1700000002000,
      checksum: computeSaveBackupChecksum(legacyMeta, badSettings),
      meta: legacyMeta,
      settings: badSettings,
    });
    const importBad = importSaveBackupAtomic(badBackup, targetMeta, targetSettings);
    expect(importBad.ok).toBe(false);
    expect(targetSettings.get().highContrastSymbols).toBe(true);
  });

  it('renders live-synced custom keybindings, replay mode hint, and color/terrain symbol legends', () => {
    expect(COLOR_SYMBOL_LEGEND.map((x) => x.symbol)).toEqual(['◆', '▲', '●']);
    expect(COLOR_SYMBOL_LEGEND[0]!.detail).toContain('霜 / 星 / 影');
    expect(COLOR_SYMBOL_LEGEND[1]!.detail).toContain('锋 / 盾');
    expect(COLOR_SYMBOL_LEGEND[2]!.detail).toContain('焰');
    expect(TERRAIN_SYMBOL_LEGEND.map((x) => x.symbol)).toEqual(['△', '◇', '○']);
    expect(TERRAIN_SYMBOL_LEGEND[0]!.detail).toBe(getTerrainBonus('highland').desc);
    expect(TERRAIN_SYMBOL_LEGEND[1]!.detail).toBe(getTerrainBonus('choke').desc);
    expect(TERRAIN_SYMBOL_LEGEND[2]!.detail).toBe(getTerrainBonus('spring').desc);

    const customBindings = {
      ...DEFAULT_KEYBINDINGS,
      startWave: 'Enter',
      toggleSpeed: 'KeyV',
      slot1: 'KeyA',
      slot8: 'KeyK',
      reward1: 'Digit7',
      rerollReward: 'KeyT',
    };

    const html = renderHotkeyCheatsheetBody({
      open: true,
      keybindings: customBindings,
      highContrastSymbols: true,
      inReplay: false,
    });

    expect(html).toContain('回车');
    expect(html).toContain('>V<');
    expect(html).toContain('>A<');
    expect(html).toContain('>K<');
    expect(html).toContain('>7<');
    expect(html).toContain('>T<');
    expect(html).toContain('高对比符号：开 ✓');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('◆');
    expect(html).toContain('▲');
    expect(html).toContain('●');
    expect(html).toContain('△ 高台');
    expect(html).toContain('◇ 隘口');
    expect(html).toContain('○ 泉眼');
    expect(html).toContain('自动暂停');

    const replayHtml = renderHotkeyCheatsheetBody({
      open: true,
      keybindings: DEFAULT_KEYBINDINGS,
      highContrastSymbols: false,
      inReplay: true,
    });
    expect(replayHtml).toContain('回放观战模式');
    expect(replayHtml).toContain('高对比符号：关');
    expect(replayHtml).toContain('aria-pressed="false"');
  });

  it('renders the high-contrast symbols toggle accurately in SettingsModal', () => {
    const offHtml = renderSettingsModalBody({
      open: true,
      settings: defaultSettings(),
      capturingAction: null,
      statusMessage: '',
    });
    expect(offHtml).toContain('data-action="settings-toggle-a11y"');
    expect(offHtml).toContain('高对比符号 (◆▲●)：关');

    const onHtml = renderSettingsModalBody({
      open: true,
      settings: { ...defaultSettings(), highContrastSymbols: true },
      capturingAction: null,
      statusMessage: '',
    });
    expect(onHtml).toContain('高对比符号 (◆▲●)：开');
    expect(onHtml).toContain('data-action="settings-toggle-a11y" aria-pressed="true"');
  });

  it('M18-14: renders dedicated settings-main / keybinds / backup sections for clean responsive layout', () => {
    const html = renderSettingsModalBody({
      open: true,
      settings: defaultSettings(),
      capturingAction: null,
      statusMessage: '',
      backupSummary: { totalRuns: 12, codexDiscovered: 45, codexTotal: 101, achievementsUnlocked: 10 },
    });
    expect(html).toContain('class="settings-section settings-main-section"');
    expect(html).toContain('class="settings-section settings-keybinds-section"');
    expect(html).toContain('class="settings-section settings-backup-section"');
    expect(html).toContain('12 局 · 图鉴 45/101');
  });
});
