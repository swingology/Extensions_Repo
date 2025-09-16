export interface Server {
  id: string
  name: string
  baseUrl: string
  environment?: string
  apiToken?: string
  headers?: Record<string, string>
  timeout?: number
  verifyTls?: boolean
  manualWebhooks?: ManualWebhook[]
  createdAt: number
  updatedAt: number
  lastConnectionTest?: number
  connectionStatus?: 'online' | 'offline' | 'error' | 'unauthorized'
}

export interface ManualWebhook {
  id: string
  name: string
  url: string
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
  defaultBody?: string
  headers?: Record<string, string>
}

export interface Workflow {
  id: string
  name: string
  active: boolean
  webhookUrl?: string
  tags?: string[]
  createdAt: string
  updatedAt: string
}

export interface WorkflowExecution {
  id: string
  workflowId: string
  status: 'success' | 'error' | 'running' | 'waiting'
  startedAt: string
  finishedAt?: string
  duration?: number
  errorMessage?: string
}

export interface QuickSlot {
  id: number // 1-6
  title: string
  serverId?: string
  workflowId?: string
  workflowRef?: {
    id?: string
    webhookUrl?: string
  }
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
  headers?: Record<string, string>
  defaultBody?: string
  confirmBeforeRun?: boolean
  isPinned?: boolean
  pinnedAt?: number
  lastRunAt?: number
  lastRunStatus?: 'success' | 'error'
  lastRunCode?: number
}

export interface Schedule {
  id: string
  serverId: string
  workflowRef: {
    id?: string
    webhookUrl?: string
  }
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
  headers?: Record<string, string>
  bodyTemplate?: string
  intervalSec: number
  enabled: boolean
  lastRunAt?: number
  lastRunStatus?: 'success' | 'error'
  lastRunCode?: number
  lastRunLatencyMs?: number
  nextRunAt?: number
  createdAt: number
}

export interface AsyncJob {
  id: string
  serverId: string
  workflowRef: {
    id?: string
    webhookUrl?: string
  }
  request: {
    url: string
    method: string
    headers: Record<string, string>
    body?: string
  }
  state: 'queued' | 'dispatching' | 'running' | 'completed' | 'failed' | 'stalled' | 'cancelled'
  attempts: number
  createdAt: number
  lastUpdateAt: number
  executionId?: string
  outcome?: {
    status: number
    statusText: string
    body?: string
    duration: number
  }
  // Enhanced properties
  lastHeartbeat?: number
  progress?: {
    stage: string
    percentage?: number
    message?: string
  }
  error?: {
    message: string
    code?: string
    recoverable: boolean
  }
  stallThreshold?: number
}

export interface ExtensionSettings {
  theme: 'system' | 'light' | 'dark'
  telemetryEnabled: boolean
  autoRefreshInterval?: number
  asyncExecutionMode: 'foreground' | 'background'
  stallThresholdMinutes: number
  maxConcurrentJobs: number
  secretsStorageMode: 'session' | 'encrypted'
  networkTimeoutMs: number
  enforceTlsOnly: boolean
  enableRateLimiting: boolean
  maxApiRequestsPerMinute: number
  enableDataDeletion: boolean
  piiRedactionEnabled: boolean
}

export interface SecretEntry {
  key: string
  value: string
  provider?: 'openai' | 'anthropic' | 'custom'
  lastUsedAt?: number
  createdAt: number
}

export interface SecretsVault {
  secrets: SecretEntry[]
  keyValuePairs: Record<string, string>
  storageMode: 'session' | 'encrypted'
  encryptionSalt?: string
  lastValidated?: {
    [key: string]: number
  }
}

export interface ExportData {
  version: number
  timestamp: number
  data: {
    servers?: Server[]
    schedules?: Schedule[] 
    quickSlots?: QuickSlot[]
    settings?: ExtensionSettings
  }
  includeSecrets: boolean
  encryptedSecrets?: string
}

export interface ImportValidationError {
  field: string
  message: string
  severity: 'error' | 'warning'
}

export interface NetworkSecurityConfig {
  tlsOnly: boolean
  requestTimeout: number
  certificateValidation: boolean
  rateLimitPerMinute: number
  allowedHosts?: string[]
}

export interface PrivacySettings {
  telemetryEnabled: boolean
  piiRedactionEnabled: boolean
  dataRetentionDays: number
  enableAuditLogging: boolean
}

// Chat Builder Types
export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
  model?: string
  tokenUsage?: {
    prompt: number
    completion: number
    total: number
  }
}

export interface ChatConversation {
  id: string
  messages: ChatMessage[]
  title?: string
  createdAt: number
  updatedAt: number
  provider: 'openai' | 'anthropic'
  model: string
}

export interface WorkflowArtifact {
  id: string
  name: string
  nodes: WorkflowNode[]
  connections: WorkflowConnection[]
  json: any
  description?: string
  tags?: string[]
}

export interface WorkflowNode {
  id: string
  name: string
  type: 'trigger' | 'action' | 'condition'
  nodeType: string
  position: [number, number]
  parameters: Record<string, any>
}

export interface WorkflowConnection {
  source: string
  sourceHandle: string
  target: string
  targetHandle: string
}

export interface LLMProvider {
  id: 'openai' | 'anthropic'
  name: string
  models: string[]
  defaultModel: string
}

// Telemetry Types
export interface TelemetryEvent {
  event: string
  timestamp: number
  data: Record<string, any>
  sessionId: string
}

export interface TelemetryConfig {
  enabled: boolean
  endpoint?: string
  batchSize: number
  flushInterval: number
}