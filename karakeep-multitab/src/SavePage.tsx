import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";

import {
  BookmarkTypes,
  ZNewBookmarkRequest,
  zNewBookmarkRequestSchema,
} from "@karakeep/shared/types/bookmarks";

import { NEW_BOOKMARK_REQUEST_KEY_NAME } from "./background/protocol";
import Spinner from "./Spinner";
import { api } from "./utils/trpc";
import { TabAutoCloseManager } from "./utils/tabAutoClose";
import { Button } from "./components/ui/button";

export default function SavePage() {
  const [error, setError] = useState<string | undefined>(undefined);
  const [closingTab, setClosingTab] = useState(false);
  const [currentTabId, setCurrentTabId] = useState<number | null>(null);

  const {
    data,
    mutate: createBookmark,
    status,
  } = api.bookmarks.createBookmark.useMutation({
    onError: (e) => {
      setError("Something went wrong: " + e.message);
    },
    onSuccess: async (_bookmarkData) => {
      // Try to close the tab after successful save
      if (currentTabId) {
        setClosingTab(true);
        try {
          await TabAutoCloseManager.closeSavedTab(currentTabId, true);
        } catch (closeError) {
          console.warn('Failed to close tab after save:', closeError);
        } finally {
          setClosingTab(false);
        }
      }
    },
  });

  useEffect(() => {
    async function getNewBookmarkRequestFromBackgroundScriptIfAny(): Promise<ZNewBookmarkRequest | null> {
      const { [NEW_BOOKMARK_REQUEST_KEY_NAME]: req } =
        await chrome.storage.session.get(NEW_BOOKMARK_REQUEST_KEY_NAME);
      if (!req) {
        return null;
      }
      // Delete the request immediately to avoid issues with lingering values
      await chrome.storage.session.remove(NEW_BOOKMARK_REQUEST_KEY_NAME);
      return zNewBookmarkRequestSchema.parse(req);
    }

    async function runSave() {
      let newBookmarkRequest =
        await getNewBookmarkRequestFromBackgroundScriptIfAny();
      if (!newBookmarkRequest) {
        const [currentTab] = await chrome.tabs.query({
          active: true,
          lastFocusedWindow: true,
        });
        if (currentTab?.url && currentTab?.id) {
          newBookmarkRequest = {
            type: BookmarkTypes.LINK,
            url: currentTab.url,
          };
          setCurrentTabId(currentTab.id);
        } else {
          setError("Couldn't find the URL of the current tab");
          return;
        }
      }

      createBookmark(newBookmarkRequest);
    }
    runSave();
  }, [createBookmark]);

  switch (status) {
    case "error": {
      return <div className="text-red-500">{error}</div>;
    }
    case "success": {
      if (closingTab) {
        return (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-green-600">
              <span>✓ Bookmark Saved</span>
            </div>
            <div className="flex justify-between text-lg text-blue-600">
              <span>Closing Tab...</span>
              <Spinner />
            </div>
            <div className="pt-3 border-t">
              <div className="text-xs text-gray-600 mb-2">Tab will close automatically...</div>
              <div className="flex gap-2">
                <Button 
                  size="sm"
                  variant="outline"
                  onClick={() => window.close()}
                  className="text-xs px-2 py-1"
                >
                  ✕ Close Extension
                </Button>
                <Button 
                  size="sm"
                  variant="outline"
                  onClick={() => window.location.hash = '#/'}
                  className="text-xs px-2 py-1"
                >
                  📋 Back to Menu
                </Button>
              </div>
            </div>
          </div>
        );
      }
      
      // Show success options instead of auto-navigating
      return (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-green-600 text-lg">
            <span>✓ Bookmark Saved Successfully!</span>
          </div>
          
          <div className="grid grid-cols-1 gap-2">
            <Button 
              onClick={() => {
                // Open the bookmark in a new tab instead of navigating in popup
                window.open(`#/bookmark/${data.id}`, '_blank');
                // Close the extension popup
                window.close();
              }}
              className="w-full"
            >
              🔗 Open Bookmark & Close
            </Button>
            
            <Button 
              variant="outline"
              onClick={() => window.location.hash = '#/'}
              className="w-full"
            >
              📋 Back to Menu
            </Button>
            
            <Button 
              variant="ghost"
              onClick={() => window.close()}
              size="sm"
              className="w-full text-gray-600"
            >
              ✕ Close Extension
            </Button>
          </div>
        </div>
      );
    }
    case "pending": {
      return (
        <div className="flex justify-between text-lg">
          <span>Saving Bookmark </span>
          <Spinner />
        </div>
      );
    }
    case "idle": {
      return <div />;
    }
  }
}
