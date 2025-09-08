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

interface CacheOperation {
  type: 'update' | 'remove' | 'batch_update';
  data?: CachedTab | CachedTab[] | number;
  timestamp: number;
  resolve: () => void;
  reject: (reason?: unknown) => void;
}

const TAB_CACHE_KEY = 'tab-cache';
const MAX_CACHE_AGE = 24 * 60 * 60 * 1000; // 24 hours
const BATCH_SIZE = 50; // Process operations in batches
const BATCH_DELAY = 100; // Delay between batches (ms)
const QUEUE_PROCESS_INTERVAL = 50; // Process queue every 50ms

export class AsyncTabCacheManager {
  private static instance: AsyncTabCacheManager | null = null;
  private operationQueue: CacheOperation[] = [];
  private isProcessing = false;
  private cache: TabCacheData | null = null;
  private cacheLoadPromise: Promise<TabCacheData | null> | null = null;
  private queueProcessor: NodeJS.Timeout | null = null;

  private constructor() {
    this.startQueueProcessor();
  }

  static getInstance(): AsyncTabCacheManager {
    if (!this.instance) {
      this.instance = new AsyncTabCacheManager();
    }
    return this.instance;
  }

  /**
   * Start the queue processor that handles operations asynchronously
   */
  private startQueueProcessor(): void {
    if (this.queueProcessor) return;
    
    this.queueProcessor = setInterval(async () => {
      if (!this.isProcessing && this.operationQueue.length > 0) {
        await this.processQueue();
      }
    }, QUEUE_PROCESS_INTERVAL);
  }

  /**
   * Process queued operations in batches
   */
  private async processQueue(): Promise<void> {
    if (this.isProcessing || this.operationQueue.length === 0) return;
    
    this.isProcessing = true;
    
    try {
      const batch = this.operationQueue.splice(0, BATCH_SIZE);
      await this.processBatch(batch);
      
      // Add small delay between batches to prevent blocking
      if (this.operationQueue.length > 0) {
        setTimeout(() => {
          this.isProcessing = false;
        }, BATCH_DELAY);
      } else {
        this.isProcessing = false;
      }
    } catch (error) {
      this.isProcessing = false;
      console.error('Error processing cache queue:', error);
    }
  }

  /**
   * Process a batch of operations
   */
  private async processBatch(batch: CacheOperation[]): Promise<void> {
    // Group operations by type for efficient processing
    const updates: CachedTab[] = [];
    const removes: number[] = [];
    const promises: (() => void)[] = [];
    
    for (const operation of batch) {
      try {
        switch (operation.type) {
          case 'update':
            if (operation.data && typeof operation.data === 'object' && 'id' in operation.data) {
              updates.push(operation.data as CachedTab);
            }
            promises.push(operation.resolve);
            break;
            
          case 'remove':
            if (typeof operation.data === 'number') {
              removes.push(operation.data);
            }
            promises.push(operation.resolve);
            break;
            
          case 'batch_update':
            if (Array.isArray(operation.data)) {
              updates.push(...operation.data);
            }
            promises.push(operation.resolve);
            break;
        }
      } catch (error) {
        operation.reject(error);
      }
    }

    // Apply all operations in a single cache update
    if (updates.length > 0 || removes.length > 0) {
      await this.applyBatchOperations(updates, removes);
    }

    // Resolve all promises
    promises.forEach(resolve => resolve());
  }

  /**
   * Apply batch operations to cache
   */
  private async applyBatchOperations(updates: CachedTab[], removes: number[]): Promise<void> {
    const cacheData = await this.ensureCache();
    
    // Remove tabs
    if (removes.length > 0) {
      cacheData.tabs = cacheData.tabs.filter(tab => !removes.includes(tab.id));
    }
    
    // Update/add tabs
    for (const update of updates) {
      const existingIndex = cacheData.tabs.findIndex(tab => tab.id === update.id);
      if (existingIndex >= 0) {
        cacheData.tabs[existingIndex] = update;
      } else {
        cacheData.tabs.push(update);
      }
    }
    
    cacheData.lastSync = Date.now();
    await this.saveCache(cacheData);
  }

  /**
   * Ensure cache is loaded
   */
  private async ensureCache(): Promise<TabCacheData> {
    if (this.cache) {
      return this.cache;
    }
    
    if (this.cacheLoadPromise) {
      const loaded = await this.cacheLoadPromise;
      return loaded || this.getDefaultCache();
    }
    
    this.cacheLoadPromise = this.loadCache();
    const loaded = await this.cacheLoadPromise;
    return loaded || this.getDefaultCache();
  }

  /**
   * Load cache from storage
   */
  private async loadCache(): Promise<TabCacheData | null> {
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

      this.cache = cacheData;
      return cacheData;
    } catch (error) {
      console.error('Failed to load cache:', error);
      return null;
    }
  }

  /**
   * Save cache to storage
   */
  private async saveCache(cacheData: TabCacheData): Promise<void> {
    this.cache = cacheData;
    await chrome.storage.local.set({ [TAB_CACHE_KEY]: cacheData });
  }

  /**
   * Get default cache structure
   */
  private getDefaultCache(): TabCacheData {
    return {
      tabs: [],
      lastSync: Date.now(),
      windowInfo: {},
    };
  }

  /**
   * Queue an operation for async processing
   */
  private queueOperation(operation: Omit<CacheOperation, 'timestamp' | 'resolve' | 'reject'>): Promise<void> {
    return new Promise((resolve, reject) => {
      this.operationQueue.push({
        ...operation,
        timestamp: Date.now(),
        resolve,
        reject,
      });
    });
  }

  // Public API methods

  /**
   * Cache all tabs from all windows (async, non-blocking)
   */
  async cacheAllTabs(): Promise<void> {
    try {
      // Use setTimeout to make this truly non-blocking
      setTimeout(async () => {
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

        await this.saveCache(cacheData);
      }, 0);
    } catch (error) {
      console.error('Failed to cache tabs:', error);
    }
  }

  /**
   * Get cached tabs (async)
   */
  async getCachedTabs(): Promise<TabCacheData | null> {
    return await this.ensureCache();
  }

  /**
   * Get tabs for a specific window (async)
   */
  async getCachedTabsForWindow(windowId: number): Promise<CachedTab[]> {
    const cacheData = await this.ensureCache();
    return cacheData.tabs.filter(tab => tab.windowId === windowId);
  }

  /**
   * Get tabs from current window with async fallback
   */
  async getCurrentWindowTabs(): Promise<CachedTab[]> {
    try {
      // Try to get live tabs first (with timeout)
      const tabsPromise = Promise.race([
        this.getLiveTabs(),
        new Promise<CachedTab[]>((_, reject) => 
          setTimeout(() => reject(new Error('Timeout')), 2000)
        )
      ]);
      
      return await tabsPromise;
    } catch (error) {
      console.warn('Failed to get live tabs, using cache:', error);
      
      // Fallback to cached tabs
      try {
        const currentWindow = await chrome.windows.getCurrent();
        return await this.getCachedTabsForWindow(currentWindow.id!);
      } catch (cacheError) {
        console.error('Failed to get cached tabs:', cacheError);
        return [];
      }
    }
  }

  /**
   * Get live tabs from current window
   */
  private async getLiveTabs(): Promise<CachedTab[]> {
    const currentWindow = await chrome.windows.getCurrent();
    const liveTabs = await chrome.tabs.query({ windowId: currentWindow.id });
    
    return liveTabs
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
  }

  /**
   * Update a specific tab (async, queued)
   */
  async updateCachedTab(tab: chrome.tabs.Tab): Promise<void> {
    if (!tab.url || !tab.id || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
      return;
    }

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

    return this.queueOperation({
      type: 'update',
      data: cachedTab,
    });
  }

  /**
   * Remove a tab from cache (async, queued)
   */
  async removeCachedTab(tabId: number): Promise<void> {
    return this.queueOperation({
      type: 'remove',
      data: tabId,
    });
  }

  /**
   * Batch update multiple tabs (async)
   */
  async batchUpdateTabs(tabs: chrome.tabs.Tab[]): Promise<void> {
    const cachedTabs: CachedTab[] = tabs
      .filter(tab => tab.url && tab.id && !tab.url.startsWith('chrome://') && !tab.url.startsWith('chrome-extension://'))
      .map(tab => ({
        id: tab.id!,
        url: tab.url!,
        title: tab.title || tab.url!,
        favIconUrl: tab.favIconUrl,
        windowId: tab.windowId || 0,
        lastUpdated: Date.now(),
        pinned: tab.pinned || false,
        active: tab.active || false,
        index: tab.index || 0,
      }));

    if (cachedTabs.length > 0) {
      return this.queueOperation({
        type: 'batch_update',
        data: cachedTabs,
      });
    }
  }

  /**
   * Clear all cached tabs
   */
  async clearCache(): Promise<void> {
    this.cache = null;
    this.cacheLoadPromise = null;
    await chrome.storage.local.remove(TAB_CACHE_KEY);
  }

  /**
   * Get cache statistics (async)
   */
  async getCacheStats(): Promise<{
    totalTabs: number;
    totalWindows: number;
    lastSync: Date | null;
    cacheSize: number;
    queueSize: number;
    isProcessing: boolean;
  }> {
    try {
      const cacheData = await this.ensureCache();
      const cacheSize = new Blob([JSON.stringify(cacheData)]).size;
      
      return {
        totalTabs: cacheData.tabs.length,
        totalWindows: Object.keys(cacheData.windowInfo).length,
        lastSync: new Date(cacheData.lastSync),
        cacheSize,
        queueSize: this.operationQueue.length,
        isProcessing: this.isProcessing,
      };
    } catch (error) {
      console.error('Failed to get cache stats:', error);
      return {
        totalTabs: 0,
        totalWindows: 0,
        lastSync: null,
        cacheSize: 0,
        queueSize: this.operationQueue.length,
        isProcessing: this.isProcessing,
      };
    }
  }

  /**
   * Search cached tabs (async with streaming results)
   */
  async searchCachedTabs(query: string, onResults?: (results: CachedTab[]) => void): Promise<CachedTab[]> {
    const cacheData = await this.ensureCache();
    
    if (!query.trim()) {
      return [];
    }

    const lowercaseQuery = query.toLowerCase();
    const results: CachedTab[] = [];
    
    // Stream results for better UX
    for (const tab of cacheData.tabs) {
      
      if (tab.title.toLowerCase().includes(lowercaseQuery) ||
          tab.url.toLowerCase().includes(lowercaseQuery)) {
        results.push(tab);
        
        // Stream partial results every 10 items
        if (onResults && results.length % 10 === 0) {
          onResults([...results]);
          // Small delay to prevent blocking
          await new Promise(resolve => setTimeout(resolve, 1));
        }
      }
    }
    
    return results;
  }

  /**
   * Clean up resources
   */
  destroy(): void {
    if (this.queueProcessor) {
      clearInterval(this.queueProcessor);
      this.queueProcessor = null;
    }
    AsyncTabCacheManager.instance = null;
  }
}

// Export singleton instance
export const TabCacheManager = AsyncTabCacheManager.getInstance();