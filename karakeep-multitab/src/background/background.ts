import {
  BookmarkTypes,
  ZNewBookmarkRequest,
} from "@karakeep/shared/types/bookmarks.ts";

import {
  getPluginSettings,
  Settings,
  subscribeToSettingsChanges,
} from "../utils/settings.ts";
import { TabCacheManager } from "../utils/asyncTabCache.ts";
import { NEW_BOOKMARK_REQUEST_KEY_NAME } from "./protocol.ts";

const OPEN_KARAKEEP_ID = "open-karakeep";
const ADD_LINK_TO_KARAKEEP_ID = "add-link";
const ADD_MULTIPLE_TABS_ID = "add-multiple-tabs";

function checkSettingsState(settings: Settings) {
  if (settings?.address) {
    registerContextMenus();
  } else {
    removeContextMenus();
  }
}

function removeContextMenus() {
  chrome.contextMenus.removeAll();
}

/**
 * Registers
 * * a context menu button to open a tab with the currently configured karakeep instance
 * * a context menu button to add a link to karakeep without loading the page
 * * a context menu button to add multiple tabs to karakeep
 */
function registerContextMenus() {
  // Clear all existing context menus first
  chrome.contextMenus.removeAll(() => {
    // Create new context menus after clearing
    chrome.contextMenus.create({
      id: OPEN_KARAKEEP_ID,
      title: "Open Karakeep",
      contexts: ["action"],
    });
    chrome.contextMenus.create({
      id: ADD_LINK_TO_KARAKEEP_ID,
      title: "Add Current Tab to Karakeep",
      contexts: ["link", "page", "selection", "image"],
    });
    chrome.contextMenus.create({
      id: ADD_MULTIPLE_TABS_ID,
      title: "Add Multiple Tabs to Karakeep",
      contexts: ["action"],
    });
  });
}

/**
 * Reads the current settings and opens a new tab with karakeep
 * @param info the information about the click in the context menu
 */
async function handleContextMenuClick(info: chrome.contextMenus.OnClickData) {
  const { menuItemId, selectionText, srcUrl, linkUrl, pageUrl } = info;
  if (menuItemId === OPEN_KARAKEEP_ID) {
    getPluginSettings().then((settings: Settings) => {
      chrome.tabs.create({ url: settings.address, active: true });
    });
  } else if (menuItemId === ADD_LINK_TO_KARAKEEP_ID) {
    addLinkToKarakeep({ selectionText, srcUrl, linkUrl, pageUrl });

    // NOTE: Firefox only allows opening context menus if it's triggered by a user action.
    // awaiting on any promise before calling this function will lose the "user action" context.
    await chrome.action.openPopup();
  } else if (menuItemId === ADD_MULTIPLE_TABS_ID) {
    // Set a flag to indicate we want to go to multi-tab mode
    await chrome.storage.session.set({
      "multitab-mode": true,
    });
    await chrome.action.openPopup();
  }
}

function addLinkToKarakeep({
  selectionText,
  srcUrl,
  linkUrl,
  pageUrl,
}: {
  selectionText?: string;
  srcUrl?: string;
  linkUrl?: string;
  pageUrl?: string;
}) {
  let newBookmark: ZNewBookmarkRequest | null = null;
  if (selectionText) {
    newBookmark = {
      type: BookmarkTypes.TEXT,
      text: selectionText,
      sourceUrl: pageUrl,
    };
  } else if (srcUrl ?? linkUrl ?? pageUrl) {
    newBookmark = {
      type: BookmarkTypes.LINK,
      url: srcUrl ?? linkUrl ?? pageUrl ?? "",
    };
  }
  if (newBookmark) {
    chrome.storage.session.set({
      [NEW_BOOKMARK_REQUEST_KEY_NAME]: newBookmark,
    });
  }
}

getPluginSettings().then((settings: Settings) => {
  checkSettingsState(settings);
});

subscribeToSettingsChanges((settings) => {
  checkSettingsState(settings);
});

// eslint-disable-next-line @typescript-eslint/no-misused-promises -- Manifest V3 allows async functions for all callbacks
chrome.contextMenus.onClicked.addListener(handleContextMenuClick);

async function handleCommand(command: string, tab: chrome.tabs.Tab) {
  if (command === ADD_LINK_TO_KARAKEEP_ID) {
    addLinkToKarakeep({
      selectionText: undefined,
      srcUrl: undefined,
      linkUrl: undefined,
      pageUrl: tab?.url,
    });

    // now try to open the popup
    chrome.action.openPopup();
  } else if (command === ADD_MULTIPLE_TABS_ID) {
    // Set a flag to indicate we want to go to multi-tab mode
    await chrome.storage.session.set({
      "multitab-mode": true,
    });
    chrome.action.openPopup();
  } else {
    console.warn(`Received unknown command: ${command}`);
  }
}

chrome.commands.onCommand.addListener(handleCommand);

// Async tab caching functionality
let cacheTimer: NodeJS.Timeout | null = null;
let batchUpdateQueue: chrome.tabs.Tab[] = [];
let batchTimer: NodeJS.Timeout | null = null;

function scheduleCacheUpdate() {
  if (cacheTimer) {
    clearTimeout(cacheTimer);
  }
  // Debounce cache updates to avoid excessive writes
  cacheTimer = setTimeout(async () => {
    await TabCacheManager.cacheAllTabs();
  }, 1000);
}

function batchTabUpdate(tab: chrome.tabs.Tab) {
  batchUpdateQueue.push(tab);
  
  if (batchTimer) {
    clearTimeout(batchTimer);
  }
  
  // Process batch after 200ms of inactivity
  batchTimer = setTimeout(async () => {
    if (batchUpdateQueue.length > 0) {
      const tabsToUpdate = [...batchUpdateQueue];
      batchUpdateQueue = [];
      await TabCacheManager.batchUpdateTabs(tabsToUpdate);
    }
  }, 200);
}

// Cache tabs on startup (async, non-blocking)
TabCacheManager.cacheAllTabs();

// Listen for tab events with async batching
chrome.tabs.onCreated.addListener((tab) => {
  // Use batching for better performance
  batchTabUpdate(tab);
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  // Only update cache for significant changes
  if (changeInfo.url || changeInfo.title || changeInfo.pinned !== undefined) {
    batchTabUpdate(tab);
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  // Remove operations are immediate as they're lightweight
  await TabCacheManager.removeCachedTab(tabId);
});

chrome.tabs.onMoved.addListener((tabId, _moveInfo) => {
  // Get updated tab info and batch it
  chrome.tabs.get(tabId).then(tab => {
    batchTabUpdate(tab);
  }).catch(error => {
    console.warn('Failed to get moved tab:', error);
  });
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  chrome.tabs.get(activeInfo.tabId).then(tab => {
    batchTabUpdate(tab);
  }).catch(error => {
    console.warn('Failed to get activated tab:', error);
  });
});

// Cache all tabs when windows change (async)
chrome.windows.onCreated.addListener(() => {
  scheduleCacheUpdate();
});

chrome.windows.onRemoved.addListener(() => {
  scheduleCacheUpdate();
});

chrome.windows.onFocusChanged.addListener(() => {
  // Only update when focus changes to a real window
  chrome.windows.getCurrent().then(window => {
    if (window.id && window.id !== chrome.windows.WINDOW_ID_NONE) {
      scheduleCacheUpdate();
    }
  }).catch(error => {
    console.warn('Failed to get current window:', error);
  });
});

// Periodic cache update (every 5 minutes) - async
setInterval(async () => {
  try {
    await TabCacheManager.cacheAllTabs();
  } catch (error) {
    console.error('Periodic cache update failed:', error);
  }
}, 5 * 60 * 1000);

// Cleanup on extension unload
if (typeof chrome !== 'undefined' && chrome.runtime) {
  chrome.runtime.onSuspend.addListener(() => {
    TabCacheManager.destroy();
  });
}
