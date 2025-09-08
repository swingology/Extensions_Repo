interface AutoCloseSettings {
  enabled: boolean;
  closeOnSingleSave: boolean;
  closeOnMultiSave: boolean;
  protectPinnedTabs: boolean;
  protectActiveTab: boolean;
  confirmBeforeClosing: boolean;
  keepExtensionOpenAfterMultiSave: boolean; // Keep extension popup open after multi-tab saves
  excludePatterns: string[]; // URLs patterns to never close
}

interface TabCloseResult {
  closed: boolean;
  reason?: string;
  tabId: number;
}

const DEFAULT_SETTINGS: AutoCloseSettings = {
  enabled: true,
  closeOnSingleSave: true,
  closeOnMultiSave: true,
  protectPinnedTabs: true,
  protectActiveTab: true,
  confirmBeforeClosing: false,
  keepExtensionOpenAfterMultiSave: false, // Default to current behavior (close extension)
  excludePatterns: [
    'chrome://*',
    'chrome-extension://*',
    'about:*',
    'moz-extension://*'
  ]
};

const AUTO_CLOSE_SETTINGS_KEY = 'auto-close-settings';

export class TabAutoCloseManager {
  private static settings: AutoCloseSettings | null = null;

  /**
   * Get auto-close settings
   */
  static async getSettings(): Promise<AutoCloseSettings> {
    if (this.settings) {
      return this.settings;
    }

    try {
      const result = await chrome.storage.local.get(AUTO_CLOSE_SETTINGS_KEY);
      const savedSettings = result[AUTO_CLOSE_SETTINGS_KEY] || {};
      this.settings = { ...DEFAULT_SETTINGS, ...savedSettings } as AutoCloseSettings;
      return this.settings;
    } catch (error) {
      console.error('Failed to load auto-close settings:', error);
      this.settings = DEFAULT_SETTINGS;
      return this.settings;
    }
  }

  /**
   * Update auto-close settings
   */
  static async updateSettings(newSettings: Partial<AutoCloseSettings>): Promise<void> {
    try {
      const currentSettings = await this.getSettings();
      this.settings = { ...currentSettings, ...newSettings };
      await chrome.storage.local.set({ [AUTO_CLOSE_SETTINGS_KEY]: this.settings });
    } catch (error) {
      console.error('Failed to save auto-close settings:', error);
    }
  }

  /**
   * Check if a tab should be protected from closing
   */
  private static async shouldProtectTab(tab: chrome.tabs.Tab, settings: AutoCloseSettings): Promise<boolean> {
    // Check if URL matches exclude patterns
    if (tab.url) {
      for (const pattern of settings.excludePatterns) {
        if (this.matchesPattern(tab.url, pattern)) {
          return true;
        }
      }
    }

    // Protect pinned tabs if setting is enabled
    if (settings.protectPinnedTabs && tab.pinned) {
      return true;
    }

    // Protect active tab if setting is enabled
    if (settings.protectActiveTab && tab.active) {
      return true;
    }

    // Don't close the extension's own popup/pages
    if (tab.url?.includes('chrome-extension://') && tab.url.includes(chrome.runtime.id)) {
      return true;
    }

    // Don't close if it's the last tab in the window
    try {
      const windowTabs = await chrome.tabs.query({ windowId: tab.windowId });
      if (windowTabs.length <= 1) {
        return true;
      }
    } catch (error) {
      console.warn('Failed to check window tabs:', error);
      return true; // Err on the side of caution
    }

    return false;
  }

  /**
   * Simple pattern matching for URLs
   */
  private static matchesPattern(url: string, pattern: string): boolean {
    // Convert pattern to regex
    const regexPattern = pattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&') // Escape special regex chars
      .replace(/\*/g, '.*'); // Replace * with .*
    
    const regex = new RegExp(`^${regexPattern}$`, 'i');
    return regex.test(url);
  }

  /**
   * Close a tab if it's safe to do so
   */
  static async closeSavedTab(tabId: number, isSingleSave = false): Promise<TabCloseResult> {
    try {
      const settings = await this.getSettings();
      
      // Check if auto-close is disabled globally
      if (!settings.enabled) {
        return { closed: false, reason: 'Auto-close disabled', tabId };
      }

      // Check if auto-close is disabled for this save type
      if (isSingleSave && !settings.closeOnSingleSave) {
        return { closed: false, reason: 'Single save auto-close disabled', tabId };
      }

      if (!isSingleSave && !settings.closeOnMultiSave) {
        return { closed: false, reason: 'Multi save auto-close disabled', tabId };
      }

      // Get tab info
      const tab = await chrome.tabs.get(tabId);
      
      // Check if tab should be protected
      const shouldProtect = await this.shouldProtectTab(tab, settings);
      if (shouldProtect) {
        return { closed: false, reason: 'Tab protected from closing', tabId };
      }

      // Optional confirmation (for now, we'll skip this in the background)
      // In a real implementation, you might want to show a notification

      // Close the tab
      await chrome.tabs.remove(tabId);
      
      return { closed: true, tabId };
    } catch (error) {
      console.error('Failed to close tab:', error);
      return { 
        closed: false, 
        reason: `Error: ${(error as Error).message}`, 
        tabId 
      };
    }
  }

  /**
   * Close multiple tabs after successful saves
   */
  static async closeMultipleSavedTabs(tabIds: number[]): Promise<TabCloseResult[]> {
    const results: TabCloseResult[] = [];
    
    // Process tabs with small delays to avoid overwhelming the browser
    for (const tabId of tabIds) {
      const result = await this.closeSavedTab(tabId, false);
      results.push(result);
      
      // Small delay between closes to prevent issues
      if (tabIds.length > 1) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }
    
    return results;
  }

  /**
   * Get statistics about what would be closed (for UI display)
   */
  static async getClosePreview(tabIds: number[]): Promise<{
    willClose: number;
    willProtect: number;
    protectedReasons: Record<string, number>;
  }> {
    const settings = await this.getSettings();
    let willClose = 0;
    let willProtect = 0;
    const protectedReasons: Record<string, number> = {};

    if (!settings.enabled) {
      return {
        willClose: 0,
        willProtect: tabIds.length,
        protectedReasons: { 'Auto-close disabled': tabIds.length }
      };
    }

    for (const tabId of tabIds) {
      try {
        const tab = await chrome.tabs.get(tabId);
        const shouldProtect = await this.shouldProtectTab(tab, settings);
        
        if (shouldProtect) {
          willProtect++;
          // Determine the specific reason
          if (tab.pinned && settings.protectPinnedTabs) {
            protectedReasons['Pinned tabs'] = (protectedReasons['Pinned tabs'] || 0) + 1;
          } else if (tab.active && settings.protectActiveTab) {
            protectedReasons['Active tab'] = (protectedReasons['Active tab'] || 0) + 1;
          } else {
            protectedReasons['Protected URL'] = (protectedReasons['Protected URL'] || 0) + 1;
          }
        } else {
          willClose++;
        }
      } catch {
        willProtect++;
        protectedReasons['Error accessing tab'] = (protectedReasons['Error accessing tab'] || 0) + 1;
      }
    }

    return { willClose, willProtect, protectedReasons };
  }

  /**
   * Reset settings to defaults
   */
  static async resetToDefaults(): Promise<void> {
    this.settings = { ...DEFAULT_SETTINGS };
    await chrome.storage.local.set({ [AUTO_CLOSE_SETTINGS_KEY]: this.settings });
  }
}

// Export types for use in UI components
export type { AutoCloseSettings, TabCloseResult };