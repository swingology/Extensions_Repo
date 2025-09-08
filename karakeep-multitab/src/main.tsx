import ReactDOM from "react-dom/client";

import "./index.css";

import { HashRouter, Route, Routes } from "react-router-dom";

import BookmarkDeletedPage from "./BookmarkDeletedPage.tsx";
import BookmarkSavedPage from "./BookmarkSavedPage.tsx";
import CacheManagementPage from "./CacheManagementPage.tsx";
import Layout from "./Layout.tsx";
import AsyncMultiTabSavePage from "./AsyncMultiTabSavePage.tsx";
import AutoCloseSettingsPage from "./AutoCloseSettingsPage.tsx";
import NotConfiguredPage from "./NotConfiguredPage.tsx";
import OptionsPage from "./OptionsPage.tsx";
import SavePage from "./SavePage.tsx";
import SignInPage from "./SignInPage.tsx";
import TabSaveSelection from "./TabSaveSelection.tsx";
import { Providers } from "./utils/providers.tsx";

function App() {
  return (
    <div className="w-96 p-4">
      <Providers>
        <HashRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<TabSaveSelection />} />
              <Route path="/save-single" element={<SavePage />} />
              <Route path="/save-multiple" element={<AsyncMultiTabSavePage />} />
              <Route
                path="/bookmark/:bookmarkId"
                element={<BookmarkSavedPage />}
              />
              <Route
                path="/bookmarkdeleted"
                element={<BookmarkDeletedPage />}
              />
              <Route path="/cache" element={<CacheManagementPage />} />
              <Route path="/auto-close-settings" element={<AutoCloseSettingsPage />} />
            </Route>
            <Route path="/notconfigured" element={<NotConfiguredPage />} />
            <Route path="/options" element={<OptionsPage />} />
            <Route path="/signin" element={<SignInPage />} />
          </Routes>
        </HashRouter>
      </Providers>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
