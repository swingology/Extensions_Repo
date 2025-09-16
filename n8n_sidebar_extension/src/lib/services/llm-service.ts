import { SecretsService } from './secrets-service'
import { AuditService } from './audit-service'
import { PIIRedactionService } from './pii-redaction-service'
import { NetworkSecurityService } from './network-security-service'
import { ModelDiscoveryService } from './model-discovery-service'

export interface LLMProvider {
  id: 'openai' | 'anthropic'
  name: string
  models: string[]
  defaultModel: string
}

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

export interface LLMResponse {
  message: string
  workflow?: WorkflowArtifact
  tokenUsage?: {
    prompt: number
    completion: number
    total: number
  }
}

export class LLMService {
  private static instance: LLMService
  private secretsService: SecretsService
  private auditService: AuditService
  private piiService: PIIRedactionService
  private networkService: NetworkSecurityService
  private modelDiscovery: ModelDiscoveryService
  private rateLimitCache = new Map<string, number[]>()
  private conversationCache = new Map<string, ChatConversation>()
  
  static getInstance(): LLMService {
    if (!LLMService.instance) {
      LLMService.instance = new LLMService()
    }
    return LLMService.instance
  }

  constructor() {
    this.secretsService = SecretsService.getInstance()
    this.auditService = AuditService.getInstance()
    this.piiService = PIIRedactionService.getInstance()
    this.networkService = NetworkSecurityService.getInstance()
    this.modelDiscovery = ModelDiscoveryService.getInstance()
  }

  getProviders(): LLMProvider[] {
    return [
      {
        id: 'openai',
        name: 'OpenAI',
        models: ['gpt-4', 'gpt-4-turbo-preview', 'gpt-3.5-turbo'],
        defaultModel: 'gpt-4'
      },
      {
        id: 'anthropic',
        name: 'Anthropic',
        models: ['claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022', 'claude-3-opus-20240229', 'claude-3-haiku-20240307'],
        defaultModel: 'claude-3-5-sonnet-20241022'
      }
    ]
  }

  async getAvailableModels(provider: 'openai' | 'anthropic'): Promise<string[]> {
    try {
      // Check if we have API key first
      const apiKey = await this.getApiKey(provider)
      if (!apiKey) {
        return []
      }

      // Get models from discovery service
      const discoveredModels = await this.modelDiscovery.getAvailableModels(provider)
      if (discoveredModels.length > 0) {
        return discoveredModels.map(model => model.id)
      }

      // Fallback to old method if discovery service hasn't found any models yet
      if (provider === 'openai') {
        return await this.checkOpenAIModels(apiKey)
      } else {
        return await this.checkAnthropicModels(apiKey)
      }
    } catch (error) {
      console.warn(`Failed to check available models for ${provider}:`, error)
      // Fall back to static list if API check fails
      const providerConfig = this.getProviders().find(p => p.id === provider)
      return providerConfig?.models || []
    }
  }

  async refreshAvailableModels(): Promise<void> {
    await this.modelDiscovery.forceRefresh()
  }

  getModelDiscoveryStatus(): { lastPolled: number; isPolling: boolean } {
    return {
      lastPolled: this.modelDiscovery.getLastPolled(),
      isPolling: this.modelDiscovery.isCurrentlyPolling()
    }
  }

  private async checkOpenAIModels(apiKey: string): Promise<string[]> {
    try {
      const response = await fetch('https://api.openai.com/v1/models', {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        }
      })

      if (!response.ok) {
        throw new Error(`OpenAI API error: ${response.status}`)
      }

      const data = await response.json()
      const availableModels = data.data
        .filter((model: any) => model.id.includes('gpt'))
        .map((model: any) => model.id)
      
      // Filter to only models we support
      const supportedModels = ['gpt-4', 'gpt-4-turbo-preview', 'gpt-3.5-turbo']
      return supportedModels.filter(model => 
        availableModels.some((available: string) => available.includes(model.replace('-preview', '')))
      )
    } catch (error) {
      console.warn('Failed to fetch OpenAI models:', error)
      return ['gpt-4', 'gpt-4-turbo-preview', 'gpt-3.5-turbo'] // fallback
    }
  }

  private async checkAnthropicModels(apiKey: string): Promise<string[]> {
    // Anthropic doesn't have a public models endpoint, so we'll just validate the API key
    // and return our supported models if the key is valid
    try {
      const testResponse = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model: 'claude-3-haiku-20240307',
          max_tokens: 1,
          messages: [{ role: 'user', content: 'test' }]
        })
      })

      // If we get a response (even error), the API key is likely valid
      if (testResponse.status === 401) {
        return [] // Invalid API key
      }
      
      return ['claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022', 'claude-3-opus-20240229', 'claude-3-haiku-20240307']
    } catch (error) {
      console.warn('Failed to validate Anthropic API key:', error)
      return ['claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022', 'claude-3-opus-20240229', 'claude-3-haiku-20240307'] // fallback
    }
  }

  async sendMessage(
    conversationId: string, 
    message: string,
    options: {
      provider?: 'openai' | 'anthropic'
      model?: string
      generateWorkflow?: boolean
    } = {}
  ): Promise<LLMResponse> {
    const provider = options.provider || 'anthropic'
    const model = options.model || this.getProviders().find(p => p.id === provider)?.defaultModel!

    // Rate limiting check
    await this.checkRateLimit(provider)
    
    // Get API key
    const apiKey = await this.getApiKey(provider)
    if (!apiKey) {
      throw new Error(`${provider.toUpperCase()} API key not configured`)
    }

    // Sanitize message for logging
    const sanitizedMessage = this.piiService.redactText(message).redactedText
    
    // Audit log
    await this.auditService.logDataEvent('llm_request', {
      provider,
      model,
      messageLength: message.length,
      conversationId: conversationId.substring(0, 8) + '...',
      sanitizedContent: sanitizedMessage.substring(0, 100) + '...'
    })

    try {
      // Get conversation context
      const conversation = await this.getConversation(conversationId)
      const systemPrompt = this.buildSystemPrompt(options.generateWorkflow)
      
      let response: LLMResponse
      
      if (provider === 'openai') {
        response = await this.callOpenAI(apiKey, message, conversation, model, systemPrompt)
      } else {
        response = await this.callAnthropic(apiKey, message, conversation, model, systemPrompt)
      }

      // Update conversation
      const userMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        content: message,
        timestamp: Date.now()
      }

      const assistantMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: response.message,
        timestamp: Date.now(),
        model,
        tokenUsage: response.tokenUsage
      }

      conversation.messages.push(userMessage, assistantMessage)
      conversation.updatedAt = Date.now()
      conversation.provider = provider
      conversation.model = model

      await this.saveConversation(conversation)

      // Log successful response
      await this.auditService.logDataEvent('llm_response', {
        provider,
        model,
        responseLength: response.message.length,
        hasWorkflow: !!response.workflow,
        tokenUsage: response.tokenUsage
      })

      return response

    } catch (error) {
      await this.auditService.logSecurityEvent('llm_api_error', {
        provider,
        error: error instanceof Error ? error.message : String(error)
      }, 'error')
      throw error
    }
  }

  private async callOpenAI(
    apiKey: string,
    message: string,
    conversation: ChatConversation,
    model: string,
    systemPrompt: string
  ): Promise<LLMResponse> {
    const messages = [
      { role: 'system', content: systemPrompt },
      ...conversation.messages.slice(-10).map(m => ({ // Keep last 10 messages for context
        role: m.role,
        content: m.content
      })),
      { role: 'user', content: message }
    ]

    const response = await this.networkService.secureRequest({
      url: 'https://api.openai.com/v1/chat/completions',
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: 2048,
        temperature: 0.7,
        top_p: 1
      })
    }, {
      theme: 'system',
      telemetryEnabled: false,
      asyncExecutionMode: 'background',
      stallThresholdMinutes: 5,
      maxConcurrentJobs: 2,
      secretsStorageMode: 'session',
      enforceTlsOnly: true,
      networkTimeoutMs: 30000,
      enableRateLimiting: true,
      maxApiRequestsPerMinute: 60,
      enableDataDeletion: true,
      piiRedactionEnabled: true
    })

    if (!response.ok) {
      throw new Error(`OpenAI API error: ${response.status} ${response.statusText}`)
    }

    const data = await response.json()
    const content = data.choices[0].message.content

    return {
      message: content,
      workflow: this.extractWorkflowFromResponse(content),
      tokenUsage: {
        prompt: data.usage?.prompt_tokens || 0,
        completion: data.usage?.completion_tokens || 0,
        total: data.usage?.total_tokens || 0
      }
    }
  }

  private async callAnthropic(
    apiKey: string,
    message: string,
    conversation: ChatConversation,
    model: string,
    systemPrompt: string
  ): Promise<LLMResponse> {
    const messages = [
      ...conversation.messages.slice(-10).map(m => ({ // Keep last 10 messages for context
        role: m.role,
        content: m.content
      })),
      { role: 'user', content: message }
    ]

    const response = await this.networkService.secureRequest({
      url: 'https://api.anthropic.com/v1/messages',
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'Content-Type': 'application/json',
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        system: systemPrompt,
        messages
      })
    }, {
      theme: 'system',
      telemetryEnabled: false,
      asyncExecutionMode: 'background',
      stallThresholdMinutes: 5,
      maxConcurrentJobs: 2,
      secretsStorageMode: 'session',
      enforceTlsOnly: true,
      networkTimeoutMs: 30000,
      enableRateLimiting: true,
      maxApiRequestsPerMinute: 60,
      enableDataDeletion: true,
      piiRedactionEnabled: true
    })

    if (!response.ok) {
      throw new Error(`Anthropic API error: ${response.status} ${response.statusText}`)
    }

    const data = await response.json()
    const content = data.content[0].text

    return {
      message: content,
      workflow: this.extractWorkflowFromResponse(content),
      tokenUsage: {
        prompt: data.usage?.input_tokens || 0,
        completion: data.usage?.output_tokens || 0,
        total: (data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0)
      }
    }
  }

  private buildSystemPrompt(generateWorkflow: boolean = true): string {
    const basePrompt = `You are a helpful AI assistant specialized in creating n8n workflows. You help users build automation workflows by understanding their requirements and generating appropriate n8n workflow configurations.`

    if (generateWorkflow) {
      return basePrompt + `

When creating workflows, please follow these guidelines:
1. Use standard n8n node types (HTTP Request, Webhook, Email, Slack, etc.)
2. Provide clear, descriptive node names
3. Include proper error handling where appropriate
4. Consider security best practices
5. Keep workflows simple and focused on the specific use case

If you generate a workflow, please format it as JSON enclosed in \`\`\`json code blocks, with this structure:
{
  "name": "Workflow Name",
  "description": "Brief description",
  "nodes": [
    {
      "id": "unique-id",
      "name": "Node Name",
      "type": "n8n-node-type",
      "position": [x, y],
      "parameters": {
        // node-specific parameters
      }
    }
  ],
  "connections": [
    {
      "source": "source-node-id",
      "sourceHandle": "main",
      "target": "target-node-id", 
      "targetHandle": "main"
    }
  ]
}

Always explain the workflow logic clearly before showing the JSON.`
    }

    return basePrompt
  }

  extractWorkflowFromResponse(content: string): WorkflowArtifact | undefined {
    const jsonBlockRegex = /```json\s*([\s\S]*?)\s*```/
    const match = content.match(jsonBlockRegex)
    
    if (!match) return undefined
    
    try {
      const workflowData = JSON.parse(match[1])
      
      // Validate basic structure
      if (!workflowData.name || !Array.isArray(workflowData.nodes)) {
        return undefined
      }

      // Convert to our WorkflowArtifact structure
      const artifact: WorkflowArtifact = {
        id: crypto.randomUUID(),
        name: workflowData.name,
        description: workflowData.description,
        nodes: workflowData.nodes.map((node: any) => ({
          id: node.id || crypto.randomUUID(),
          name: node.name || 'Unnamed Node',
          type: this.inferNodeType(node.type),
          nodeType: node.type,
          position: node.position || [0, 0],
          parameters: node.parameters || {}
        })),
        connections: workflowData.connections || [],
        json: workflowData,
        tags: workflowData.tags || []
      }

      return artifact
    } catch (error) {
      console.warn('Failed to parse workflow JSON:', error)
      return undefined
    }
  }

  private inferNodeType(nodeType: string): 'trigger' | 'action' | 'condition' {
    const triggers = ['webhook', 'cron', 'interval', 'email-trigger', 'file-trigger']
    const conditions = ['if', 'switch', 'filter']
    
    const lowerType = nodeType.toLowerCase()
    
    if (triggers.some(t => lowerType.includes(t))) return 'trigger'
    if (conditions.some(c => lowerType.includes(c))) return 'condition'
    return 'action'
  }

  private async getApiKey(provider: 'openai' | 'anthropic'): Promise<string | null> {
    const keyName = provider === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY'
    return await this.secretsService.getSecret(keyName)
  }

  private async checkRateLimit(provider: 'openai' | 'anthropic'): Promise<void> {
    const now = Date.now()
    const windowMs = 60 * 1000 // 1 minute
    const maxRequests = provider === 'openai' ? 60 : 50 // Different limits per provider
    
    const requests = this.rateLimitCache.get(provider) || []
    const recentRequests = requests.filter(time => now - time < windowMs)
    
    if (recentRequests.length >= maxRequests) {
      throw new Error(`Rate limit exceeded for ${provider}. Try again later.`)
    }
    
    recentRequests.push(now)
    this.rateLimitCache.set(provider, recentRequests)
  }

  async createConversation(title?: string): Promise<string> {
    const conversationId = crypto.randomUUID()
    const conversation: ChatConversation = {
      id: conversationId,
      messages: [],
      title: title || 'New Conversation',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      provider: 'anthropic',
      model: 'claude-3-5-sonnet-20241022'
    }
    
    await this.saveConversation(conversation)
    return conversationId
  }

  async getConversation(id: string): Promise<ChatConversation> {
    if (this.conversationCache.has(id)) {
      return this.conversationCache.get(id)!
    }

    const { conversations = {} } = await chrome.storage.local.get('conversations')
    const conversation = conversations[id]
    
    if (!conversation) {
      // Create new conversation if not found
      const newConversation: ChatConversation = {
        id,
        messages: [],
        title: 'New Conversation',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        provider: 'anthropic',
        model: 'claude-3-5-sonnet-20241022'
      }
      
      this.conversationCache.set(id, newConversation)
      return newConversation
    }

    this.conversationCache.set(id, conversation)
    return conversation
  }

  async saveConversation(conversation: ChatConversation): Promise<void> {
    const { conversations = {} } = await chrome.storage.local.get('conversations')
    conversations[conversation.id] = conversation
    
    await chrome.storage.local.set({ conversations })
    this.conversationCache.set(conversation.id, conversation)
  }

  async listConversations(): Promise<ChatConversation[]> {
    const { conversations = {} } = await chrome.storage.local.get('conversations')
    return (Object.values(conversations) as ChatConversation[]).sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async deleteConversation(id: string): Promise<void> {
    const { conversations = {} } = await chrome.storage.local.get('conversations')
    delete conversations[id]
    
    await chrome.storage.local.set({ conversations })
    this.conversationCache.delete(id)
    
    await this.auditService.logDataEvent('conversation_deleted', { conversationId: id.substring(0, 8) + '...' })
  }

  async exportConversation(id: string): Promise<string> {
    const conversation = await this.getConversation(id)
    
    // Redact PII from exported conversation
    const sanitizedConversation = {
      ...conversation,
      messages: conversation.messages.map(msg => ({
        ...msg,
        content: this.piiService.redactText(msg.content).redactedText
      }))
    }
    
    return JSON.stringify(sanitizedConversation, null, 2)
  }

  clearRateLimit(provider?: 'openai' | 'anthropic'): void {
    if (provider) {
      this.rateLimitCache.delete(provider)
    } else {
      this.rateLimitCache.clear()
    }
  }
}