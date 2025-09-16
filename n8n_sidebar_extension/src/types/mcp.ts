// MCP (Model Context Protocol) Types

export interface MCPMessage {
  id: string
  method: string
  params?: any
  result?: any
  error?: MCPError
  timestamp: number
}

export interface MCPError {
  code: number
  message: string
  data?: any
}

export interface MCPCapability {
  name: string
  version: string
  description: string
  methods: string[]
  notifications: string[]
}

export interface MCPServer {
  id: string
  name: string
  version: string
  capabilities: MCPCapability[]
  transport: MCPTransport
  status: 'disconnected' | 'connecting' | 'connected' | 'error'
  lastHeartbeat?: number
  config: MCPServerConfig
}

export interface MCPTransport {
  type: 'stdio' | 'websocket' | 'http'
  config: Record<string, any>
}

export interface MCPServerConfig {
  command?: string
  args?: string[]
  env?: Record<string, string>
  url?: string
  timeout?: number
  retryAttempts?: number
  heartbeatInterval?: number
}

export interface MCPTool {
  name: string
  description: string
  inputSchema: MCPToolSchema
  outputSchema?: MCPToolSchema
  examples?: MCPToolExample[]
  category: string
  tags: string[]
  isAsync: boolean
  requiresAuth: boolean
  rateLimit?: {
    requests: number
    window: number // milliseconds
  }
}

export interface MCPToolSchema {
  type: 'object' | 'array' | 'string' | 'number' | 'boolean'
  properties?: Record<string, MCPToolSchema>
  items?: MCPToolSchema
  required?: string[]
  description?: string
  enum?: any[]
  default?: any
}

export interface MCPToolExample {
  name: string
  description: string
  input: any
  expectedOutput: any
}

export interface MCPToolCall {
  id: string
  toolName: string
  parameters: Record<string, any>
  context?: MCPToolContext
  metadata?: Record<string, any>
}

export interface MCPToolContext {
  conversationId: string
  messageId: string
  userId?: string
  sessionId: string
  timestamp: number
  userAgent?: string
  environment: 'development' | 'staging' | 'production'
}

export interface MCPToolResult {
  success: boolean
  data?: any
  error?: MCPError
  metadata?: {
    executionTime: number
    tokensUsed?: number
    cost?: number
    cacheHit?: boolean
    warnings?: string[]
  }
  artifacts?: MCPArtifact[]
}

export interface MCPArtifact {
  id: string
  type: 'text' | 'image' | 'file' | 'url' | 'json' | 'workflow'
  name: string
  content: any
  mimeType?: string
  size?: number
  metadata?: Record<string, any>
}

// Specific MCP Provider Types

// n8n MCP Provider
export interface N8nMCPConfig {
  serverUrl: string
  apiKey: string
  timeout: number
  enableWorkflowGeneration: boolean
  enableWorkflowExecution: boolean
  enableNodeDocumentation: boolean
}

export interface N8nWorkflowOperation {
  type: 'create' | 'update' | 'delete' | 'execute' | 'get' | 'list'
  workflowId?: string
  workflowData?: any
  parameters?: Record<string, any>
}

export interface N8nExecutionResult {
  executionId: string
  status: 'success' | 'error' | 'running' | 'waiting'
  data?: any
  error?: string
  startTime: number
  endTime?: number
  duration?: number
}

// Browser MCP Provider
export interface BrowserMCPConfig {
  headless: boolean
  timeout: number
  viewport: {
    width: number
    height: number
  }
  userAgent?: string
  enableScreenshots: boolean
  enableRecording: boolean
}

export interface BrowserAction {
  type: 'navigate' | 'click' | 'type' | 'scroll' | 'wait' | 'screenshot' | 'extract'
  selector?: string
  text?: string
  url?: string
  options?: Record<string, any>
  timeout?: number
}

export interface BrowserResult {
  success: boolean
  data?: any
  screenshot?: string
  html?: string
  error?: string
  executionTime: number
  pageInfo?: {
    url: string
    title: string
    status: number
  }
}

// Playwright MCP Provider
export interface PlaywrightMCPConfig {
  browser: 'chromium' | 'firefox' | 'webkit'
  headless: boolean
  slowMo?: number
  timeout: number
  viewport?: {
    width: number
    height: number
  }
  enableTracing: boolean
  enableVideo: boolean
}

export interface PlaywrightScript {
  id: string
  name: string
  description: string
  code: string
  parameters: Record<string, any>
  browser?: 'chromium' | 'firefox' | 'webkit'
  tags: string[]
  createdAt: number
  updatedAt: number
}

export interface PlaywrightExecution {
  scriptId: string
  parameters: Record<string, any>
  browser: 'chromium' | 'firefox' | 'webkit'
  options: {
    headless: boolean
    timeout: number
    screenshot: boolean
    video: boolean
    trace: boolean
  }
}

// MCP Client Management
export interface MCPClient {
  id: string
  server: MCPServer
  tools: MCPTool[]
  isConnected: boolean
  lastError?: MCPError
  statistics: MCPClientStats
}

export interface MCPClientStats {
  toolCallsTotal: number
  toolCallsSuccess: number
  toolCallsError: number
  averageExecutionTime: number
  totalExecutionTime: number
  lastToolCall?: number
  bytesTransferred: number
  messagesExchanged: number
}

// Forward declaration
export interface MCPProvider {
  id: string
  name: string
  description: string
  version: string
  isConnected: boolean
  capabilities: string[]
  tools: MCPTool[]
  config: Record<string, any>
  lastHeartbeat?: number
}

export interface MCPRegistry {
  providers: Record<string, MCPProvider>
  tools: Record<string, MCPTool>
  servers: Record<string, MCPServer>
  clients: Record<string, MCPClient>
  config: MCPRegistryConfig
}

export interface MCPRegistryConfig {
  enableAutoDiscovery: boolean
  heartbeatInterval: number
  connectionTimeout: number
  maxRetryAttempts: number
  enableCaching: boolean
  cacheSize: number
  enableMetrics: boolean
  logLevel: 'debug' | 'info' | 'warn' | 'error'
}

// MCP Events
export interface MCPEvent {
  id: string
  type: 'server_connected' | 'server_disconnected' | 'tool_registered' | 'tool_called' | 'error'
  serverId?: string
  toolName?: string
  data?: any
  error?: MCPError
  timestamp: number
}

export interface MCPEventHandler {
  type: MCPEvent['type']
  handler: (event: MCPEvent) => void | Promise<void>
}

// MCP Security
export interface MCPPermission {
  tool: string
  action: 'execute' | 'read' | 'write'
  resource?: string
  conditions?: Record<string, any>
}

export interface MCPSecurityPolicy {
  permissions: MCPPermission[]
  rateLimits: Record<string, {
    requests: number
    window: number
  }>
  allowedOrigins: string[]
  requiresAuth: boolean
  maxExecutionTime: number
  maxMemoryUsage: number
}