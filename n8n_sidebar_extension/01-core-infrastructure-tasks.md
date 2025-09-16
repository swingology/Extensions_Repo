# Core Infrastructure Tasks

## Manifest & Setup
- [ ] Create manifest.json with MV3 configuration
- [ ] Set up permissions: `sidePanel`, `storage`, `alarms` 
- [ ] Configure progressive host permissions for n8n servers
- [ ] Add icons (16/24/32/48/128px)
- [ ] Set up service worker (sw.js)
- [ ] Create side panel HTML entry point

## Build System & Dependencies
- [ ] Initialize package.json with React/Preact build setup
- [ ] Configure bundler (Webpack/Vite) for MV3 compatibility
- [ ] Set up TypeScript configuration
- [ ] Add React/Preact dependencies
- [ ] Configure state management (Zustand/Redux)
- [ ] Set up development workflow with hot reload

## Core Architecture
- [ ] Implement service worker message passing system
- [ ] Create storage schema versioning system
- [ ] Set up chrome.storage.local persistence layer
- [ ] Implement IndexedDB for large artifacts if needed
- [ ] Create base UI routing system (#/server/:id/tab/:tabId)
- [ ] Set up error boundary and logging system

## Performance Requirements
- [ ] Implement side panel TTI ≤ 500ms target
- [ ] Set up workflow list virtualization for 500+ items
- [ ] Optimize button click overhead ≤ 300ms target
- [ ] Add loading states and skeleton screens
- [ ] Implement caching layer for API responses

## Testing Foundation
- [ ] Set up Jest/Vitest unit testing framework
- [ ] Configure Playwright for E2E testing
- [ ] Create test utilities for Chrome API mocking
- [ ] Set up CI/CD pipeline for automated testing
- [ ] Add performance monitoring and alerts