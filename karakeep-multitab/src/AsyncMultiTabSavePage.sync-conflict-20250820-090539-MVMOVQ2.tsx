import { useEffect, useState, useCallback, useMemo } from "react";
import { Navigate } from "react-router-dom";

import {
  BookmarkTypes,
  ZNewBookmarkRequest,
} from "@karakeep/shared/types/bookmarks";

import Spinner from "./Spinner";
import { api } from "./utils/trpc";
import { Button } from "./components/ui/button";
import { TabCacheManager } from "./utils/asyncTabCache";

interface TabInfo {
  id: number;
  url: string;
  title: string;
  favIconUrl?: string;
  selected: boolean;
  pinned: boolean;
  cached: boolean;
}

interface SavedBookmark {
  id: string;
  status: 'pending' | 'success' | 'error';
  tabId: number;
  error?: string;
}

export default function AsyncMultiTabSavePage() {
  const [tabs, setTabs] = useState<TabInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>(undefined);
  const [selectedTabIds, setSelectedTabIds] = useState<Set<number>>(new Set());
  const [showAllWindows, setShowAllWindows] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedBookmarks, setSavedBookmarks] = useState<SavedBookmark[]>([]);
  const [searchQuery, setSearchQuery] = useState("");

  const {
    mutateAsync: createBookmark,
  } = api.bookmarks.createBookmark.useMutation();

  // Filtered tabs based on search
  const filteredTabs = useMemo(() => {
    if (!searchQuery.trim()) return tabs;
    
    const query = searchQuery.toLowerCase();
    return tabs.filter(tab => 
      tab.title.toLowerCase().includes(query) || 
      tab.url.toLowerCase().includes(query)
    );
  }, [tabs, searchQuery]);

  const selectedCount = useMemo(() => {
    return filteredTabs.filter(tab => selectedTabIds.has(tab.id)).length;
  }, [filteredTabs, selectedTabIds]);

  // Load tabs progressively
  const loadTabs = useCallback(async (useCache = false) => {
    setLoading(true);
    setError(undefined);
    
    try {
      let tabInfos: TabInfo[];
      
      if (useCache) {
        // Load all cached tabs
        const cacheData = await TabCacheManager.getCachedTabs();
        if (cacheData) {
          tabInfos = cacheData.tabs.map(tab => ({
            id: tab.id,
            url: tab.url,
            title: tab.title,
            favIconUrl: tab.favIconUrl,
            selected: false,
            pinned: tab.pinned,
            cached: true,
          }));
          setShowAllWindows(true);
        } else {
          tabInfos = [];
        }
      } else {
        // Load current window tabs (with async fallback)
        const cachedTabs = await TabCacheManager.getCurrentWindowTabs();
        tabInfos = cachedTabs.map(tab => ({
          id: tab.id,
          url: tab.url,
          title: tab.title,
          favIconUrl: tab.favIconUrl,
          selected: true,
          pinned: tab.pinned,
          cached: false,
        }));
        setSelectedTabIds(new Set(tabInfos.map(tab => tab.id)));
        setShowAllWindows(false);
      }
      
      setTabs(tabInfos);
    } catch (err) {
      setError("Failed to load tabs: " + (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    loadTabs();
  }, [loadTabs]);

  // Progressive search with streaming results
  const handleSearch = useCallback(async (query: string) => {
    setSearchQuery(query);
    
    if (!query.trim() || !showAllWindows) {
      return;
    }
    
    // Stream search results for better UX
    const results: TabInfo[] = [];
    await TabCacheManager.searchCachedTabs(query, (partialResults) => {
      const tabInfos = partialResults.map(tab => ({
        id: tab.id,
        url: tab.url,
        title: tab.title,
        favIconUrl: tab.favIconUrl,
        selected: selectedTabIds.has(tab.id),
        pinned: tab.pinned,
        cached: true,
      }));
      
      setTabs(tabInfos);
    });
  }, [selectedTabIds, showAllWindows]);

  const toggleTabSelection = useCallback((tabId: number) => {
    setSelectedTabIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(tabId)) {
        newSet.delete(tabId);
      } else {
        newSet.add(tabId);
      }
      return newSet;
    });
  }, []);

  const selectAllTabs = useCallback(() => {
    setSelectedTabIds(new Set(filteredTabs.map(tab => tab.id)));
  }, [filteredTabs]);

  const deselectAllTabs = useCallback(() => {
    setSelectedTabIds(new Set());
  }, []);

  const loadAllCachedTabs = useCallback(() => {
    loadTabs(true);
  }, [loadTabs]);

  const loadCurrentWindowTabs = useCallback(() => {
    loadTabs(false);
  }, [loadTabs]);

  // Async batch saving with progress
  const saveSelectedTabs = useCallback(async () => {
    const selectedTabs = filteredTabs.filter(tab => selectedTabIds.has(tab.id));
    
    if (selectedTabs.length === 0) return;
    
    setSaving(true);
    setSavedBookmarks([]);
    
    // Initialize saved bookmarks state
    const initialBookmarks: SavedBookmark[] = selectedTabs.map(tab => ({
      id: '',
      status: 'pending',
      tabId: tab.id,
    }));
    setSavedBookmarks(initialBookmarks);
    
    // Process tabs in batches for better performance
    const BATCH_SIZE = 5;
    const batches = [];
    for (let i = 0; i < selectedTabs.length; i += BATCH_SIZE) {
      batches.push(selectedTabs.slice(i, i + BATCH_SIZE));
    }
    
    let allSuccessful = true;
    let firstSuccessId = '';
    
    for (const batch of batches) {
      // Process batch concurrently
      const batchPromises = batch.map(async (tab) => {
        try {
          const newBookmarkRequest: ZNewBookmarkRequest = {
            type: BookmarkTypes.LINK,
            url: tab.url,
          };
          
          const result = await createBookmark(newBookmarkRequest);
          
          // Update status to success
          setSavedBookmarks(prev => prev.map(bookmark => 
            bookmark.tabId === tab.id 
              ? { ...bookmark, id: result.id, status: 'success' }
              : bookmark
          ));
          
          if (!firstSuccessId) {
            firstSuccessId = result.id;
          }
          
          return { success: true, tabId: tab.id, bookmarkId: result.id };
        } catch (error) {
          allSuccessful = false;
          
          // Update status to error
          setSavedBookmarks(prev => prev.map(bookmark => 
            bookmark.tabId === tab.id 
              ? { ...bookmark, status: 'error', error: (error as Error).message }
              : bookmark
          ));
          
          return { success: false, tabId: tab.id, error: error as Error };
        }
      });
      
      await Promise.all(batchPromises);
      
      // Small delay between batches to prevent overwhelming the API
      if (batches.length > 1) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    }
    
    setSaving(false);
    
    // Navigate to first successful bookmark after a short delay
    if (firstSuccessId && allSuccessful) {
      setTimeout(() => {
        window.location.hash = `#/bookmark/${firstSuccessId}`;
      }, 1000);
    }
  }, [filteredTabs, selectedTabIds, createBookmark]);

  // Show saving progress
  if (saving || savedBookmarks.length > 0) {
    const pendingCount = savedBookmarks.filter(b => b.status === 'pending').length;
    const successCount = savedBookmarks.filter(b => b.status === 'success').length;
    const errorCount = savedBookmarks.filter(b => b.status === 'error').length;
    
    if (saving) {
      return (
        <div className="space-y-4">
          <div className="text-center">
            <h2 className="text-lg font-semibold mb-2">Saving Bookmarks</h2>
            <div className="flex justify-center mb-4">
              <Spinner />
            </div>
            <div className="text-sm text-gray-600">
              {successCount + errorCount} of {savedBookmarks.length} completed
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2 mt-2">
              <div 
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                style={{ 
                  width: `${((successCount + errorCount) / savedBookmarks.length) * 100}%` 
                }}
              />
            </div>
          </div>
          
          <div className="max-h-32 overflow-y-auto text-xs">
            {savedBookmarks.map(bookmark => (
              <div 
                key={bookmark.tabId}
                className={`flex items-center gap-2 p-1 ${
                  bookmark.status === 'success' ? 'text-green-600' :
                  bookmark.status === 'error' ? 'text-red-600' :
                  'text-gray-600'
                }`}
              >
                {bookmark.status === 'pending' && <Spinner />}
                {bookmark.status === 'success' && '✓'}
                {bookmark.status === 'error' && '✗'}
                Tab {bookmark.tabId}
                {bookmark.error && `: ${bookmark.error}`}
              </div>
            ))}
          </div>
        </div>
      );
    }
    
    if (successCount > 0 && errorCount === 0) {
      return <Navigate to={`/bookmark/${savedBookmarks.find(b => b.status === 'success')?.id}`} />;
    }
    
    return (
      <div className="space-y-4">
        <h2 className="text-lg font-semibold">Save Results</h2>
        <div className="text-sm">
          {successCount > 0 && (
            <div className="text-green-600 mb-2">
              ✓ {successCount} bookmark{successCount !== 1 ? 's' : ''} saved successfully
            </div>
          )}
          {errorCount > 0 && (
            <div className="text-red-600 mb-2">
              ✗ {errorCount} bookmark{errorCount !== 1 ? 's' : ''} failed to save
            </div>
          )}
        </div>
        
        <div className="flex gap-2">
          <Button onClick={() => window.location.hash = '#/'}>
            Back to Menu
          </Button>
          {successCount > 0 && (
            <Button 
              variant="outline"
              onClick={() => {
                const firstSuccess = savedBookmarks.find(b => b.status === 'success');
                if (firstSuccess) {
                  window.location.hash = `#/bookmark/${firstSuccess.id}`;
                }
              }}
            >
              View First Saved
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex justify-between text-lg">
        <span>Loading tabs...</span>
        <Spinner />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <div className="text-red-500">{error}</div>
        <Button onClick={() => loadTabs(false)}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-semibold">Save Multiple Tabs</h2>
        <div className="text-sm text-gray-600">
          {selectedCount} of {filteredTabs.length} selected
        </div>
      </div>

      {showAllWindows && (
        <div className="space-y-2">
          <input
            type="text"
            placeholder="Search tabs..."
            value={searchQuery}
            onChange={(e) => handleSearch(e.target.value)}
            className="w-full px-3 py-1 text-sm border rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <div className="text-xs text-blue-600 bg-blue-50 p-2 rounded">
            📁 Showing cached tabs from all windows (may include closed tabs)
          </div>
        </div>
      )}

      <div className="flex gap-2 text-sm flex-wrap">
        <Button variant="outline" size="sm" onClick={selectAllTabs}>
          Select All
        </Button>
        <Button variant="outline" size="sm" onClick={deselectAllTabs}>
          Deselect All
        </Button>
        {!showAllWindows ? (
          <Button variant="outline" size="sm" onClick={loadAllCachedTabs}>
            Show All Cached
          </Button>
        ) : (
          <Button variant="outline" size="sm" onClick={loadCurrentWindowTabs}>
            Current Window Only
          </Button>
        )}
      </div>

      <div className="max-h-64 overflow-y-auto space-y-2">
        {filteredTabs.map(tab => (
          <button
            key={tab.id}
            type="button"
            className={`flex items-start gap-3 p-2 rounded border cursor-pointer transition-colors text-left ${
              selectedTabIds.has(tab.id)
                ? 'bg-blue-50 border-blue-200'
                : 'bg-gray-50 border-gray-200 hover:bg-gray-100'
            }`}
            onClick={() => toggleTabSelection(tab.id)}
            aria-pressed={selectedTabIds.has(tab.id)}
          >
            <input
              type="checkbox"
              checked={selectedTabIds.has(tab.id)}
              onChange={() => toggleTabSelection(tab.id)}
              className="mt-1"
            />
            <div className="flex-1 min-w-0">
              <div className="font-medium text-sm truncate flex items-center gap-1">
                {tab.favIconUrl && (
                  <img src={tab.favIconUrl} alt="" className="w-4 h-4 flex-shrink-0" />
                )}
                {tab.title}
                {tab.pinned && <span className="text-xs bg-blue-100 text-blue-700 px-1 rounded">📌</span>}
                {tab.cached && <span className="text-xs bg-gray-100 text-gray-600 px-1 rounded">💾</span>}
              </div>
              <div className="text-xs text-gray-500 truncate">
                {tab.url}
              </div>
            </div>
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <Button 
          onClick={saveSelectedTabs}
          disabled={selectedCount === 0}
          className="flex-1"
        >
          Save {selectedCount} Tab{selectedCount === 1 ? '' : 's'}
        </Button>
      </div>
    </div>
  );
}