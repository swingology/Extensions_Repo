export interface CachedTab {
  id: number;
  url: string;
  title: string;
  favIconUrl?: string;
  windowId: number;
  lastUpdated: number;
  pinned: boolean;
  active: boolean;
  index: number;
}

export interface TabCacheData {
  tabs: CachedTab[];
  lastSync: number;
  windowInfo: Record<number, {
    focused: boolean;
    type: string;
    incognito: boolean;
  }>;
}

const TAB_CACHE_KEY = 'tab-cache';
const MAX_CACHE_AGE = 24 * 60 * 60 * 1000; // 24 hours

export class TabCacheManager {
  /**
   * Cache all tabs from all windows
   */
  static async cacheAllTabs(): Promise<void> {
    try {
      const windows = await chrome.windows.getAll({ populate: true });
      const cachedTabs: CachedTab[] = [];
      const windowInfo: TabCacheData['windowInfo'] = {};

      for (const window of windows) {
        windowInfo[window.id!] = {
          focused: window.focused || false,
          type: window.type || 'normal',
          incognito: window.incognito || false,
        };

        if (window.tabs) {
          for (const tab of window.tabs) {
            if (tab.url && tab.id && !tab.url.startsWith('chrome://') && !tab.url.startsWith('chrome-extension://')) {
              cachedTabs.push({
                id: tab.id,
                url: tab.url,
                title: tab.title || tab.url,
                favIconUrl: tab.favIconUrl,
                windowId: window.id!,
                lastUpdated: Date.now(),
                pinned: tab.pinned || false,
                active: tab.active || false,
                index: tab.index || 0,
              });
            }
          }
        }
      }

      const cacheData: TabCacheData = {
        tabs: cachedTabs,
        lastSync: Date.now(),
        windowInfo,
      };

      await chrome.storage.local.set({ [TAB_CACHE_KEY]: cacheData });
    } catch (error) {
      console.error('Failed to cache tabs:', error);
    }
  }

  /**
   * Get cached tabs
   */
  static async getCachedTabs(): Promise<TabCacheData | null> {
    try {
      const result = await chrome.storage.local.get(TAB_CACHE_KEY);
      const cacheData = result[TAB_CACHE_KEY] as TabCacheData | undefined;
      
      if (!cacheData) {
        return null;
      }

      // Check if cache is too old
      if (Date.now() - cacheData.lastSync > MAX_CACHE_AGE) {
        await this.clearCache();
        return null;
      }

      return cacheData;
    } catch (error) {
      console.error('Failed to get cached tabs:', error);
      return null;
    }
  }

  /**
   * Get tabs for a specific window
   */
  static async getCachedTabsForWindow(windowId: number): Promise<CachedTab[]> {
    const cacheData = await this.getCachedTabs();
    if (!cacheData) {
      return [];
    }
    return cacheData.tabs.filter(tab => tab.windowId === windowId);
  }

  /**
   * Get tabs from current window, falling back to cache if needed
   */
  static async getCurrentWindowTabs(): Promise<CachedTab[]> {
    try {
      // Try to get live tabs first
      const currentWindow = await chrome.windows.getCurrent();
      const liveTabs = await chrome.tabs.query({ windowId: currentWindow.id });
      
      const tabs: CachedTab[] = liveTabs
        .filter(tab => tab.url && !tab.url.startsWith('chrome://') && !tab.url.startsWith('chrome-extension://'))
        .map(tab => ({
          id: tab.id!,
          url: tab.url!,
          title: tab.title || tab.url!,
          favIconUrl: tab.favIconUrl,
          windowId: currentWindow.id!,
          lastUpdated: Date.now(),
          pinned: tab.pinned || false,
          active: tab.active || false,
          index: tab.index || 0,
        }));

      return tabs;
    } catch (error) {
      console.error('Failed to get live tabs, falling back to cache:', error);
      
      // Fallback to cached tabs for current window
      const currentWindow = await chrome.windows.getCurrent();
      return await this.getCachedTabsForWindow(currentWindow.id!);
    }
  }

  /**
   * Add or update a specific tab in cache
   */
  static async updateCachedTab(tab: chrome.tabs.Tab): Promise<void> {
    if (!tab.url || !tab.id || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
      return;
    }

    try {
      const cacheData = await this.getCachedTabs() || {
        tabs: [],
        lastSync: Date.now(),
        windowInfo: {},
      };

      const cachedTab: CachedTab = {
        id: tab.id,
        url: tab.url,
        title: tab.title || tab.url,
        favIconUrl: tab.favIconUrl,
        windowId: tab.windowId || 0,
        lastUpdated: Date.now(),
        pinned: tab.pinned || false,
        active: tab.active || false,
        index: tab.index || 0,
      };

      // Remove existing tab with same ID and add updated one
      cacheData.tabs = cacheData.tabs.filter(t => t.id !== tab.id);
      cacheData.tabs.push(cachedTab);
      cacheData.lastSync = Date.now();

      await chrome.storage.local.set({ [TAB_CACHE_KEY]: cacheData });
    } catch (error) {
      console.error('Failed to update cached tab:', error);
    }
  }

  /**
   * Remove a tab from cache
   */
  static async removeCachedTab(tabId: number): Promise<void> {
    try {
      const cacheData = await this.getCachedTabs();
      if (!cacheData) {
        return;
      }

      cacheData.tabs = cacheData.tabs.filter(tab => tab.id !== tabId);
      cacheData.lastSync = Date.now();

      await chrome.storage.local.set({ [TAB_CACHE_KEY]: cacheData });
    } catch (error) {
      console.error('Failed to remove cached tab:', error);
    }
  }

  /**
   * Clear all cached tabs
   */
  static async clearCache(): Promise<void> {
    try {
      await chrome.storage.local.remove(TAB_CACHE_KEY);
    } catch (error) {
      console.error('Failed to clear tab cache:', error);
    }
  }

  /**
   * Get cache statistics
   */
  static async getCacheStats(): Promise<{
    totalTabs: number;
    totalWindows: number;
    lastSync: Date | null;
    cacheSize: number;
  }> {
    try {
      const cacheData = await this.getCachedTabs();
      if (!cacheData) {
        return {
          totalTabs: 0,
          totalWindows: 0,
          lastSync: null,
          cacheSize: 0,
        };
      }

      const cacheSize = new Blob([JSON.stringify(cacheData)]).size;
      
      return {
        totalTabs: cacheData.tabs.length,
        totalWindows: Object.keys(cacheData.windowInfo).length,
        lastSync: new Date(cacheData.lastSync),
        cacheSize,
      };
    } catch (error) {
      console.error('Failed to get cache stats:', error);
      return {
        totalTabs: 0,
        totalWindows: 0,
        lastSync: null,
        cacheSize: 0,
      };
    }
  }

  /**
   * Search cached tabs
   */
  static async searchCachedTabs(query: string): Promise<CachedTab[]> {
    const cacheData = await this.getCachedTabs();
    if (!cacheData || !query.trim()) {
      return [];
    }

    const lowercaseQuery = query.toLowerCase();
    return cacheData.tabs.filter(tab => 
      tab.title.toLowerCase().includes(lowercaseQuery) ||
      tab.url.toLowerCase().includes(lowercaseQuery)
    );
  }
}