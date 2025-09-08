// --- Tiny state store with subscriptions & URL hash sync ----------------------
const Store = (() => {
  const listeners = new Set();
  // Default state
  let state = {
    activeTab: "home",         // "home" | "search" | "settings"
    activeSubtab: {            // per-tab subtabs
      home: "overview",        // "overview" | "stats"
      search: "simple",        // "simple" | "advanced"
      settings: "general"      // "general" | "about"
    },
    counter: 0,
    lastActiveTabId: null,
    query: ""
  };

  const get = () => structuredClone(state);

  const set = (patch) => {
    state = { ...state, ...patch };
    // Persist a light snapshot
    chrome.storage.session.set({ appState: { activeTab: state.activeTab, activeSubtab: state.activeSubtab } });
    for (const fn of listeners) fn(get());
    // Reflect tab/subtab in hash for restore on reload
    const sub = state.activeSubtab[state.activeTab];
    const newHash = `#${state.activeTab}/${sub}`;
    if (location.hash !== newHash) history.replaceState(null, "", newHash);
  };

  const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));

  // Restore from hash on first load
  const initFromHash = () => {
    const m = (location.hash || "").match(/^#([^/]+)\/?([^/]+)?/);
    if (m) {
      const [ , tab, sub ] = m;
      if (["home","search","settings"].includes(tab)) {
        state.activeTab = tab;
        if (sub) state.activeSubtab[tab] = sub;
      }
    }
  };

  // Restore from session storage if available
  const initFromStorage = async () => {
    const { appState } = await chrome.storage.session.get("appState");
    if (appState?.activeTab) state.activeTab = appState.activeTab;
    if (appState?.activeSubtab) state.activeSubtab = { ...state.activeSubtab, ...appState.activeSubtab };
  };

  return { get, set, subscribe, initFromHash, initFromStorage };
})();

// --- Rendering ---------------------------------------------------------------
const app = document.getElementById("app");
const tabEls = [...document.querySelectorAll(".tab")];

function render(state) {
  // Update tab aria selection
  tabEls.forEach(el => el.setAttribute("aria-selected", String(el.dataset.tab === state.activeTab)));

  // Render content per active tab
  const sub = state.activeSubtab[state.activeTab];
  app.innerHTML = ""; // clear
  app.append(
    // subtabs
    el("div", { className: "subtabs", role: "tablist", "aria-label": "Subtabs" },
      ...(state.activeTab === "home" ? [
        subTab("home","overview", sub==="overview"),
        subTab("home","stats", sub==="stats"),
      ] : state.activeTab === "search" ? [
        subTab("search","simple", sub==="simple"),
        subTab("search","advanced", sub==="advanced"),
      ] : [
        subTab("settings","general", sub==="general"),
        subTab("settings","about", sub==="about"),
      ])
    ),
    // body
    view(state)
  );
}

function subTab(tab, name, selected) {
  return el("div", {
    className: "subtab",
    role: "tab",
    tabIndex: 0,
    "aria-selected": String(selected),
    onClick: () => Store.set({ activeSubtab: { ...Store.get().activeSubtab, [tab]: name } }),
    onKeydown: (e) => { if (e.key === "Enter" || e.key === " ") e.currentTarget.click(); }
  }, cap(name));
}

function view(state) {
  const sub = state.activeSubtab[state.activeTab];
  if (state.activeTab === "home") {
    if (sub === "overview") {
      return card(
        el("div", { className:"row" },
          el("strong", {}, "Counter:"), el("span", {}, String(state.counter)), el("span",{className:"spacer"},""),
          el("button", { onClick: () => Store.set({ counter: Store.get().counter + 1 }) }, "Increment")
        ),
        el("p", {}, `Last active Chrome tab id: ${state.lastActiveTabId ?? "—"}`)
      );
    } else {
      return card(
        el("p", {}, "Stats subtab — imagine charts here."),
        el("p", {}, "This re-renders whenever state changes.")
      );
    }
  }

  if (state.activeTab === "search") {
    if (sub === "simple") {
      return card(
        el("div", { className:"row" },
          el("input", {
            placeholder: "Type to update state…",
            value: state.query,
            onInput: (e) => Store.set({ query: e.currentTarget.value })
          }),
          el("button", { onClick: () => alert(`Search for "${Store.get().query}"`) }, "Go")
        )
      );
    } else {
      return card(
        el("p", {}, "Advanced search options would go here.")
      );
    }
  }

  // settings
  if (sub === "general") {
    return card(
      el("p", {}, "General settings. State is persisted to chrome.storage.session."),
      el("button", { onClick: async () => {
        await chrome.storage.local.set({ demoFlag: Math.random() });
      }}, "Toggle demoFlag (triggers storage listener)")
    );
  } else {
    return card(
      el("p", {}, "About: Side panel tabs + subtabs demo."),
      el("p", {}, el("a", { href:"https://developer.chrome.com/docs/extensions/reference/api/sidePanel", target:"_blank" }, "sidePanel API docs"))
    );
  }
}

// --- DOM helpers -------------------------------------------------------------
function el(tag, props={}, ...children) {
  const node = document.createElement(tag);
  for (const [k,v] of Object.entries(props)) {
    if (k === "className") node.className = v;
    else if (k === "onClick") node.addEventListener("click", v);
    else if (k === "onInput") node.addEventListener("input", v);
    else if (k === "onKeydown") node.addEventListener("keydown", v);
    else node.setAttribute(k, v);
  }
  for (const c of children) node.append(c?.nodeType ? c : document.createTextNode(String(c)));
  return node;
}
function card(...children) { return el("div", { className: "card" }, ...children); }
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// --- Wire up tab clicks ------------------------------------------------------
document.querySelectorAll(".tab").forEach(tabEl => {
  tabEl.addEventListener("click", () => {
    Store.set({ activeTab: tabEl.dataset.tab });
  });
  tabEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") Store.set({ activeTab: tabEl.dataset.tab });
  });
});

// --- Reactivity hooks: refresh on messages & storage -------------------------
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "state:update") {
    Store.set({ ...msg.payload });
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  // Any change can trigger a re-render. You can pick keys you care about.
  if (area === "local" || area === "session" || area === "sync") {
    // Merge in something from storage if needed; here we just force rerender.
    Store.set({}); // no-op patch -> triggers subscribers
  }
});

// Initialize and render
(async function init() {
  Store.initFromHash();
  await Store.initFromStorage();
  render(Store.get());
  Store.subscribe(render);
})();
