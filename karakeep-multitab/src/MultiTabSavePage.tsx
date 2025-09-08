import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";

import {
  BookmarkTypes,
  ZNewBookmarkRequest,
} from "@karakeep/shared/types/bookmarks";

import Spinner from "./Spinner";
import { api } from "./utils/trpc";
import { Button } from "./components/ui/button";
import { TabCacheManager } from "./utils/tabCache";

interface TabInfo {
  id: number;
  url: string;
  title: string;
  favIconUrl?: string;
  selected: boolean;
  pinned: boolean;
  cached: boolean; // Indicates if this tab is from cache
}

export default function MultiTabSavePage() {
  const [tabs, setTabs] = useState<TabInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | undefined>(undefined);
  const [selectedTabIds, setSelectedTabIds] = useState<Set<number>>(new Set());
  const [savedBookmarkIds, setSavedBookmarkIds] = useState<string[]>([]);
  const [showAllWindows, setShowAllWindows] = useState(false);

  const {
    mutate: createBookmark,
    status: createStatus,
  } = api.bookmarks.createBookmark.useMutation({
    onError: (e) => {
      setError("Something went wrong: " + e.message);
    },
    onSuccess: (data) => {
      setSavedBookmarkIds(prev => [...prev, data.id]);
    },
  });

  useEffect(() => {
    async function loadTabs() {
      try {
        // Try to get live tabs first, then fall back to cached
        const cachedTabs = await TabCacheManager.getCurrentWindowTabs();
        
        const tabInfos: TabInfo[] = cachedTabs.map(tab => ({
          id: tab.id,
          url: tab.url,
          title: tab.title,
          favIconUrl: tab.favIconUrl,
          selected: true, // Select all tabs by default
          pinned: tab.pinned,
          cached: false, // These are current tabs (may include cached fallback)
        }));
        
        setTabs(tabInfos);
        setSelectedTabIds(new Set(tabInfos.map(tab => tab.id)));
        setLoading(false);
      } catch (err) {
        setError("Failed to load tabs: " + (err as Error).message);
        setLoading(false);
      }
    }

    loadTabs();
  }, []);

  const toggleTabSelection = (tabId: number) => {
    setSelectedTabIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(tabId)) {
        newSet.delete(tabId);
      } else {
        newSet.add(tabId);
      }
      return newSet;
    });
  };

  const selectAllTabs = () => {
    setSelectedTabIds(new Set(tabs.map(tab => tab.id)));
  };

  const deselectAllTabs = () => {
    setSelectedTabIds(new Set());
  };

  const loadAllCachedTabs = async () => {
    setLoading(true);
    try {
      const cacheData = await TabCacheManager.getCachedTabs();
      if (cacheData) {
        const tabInfos: TabInfo[] = cacheData.tabs.map(tab => ({
          id: tab.id,
          url: tab.url,
          title: tab.title,
          favIconUrl: tab.favIconUrl,
          selected: false, // Don't select all by default when showing all windows
          pinned: tab.pinned,
          cached: true,
        }));
        
        setTabs(tabInfos);
        setSelectedTabIds(new Set());
        setShowAllWindows(true);
      }
    } catch (err) {
      setError("Failed to load cached tabs: " + (err as Error).message);
    }
    setLoading(false);
  };

  const loadCurrentWindowTabs = async () => {
    setLoading(true);
    try {
      const cachedTabs = await TabCacheManager.getCurrentWindowTabs();
      
      const tabInfos: TabInfo[] = cachedTabs.map(tab => ({
        id: tab.id,
        url: tab.url,
        title: tab.title,
        favIconUrl: tab.favIconUrl,
        selected: true,
        pinned: tab.pinned,
        cached: false,
      }));
      
      setTabs(tabInfos);
      setSelectedTabIds(new Set(tabInfos.map(tab => tab.id)));
      setShowAllWindows(false);
    } catch (err) {
      setError("Failed to load current window tabs: " + (err as Error).message);
    }
    setLoading(false);
  };

  const saveSelectedTabs = async () => {
    const selectedTabs = tabs.filter(tab => selectedTabIds.has(tab.id));
    
    for (const tab of selectedTabs) {
      const newBookmarkRequest: ZNewBookmarkRequest = {
        type: BookmarkTypes.LINK,
        url: tab.url,
      };
      createBookmark(newBookmarkRequest);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-between text-lg">
        <span>Loading tabs...</span>
        <Spinner />
      </div>
    );
  }

  if (error) {
    return <div className="text-red-500">{error}</div>;
  }

  if (createStatus === "success" && savedBookmarkIds.length > 0) {
    // Navigate to the first saved bookmark
    return <Navigate to={`/bookmark/${savedBookmarkIds[0]}`} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-semibold">Save Multiple Tabs</h2>
        <div className="text-sm text-gray-600">
          {selectedTabIds.size} of {tabs.length} selected
        </div>
      </div>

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

      {showAllWindows && (
        <div className="text-xs text-blue-600 bg-blue-50 p-2 rounded">
          📁 Showing cached tabs from all windows (may include closed tabs)
        </div>
      )}

      <div className="max-h-64 overflow-y-auto space-y-2">
        {tabs.map(tab => (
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
          disabled={selectedTabIds.size === 0 || createStatus === "pending"}
          className="flex-1"
        >
          {createStatus === "pending" ? (
            <>
              <Spinner /> Saving...
            </>
          ) : (
            `Save ${selectedTabIds.size} Tab${selectedTabIds.size === 1 ? '' : 's'}`
          )}
        </Button>
      </div>
    </div>
  );
}