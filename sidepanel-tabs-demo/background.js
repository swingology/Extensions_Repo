// Open the side panel when the toolbar icon is clicked.
chrome.action.onClicked.addListener(async (tab) => {
  await chrome.sidePanel.open({ windowId: tab.windowId });
});

// Set default behavior so the same page shows for all sites (optional but handy).
chrome.runtime.onInstalled.addListener(async () => {
  if (chrome.sidePanel?.setPanelBehavior) {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  }
});

// Example: broadcast a state update whenever a tab is activated.
// Replace with your own events/messages as needed.
chrome.tabs.onActivated.addListener(async (info) => {
  chrome.runtime.sendMessage({
    type: "state:update",
    payload: { lastActiveTabId: info.tabId }
  });
});
