# Server Management Tasks

## Server Registry (FR-1)
- [ ] Create ServerManager component for CRUD operations
- [ ] Implement server form with validation:
  - Name, Base URL, Environment fields
  - Auth options: None, Basic, Bearer/API key
  - Custom headers (key-value pairs)
  - Timeout configuration
  - TLS verification toggle
- [ ] Build connection test functionality
- [ ] Add server status indicators (online/offline/error)
- [ ] Implement server deletion with confirmation

## Authentication & Security
- [ ] Implement Basic Auth credential storage
- [ ] Add Bearer token/API key support  
- [ ] Create custom headers management
- [ ] Secure token storage with encryption
- [ ] Add auth validation and refresh logic
- [ ] Handle auth failure gracefully

## Server Switching (FR-12)
- [ ] Create global server selector in header
- [ ] Implement server dropdown in Workflows tab
- [ ] Add environment badge display
- [ ] Handle server switching state management
- [ ] Implement per-button server override logic
- [ ] Add server conflict resolution

## Progressive Permissions
- [ ] Implement host permission request flow
- [ ] Add domain validation before server save
- [ ] Handle permission denial gracefully
- [ ] Show permission status in server list
- [ ] Add re-request permission functionality

## Data Persistence
- [ ] Store server configurations in chrome.storage.local
- [ ] Implement server data encryption
- [ ] Add export/import server configurations
- [ ] Handle server migration on schema updates
- [ ] Cache server connectivity status

## UI Components
- [ ] Design server list with status indicators
- [ ] Create add/edit server modal
- [ ] Build connection status dashboard
- [ ] Add server quick actions menu
- [ ] Implement server search and filtering