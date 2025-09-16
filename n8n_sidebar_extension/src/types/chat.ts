// Enhanced Chat Types for the improved chat system

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: number
  model?: string
  tokenUsage?: TokenUsage
  metadata?: MessageMetadata
  attachments?: MessageAttachment[]
  workflow?: WorkflowArtifact
  toolCalls?: ToolCall[]
  editHistory?: MessageEdit[]
}

export interface MessageMetadata {
  conversationId: string
  parentMessageId?: string
  isRegenerating?: boolean
  regenerationCount?: number
  temperature?: number
  maxTokens?: number
  provider?: 'openai' | 'anthropic'
  responseTime?: number
  cost?: {
    inputTokens: number
    outputTokens: number
    estimatedCost: number
  }
}

export interface MessageAttachment {
  id: string
  type: 'image' | 'file' | 'url' | 'workflow'
  name: string
  url?: string
  data?: string
  mimeType?: string
  size?: number
}

export interface MessageEdit {
  id: string
  timestamp: number
  previousContent: string
  newContent: string
  reason?: string
}

export interface TokenUsage {
  prompt: number
  completion: number
  total: number
}

export interface ToolCall {
  id: string
  name: string
  parameters: Record<string, any>
  result?: ToolCallResult
  status: 'pending' | 'running' | 'completed' | 'failed'
  timestamp: number
  duration?: number
}

export interface ToolCallResult {
  success: boolean
  data?: any
  error?: string
  metadata?: Record<string, any>
}

export interface Conversation {
  id: string
  title: string
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
  provider: 'openai' | 'anthropic'
  model: string
  metadata: ConversationMetadata
  settings: ConversationSettings
  tags: string[]
  folderId?: string
  isArchived: boolean
  isFavorite: boolean
  shareConfig?: ConversationShareConfig
}

export interface ConversationMetadata {
  messageCount: number
  totalTokens: number
  estimatedCost: number
  lastActivity: number
  workflowsGenerated: number
  toolCallsExecuted: number
  averageResponseTime: number
  mostUsedModel: string
  topics: string[]
  complexity: 'simple' | 'moderate' | 'complex'
}

export interface ConversationSettings {
  temperature: number
  maxTokens: number
  systemPrompt?: string
  autoSave: boolean
  enableTools: boolean
  enableWorkflowGeneration: boolean
  workflowUploadServer?: string
  preferredModel?: string
  customInstructions?: string
}

export interface ConversationShareConfig {
  isShared: boolean
  shareId: string
  shareMode: 'read' | 'comment' | 'edit'
  expiresAt?: number
  password?: string
  allowedUsers?: string[]
}

export interface ConversationFolder {
  id: string
  name: string
  description?: string
  parentId?: string
  color?: string
  icon?: string
  createdAt: number
  updatedAt: number
  conversationIds: string[]
  isExpanded: boolean
  sortOrder: number
}

export interface ConversationTemplate {
  id: string
  name: string
  description: string
  category: string
  systemPrompt: string
  initialMessages: Partial<ChatMessage>[]
  settings: Partial<ConversationSettings>
  tags: string[]
  isBuiltIn: boolean
  createdAt: number
  updatedAt: number
  usageCount: number
  rating: number
  author?: string
}

export interface ChatState {
  conversations: Record<string, Conversation>
  folders: Record<string, ConversationFolder>
  templates: Record<string, ConversationTemplate>
  activeConversationId?: string
  searchQuery: string
  selectedFolderId?: string
  viewMode: 'list' | 'grid' | 'compact'
  sortBy: 'recent' | 'alphabetical' | 'created' | 'tokens'
  sortOrder: 'asc' | 'desc'
  filters: ChatFilters
  isLoading: boolean
  error?: string
}

export interface ChatFilters {
  providers: ('openai' | 'anthropic')[]
  tags: string[]
  dateRange?: {
    start: number
    end: number
  }
  hasWorkflows: boolean
  hasTools: boolean
  minTokens?: number
  maxTokens?: number
  complexity?: ('simple' | 'moderate' | 'complex')[]
}

export interface ChatSettings {
  defaultProvider: 'openai' | 'anthropic'
  defaultModel: string
  defaultTemperature: number
  defaultMaxTokens: number
  autoSave: boolean
  showTokenUsage: boolean
  showCosts: boolean
  enableMarkdown: boolean
  enableCodeHighlighting: boolean
  enableAutoComplete: boolean
  messagePageSize: number
  exportFormat: 'json' | 'markdown' | 'txt'
  backupFrequency: 'never' | 'daily' | 'weekly' | 'monthly'
  retentionDays: number
  enableAnalytics: boolean
}

export interface ConversationExport {
  version: string
  exportedAt: number
  conversation: Conversation
  includeAttachments: boolean
  includeMetadata: boolean
  format: 'json' | 'markdown' | 'txt'
  checksum?: string
}

export interface ConversationImport {
  data: ConversationExport
  options: {
    mergeWithExisting: boolean
    preserveIds: boolean
    updateExisting: boolean
    importAttachments: boolean
  }
}

export interface ConversationSearchResult {
  conversationId: string
  messageId?: string
  title: string
  snippet: string
  score: number
  highlightedText?: string
  matchType: 'title' | 'content' | 'tags' | 'metadata'
}

export interface ConversationAnalytics {
  totalConversations: number
  totalMessages: number
  totalTokens: number
  totalCost: number
  averageConversationLength: number
  mostUsedProvider: string
  mostUsedModel: string
  topTopics: Array<{ topic: string; count: number }>
  usageByDay: Array<{ date: string; messages: number; tokens: number }>
  costByProvider: Record<string, number>
  workflowsGenerated: number
  toolCallsExecuted: number
  averageResponseTime: number
  userSatisfactionScore?: number
}

// Workflow related types (extending existing)
export interface WorkflowArtifact {
  id: string
  name: string
  description?: string
  nodes: WorkflowNode[]
  connections: WorkflowConnection[]
  json: any
  tags: string[]
  complexity: 'simple' | 'moderate' | 'complex'
  estimatedRuntime?: number
  requiredCredentials?: string[]
  version: string
  createdAt: number
  updatedAt: number
  generatedFromMessageId?: string
  validationStatus?: 'valid' | 'invalid' | 'warning'
  validationResults?: ValidationResult[]
}

export interface WorkflowNode {
  id: string
  name: string
  type: 'trigger' | 'action' | 'condition'
  nodeType: string
  position: [number, number]
  parameters: Record<string, any>
  description?: string
  documentation?: string
  requiredCredentials?: string[]
}

export interface WorkflowConnection {
  source: string
  sourceHandle: string
  target: string
  targetHandle: string
  label?: string
}

export interface ValidationResult {
  severity: 'error' | 'warning' | 'info'
  message: string
  nodeId?: string
  field?: string
  fix?: string
}

// MCP related types
export interface MCPTool {
  name: string
  description: string
  parameters: Record<string, any>
  provider: string
  category: 'n8n' | 'browser' | 'playwright' | 'custom'
  isAvailable: boolean
  permissions: string[]
  version: string
}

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

export interface MCPExecution {
  id: string
  toolName: string
  provider: string
  parameters: Record<string, any>
  result?: any
  error?: string
  startTime: number
  endTime?: number
  duration?: number
  status: 'pending' | 'running' | 'completed' | 'failed'
}