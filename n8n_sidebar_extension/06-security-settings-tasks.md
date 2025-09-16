# Security & Settings Tasks

## Settings & Data Management (FR-6)
- [x] Create Settings tab with theme selection
- [x] Implement export/import JSON functionality
- [ ] Add auto-refresh workflow list setting (min 60s)
- [x] Build data backup and restore system
- [x] Create settings validation and migration
- [x] Add telemetry opt-in/out controls

## Secrets & Environment (FR-14)
- [x] Create SettingsSecrets component
- [x] Implement environment variables section:
  - OPENAI_API_KEY field
  - ANTHROPIC_API_KEY field  
  - Custom key-value pairs
- [x] Build secrets vault with username/password pairs
- [x] Add arbitrary API token storage
- [x] Implement masked input fields with "hold-to-reveal"
- [x] Create "Copy" buttons for secure copying

## Secret Storage Modes
- [x] Implement session-only storage mode
- [x] Build encrypted-at-rest storage with PBKDF2 + AES-GCM
- [x] Create passphrase input for encryption
- [x] Add storage mode selection UI
- [x] Handle storage mode switching
- [x] Implement passphrase validation and recovery

## Security Features
- [x] Add "Test Key" validation for OpenAI/Anthropic
- [x] Implement key validation with minimal API requests
- [x] Create auto-redaction system for logs/telemetry
- [x] Show last-used timestamps (not values)
- [x] Add "Clear all secrets" functionality
- [x] Implement origin boundary enforcement

## Export/Import Security
- [x] Exclude secrets from default exports
- [x] Add optional encrypted secrets export checkbox
- [x] Require passphrase for importing encrypted secrets
- [x] Validate import data format and schema
- [x] Handle import conflicts and merging
- [x] Add export/import audit logging

## Privacy & Data Protection
- [x] Implement local-first data architecture
- [x] Add user-controlled data deletion
- [x] Create data retention policies
- [x] Implement PII redaction in LLM prompts
- [x] Add privacy controls documentation
- [x] Build data portability features

## Network Security
- [x] Enforce TLS-only connections
- [x] Implement request timeouts and aborts
- [x] Add certificate validation controls
- [x] Handle network error boundaries
- [x] Implement rate limiting for API calls
- [x] Add network monitoring and alerts