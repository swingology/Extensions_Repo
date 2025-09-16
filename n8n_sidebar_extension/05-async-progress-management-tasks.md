# Async Execution & Progress Management Tasks

## Async Job Queue (FR-15)
- [ ] Implement service worker job queue with FIFO
- [ ] Create job state machine: QUEUED → DISPATCHING → RUNNING → COMPLETED/FAILED/STALLED/CANCELLED
- [ ] Add configurable concurrency control (default: 2)
- [ ] Build retry policy with exponential backoff
- [ ] Store queue in chrome.storage.local with in-memory mirrors
- [ ] Handle queue persistence across SW restarts

## Execution Modes
- [ ] Create global async execution mode toggle
- [ ] Add per-workflow execution mode override
- [ ] Implement foreground (panel waits) execution
- [ ] Build background (service worker) execution
- [ ] Add mode selection UI in run dialog
- [ ] Handle mode switching gracefully

## Progress Tracking & UI
- [ ] Create ProgressList component for active jobs
- [ ] Implement real-time progress indicators
- [ ] Show elapsed time and server name per job
- [ ] Add "Open in n8n" links when execution ID available
- [ ] Display job state with appropriate icons
- [ ] Update progress UI ≤1s cadence during RUNNING

## Job Management
- [ ] Implement job cancellation (client-side tracking)
- [ ] Add "Stop on server" if n8n API supports termination
- [ ] Handle job cleanup and history management
- [ ] Build job retry from failed state
- [ ] Add job details and error display
- [ ] Implement job search and filtering

## Stall Detection (FR-16)
- [ ] Configure stall thresholds (2× p95 or user-set)
- [ ] Implement stall detection monitoring
- [ ] Mark jobs as STALLED when threshold exceeded
- [ ] Show stall banners with last heartbeat time
- [ ] Provide links to n8n execution pages
- [ ] Add stall recovery mechanisms

## Execution Tracking
- [ ] Capture execution IDs from webhook responses
- [ ] Implement n8n API polling for execution status
- [ ] Handle polling until terminal state or timeout
- [ ] Add best-effort status matching (time window + workflow ID)
- [ ] Store execution results and metadata
- [ ] Display execution logs and error details

## Resilience & Recovery
- [ ] Handle service worker restarts gracefully
- [ ] Resume job polling after Chrome restarts
- [ ] Implement job state recovery from storage
- [ ] Add job timeout and cleanup mechanisms
- [ ] Handle network failures with appropriate retries
- [ ] Maintain job history and cleanup old entries