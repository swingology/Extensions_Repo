# Quick Actions & Scheduling Tasks

## Quick Execute Tiles (FR-13)
- [ ] Create QuickActionsBar component with 1-6 tile slots
- [ ] Implement drag-and-drop tile reordering
- [ ] Build tile configuration system:
  - Map to serverId, workflowId/webhookUrl
  - Store method, headers, defaultBody
  - Track last run status and timestamp
- [ ] Add pin workflow to quick slot functionality
- [ ] Implement replace/remove/rename tile actions
- [ ] Create tile resolution for missing servers

## Quick Tile Execution
- [ ] Build immediate execution (no dialog) flow
- [ ] Add optional "confirm before run" toggle per tile
- [ ] Implement tile status indicators (✅/❌/⏳)
- [ ] Show last run timestamp on tiles
- [ ] Handle execution feedback with toast notifications
- [ ] Add right-click context menu for tile management

## Hotkey System (FR-8)
- [ ] Implement hotkeys 1-6 for quick tile execution
- [ ] Add Ctrl/Cmd+Enter for chat submission
- [ ] Support Ctrl/Cmd+[ and Ctrl/Cmd+] for tab switching
- [ ] Ensure hotkeys only work when Workflows tab focused
- [ ] Add hotkey help/documentation
- [ ] Handle hotkey conflicts gracefully

## Scheduled Auto-Run (FR-11)
- [ ] Create SchedulesTable component
- [ ] Implement schedule configuration dialog:
  - Select workflow and server
  - Set interval (5m/15m/1h/1d) or CRON expressions
  - Configure method, headers, body template
  - Enable/disable toggle
- [ ] Build chrome.alarms integration
- [ ] Add "Next Run" and "Last Run" display
- [ ] Implement "Run now" immediate execution
- [ ] Show schedule status indicators

## Schedule Management
- [ ] Implement schedule CRUD operations
- [ ] Add overlap prevention (queue or skip)
- [ ] Handle offline/missed triggers gracefully
- [ ] Store schedule data in chrome.storage.local
- [ ] Implement schedule conflict resolution
- [ ] Add bulk schedule operations

## Chrome Alarms Integration
- [ ] Register/update alarms on schedule changes
- [ ] Handle alarm firing events in service worker
- [ ] Implement schedule execution queue
- [ ] Add alarm cleanup on schedule deletion
- [ ] Handle Chrome restart alarm recovery
- [ ] Implement alarm accuracy monitoring (±60s)