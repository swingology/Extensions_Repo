import { SecretsService } from './secrets-service'
import { AuditService } from './audit-service'
import { PIIRedactionService } from './pii-redaction-service'
// import { NetworkSecurityService } from './network-security-service'
import { ConversationManager } from './conversation-manager'
import { ModelDiscoveryService } from './model-discovery-service'
import { 
  ChatMessage, 
  ConversationSettings,
  TokenUsage,
  ToolCall,
  ToolCallResult,
  MessageAttachment,
  WorkflowArtifact
} from '@/types/chat'

export interface LLMProvider {
  id: 'openai' | 'anthropic'
  name: string
  models: LLMModel[]
  defaultModel: string
  supportedFeatures: LLMFeature[]
}

export interface LLMModel {
  id: string
  name: string
  contextLength: number
  maxOutput: number
  costPer1kInput: number
  costPer1kOutput: number
  supportsStreaming: boolean
  supportsTools: boolean
  supportsVision: boolean
  description?: string
}

export interface LLMFeature {
  name: string
  description: string
  supported: boolean
}

export interface LLMRequestOptions {
  provider?: 'openai' | 'anthropic'
  model?: string
  temperature?: number
  maxTokens?: number
  topP?: number
  frequencyPenalty?: number
  presencePenalty?: number
  systemPrompt?: string
  generateWorkflow?: boolean
  enableTools?: boolean
  enableStreaming?: boolean
  contextWindow?: number
  customInstructions?: string
  attachments?: MessageAttachment[]
  toolChoice?: 'auto' | 'none' | string
}

export interface LLMResponse {
  message: string
  workflow?: WorkflowArtifact
  tokenUsage: TokenUsage
  metadata: {
    responseTime: number
    model: string
    provider: string
    cost: number
    cached: boolean
    reasoning?: string
    confidence?: number
    sources?: string[]
  }
  toolCalls?: ToolCall[]
  attachments?: MessageAttachment[]
  followUpQuestions?: string[]
}

export interface StreamingResponse {
  messageId: string
  content: string
  isComplete: boolean
  tokenUsage?: TokenUsage
  metadata?: LLMResponse['metadata']
}

export interface ConversationContext {
  messages: ChatMessage[]
  settings: ConversationSettings
  metadata: {
    totalTokens: number
    averageResponseTime: number
    topicKeywords: string[]
    userPreferences: Record<string, any>
  }
}

export class EnhancedLLMService {
  private static instance: EnhancedLLMService
  private secretsService: SecretsService
  private auditService: AuditService
  private piiService: PIIRedactionService
  private conversationManager: ConversationManager
  private modelDiscovery: ModelDiscoveryService
  
  private rateLimitCache = new Map<string, number[]>()
  private responseCache = new Map<string, { response: LLMResponse; timestamp: number }>()
  
  static getInstance(): EnhancedLLMService {
    if (!EnhancedLLMService.instance) {
      EnhancedLLMService.instance = new EnhancedLLMService()
    }
    return EnhancedLLMService.instance
  }

  private constructor() {
    this.secretsService = SecretsService.getInstance()
    this.auditService = AuditService.getInstance()
    this.piiService = PIIRedactionService.getInstance()
    this.conversationManager = ConversationManager.getInstance()
    this.modelDiscovery = ModelDiscoveryService.getInstance()
  }

  getProviders(): LLMProvider[] {
    return [
      {
        id: 'openai',
        name: 'OpenAI',
        models: [
          {
            id: 'gpt-4',
            name: 'GPT-4',
            contextLength: 8192,
            maxOutput: 4096,
            costPer1kInput: 0.03,
            costPer1kOutput: 0.06,
            supportsStreaming: true,
            supportsTools: true,
            supportsVision: false,
            description: 'Most capable GPT-4 model'
          },
          {
            id: 'gpt-4-turbo-preview',
            name: 'GPT-4 Turbo',
            contextLength: 128000,
            maxOutput: 4096,
            costPer1kInput: 0.01,
            costPer1kOutput: 0.03,
            supportsStreaming: true,
            supportsTools: true,
            supportsVision: true,
            description: 'Latest GPT-4 with larger context window'
          },
          {
            id: 'gpt-3.5-turbo',
            name: 'GPT-3.5 Turbo',
            contextLength: 16385,
            maxOutput: 4096,
            costPer1kInput: 0.001,
            costPer1kOutput: 0.002,
            supportsStreaming: true,
            supportsTools: true,
            supportsVision: false,
            description: 'Fast and efficient model'
          }
        ],
        defaultModel: 'gpt-4',
        supportedFeatures: [
          { name: 'Streaming', description: 'Real-time response streaming', supported: true },
          { name: 'Tools', description: 'Function calling and tool use', supported: true },
          { name: 'Vision', description: 'Image understanding', supported: true },
          { name: 'Custom Instructions', description: 'Persistent user instructions', supported: true }
        ]
      },
      {
        id: 'anthropic',
        name: 'Anthropic',
        models: [
          {
            id: 'claude-3-5-sonnet-20241022',
            name: 'Claude 3.5 Sonnet',
            contextLength: 200000,
            maxOutput: 8192,
            costPer1kInput: 0.003,
            costPer1kOutput: 0.015,
            supportsStreaming: true,
            supportsTools: true,
            supportsVision: true,
            description: 'Latest Claude 3.5 Sonnet with enhanced capabilities'
          },
          {
            id: 'claude-3-5-haiku-20241022',
            name: 'Claude 3.5 Haiku',
            contextLength: 200000,
            maxOutput: 8192,
            costPer1kInput: 0.001,
            costPer1kOutput: 0.005,
            supportsStreaming: true,
            supportsTools: true,
            supportsVision: true,
            description: 'Fast and efficient Claude 3.5 model'
          },
          {
            id: 'claude-3-opus-20240229',
            name: 'Claude 3 Opus',
            contextLength: 200000,
            maxOutput: 4096,
            costPer1kInput: 0.015,
            costPer1kOutput: 0.075,
            supportsStreaming: true,
            supportsTools: true,
            supportsVision: true,
            description: 'Most capable Claude 3 model for complex reasoning'
          },
          {
            id: 'claude-3-haiku-20240307',
            name: 'Claude 3 Haiku',
            contextLength: 200000,
            maxOutput: 4096,
            costPer1kInput: 0.00025,
            costPer1kOutput: 0.00125,
            supportsStreaming: true,
            supportsTools: true,
            supportsVision: true,
            description: 'Fast and economical Claude 3 model'
          }
        ],
        defaultModel: 'claude-3-5-sonnet-20241022',
        supportedFeatures: [
          { name: 'Streaming', description: 'Real-time response streaming', supported: true },
          { name: 'Tools', description: 'Tool use and function calling', supported: true },
          { name: 'Vision', description: 'Image and document analysis', supported: true },
          { name: 'Large Context', description: 'Up to 200k token context', supported: true }
        ]
      }
    ]
  }

  getModel(provider: string, modelId: string): LLMModel | undefined {
    const providerData = this.getProviders().find(p => p.id === provider)
    return providerData?.models.find(m => m.id === modelId)
  }

  async getAvailableModels(provider?: 'openai' | 'anthropic'): Promise<LLMModel[]> {
    const discoveredModels = await this.modelDiscovery.getAvailableModels(provider)
    
    // Convert discovered models to LLMModel format
    const convertedModels: LLMModel[] = discoveredModels.map(model => ({
      id: model.id,
      name: model.name,
      contextLength: model.contextLength,
      maxOutput: model.maxOutput,
      costPer1kInput: model.costPer1kInput,
      costPer1kOutput: model.costPer1kOutput,
      supportsStreaming: model.supportsStreaming,
      supportsTools: model.supportsTools,
      supportsVision: model.supportsVision,
      description: model.description
    }))

    // If no discovered models, fall back to static list
    if (convertedModels.length === 0) {
      const providers = this.getProviders()
      if (provider) {
        const providerData = providers.find(p => p.id === provider)
        return providerData?.models || []
      } else {
        return providers.flatMap(p => p.models)
      }
    }

    return convertedModels
  }

  async refreshModels(): Promise<void> {
    await this.modelDiscovery.forceRefresh()
  }

  async sendMessage(
    conversationId: string, 
    message: string,
    options: LLMRequestOptions = {}
  ): Promise<LLMResponse> {
    const startTime = Date.now()
    
    // Merge with conversation settings
    const conversation = await this.conversationManager.getConversation(conversationId)
    const settings = conversation?.settings || {}
    
    const finalOptions: Required<LLMRequestOptions> = {
      provider: options.provider || 'anthropic',
      model: options.model || 'claude-3-5-sonnet-20241022',
      temperature: options.temperature ?? (settings as any)?.temperature ?? 0.7,
      maxTokens: options.maxTokens ?? (settings as any)?.maxTokens ?? 2048,
      topP: options.topP ?? 1.0,
      frequencyPenalty: options.frequencyPenalty ?? 0,
      presencePenalty: options.presencePenalty ?? 0,
      systemPrompt: options.systemPrompt ?? (settings as any)?.systemPrompt ?? '',
      generateWorkflow: options.generateWorkflow ?? (settings as any)?.enableWorkflowGeneration ?? true,
      enableTools: options.enableTools ?? (settings as any)?.enableTools ?? true,
      enableStreaming: options.enableStreaming ?? false,
      contextWindow: options.contextWindow ?? 10,
      customInstructions: options.customInstructions ?? (settings as any)?.customInstructions ?? '',
      attachments: options.attachments ?? [],
      toolChoice: options.toolChoice ?? 'auto'
    }

    // Check cache first
    const cacheKey = this.generateCacheKey(conversationId, message, finalOptions)
    if (this.shouldUseCache(cacheKey)) {
      const cached = this.responseCache.get(cacheKey)!
      cached.response.metadata.cached = true
      return cached.response
    }

    // Rate limiting check
    await this.checkRateLimit(finalOptions.provider)
    
    // Get API key
    const apiKey = await this.getApiKey(finalOptions.provider)
    if (!apiKey) {
      throw new Error(`${finalOptions.provider.toUpperCase()} API key not configured`)
    }

    // Build context
    const context = await this.buildContext(conversationId, finalOptions)
    
    // Sanitize message for logging
    const sanitizedMessage = this.piiService.redactText(message).redactedText
    
    // Audit log
    await this.auditService.logDataEvent('llm_request', {
      provider: finalOptions.provider,
      model: finalOptions.model,
      messageLength: message.length,
      conversationId: conversationId.substring(0, 8) + '...',
      sanitizedContent: sanitizedMessage.substring(0, 100) + '...',
      options: this.sanitizeOptions(finalOptions)
    })

    try {
      let response: LLMResponse
      
      if (finalOptions.provider === 'openai') {
        response = await this.callOpenAI(apiKey, message, context, finalOptions)
      } else {
        response = await this.callAnthropic(apiKey, message, context, finalOptions)
      }

      // Calculate cost and response time
      const responseTime = Date.now() - startTime
      const model = this.getModel(finalOptions.provider, finalOptions.model)
      const cost = this.calculateCost(response.tokenUsage, model!)
      
      response.metadata.responseTime = responseTime
      response.metadata.cost = cost
      response.metadata.cached = false

      // Add message to conversation
      await this.conversationManager.addMessage(conversationId, {
        role: 'user',
        content: message,
        attachments: finalOptions.attachments
      })

      await this.conversationManager.addMessage(conversationId, {
        role: 'assistant',
        content: response.message,
        tokenUsage: response.tokenUsage,
        workflow: response.workflow,
        toolCalls: response.toolCalls,
        attachments: response.attachments,
        metadata: {
          conversationId,
          isRegenerating: false,
          regenerationCount: 0
        }
      })

      // Cache response
      this.cacheResponse(cacheKey, response)

      // Log successful response
      await this.auditService.logDataEvent('llm_response', {
        provider: finalOptions.provider,
        model: finalOptions.model,
        responseLength: response.message.length,
        hasWorkflow: !!response.workflow,
        tokenUsage: response.tokenUsage,
        responseTime,
        cost
      })

      return response

    } catch (error) {
      await this.auditService.logSecurityEvent('llm_api_error', {
        provider: finalOptions.provider,
        error: error instanceof Error ? error.message : String(error)
      }, 'error')
      throw error
    }
  }

  async sendMessageStreaming(
    conversationId: string,
    message: string,
    options: LLMRequestOptions = {},
    onChunk: (chunk: StreamingResponse) => void
  ): Promise<void> {
    // Implementation for streaming responses
    const messageId = crypto.randomUUID()
    let accumulatedContent = ''
    
    // This would integrate with the streaming APIs of OpenAI/Anthropic
    // For now, this is a placeholder implementation
    
    const response = await this.sendMessage(conversationId, message, {
      ...options,
      enableStreaming: false // We'll handle streaming differently
    })
    
    // Simulate streaming by chunking the response
    const words = response.message.split(' ')
    for (let i = 0; i < words.length; i++) {
      accumulatedContent += (i > 0 ? ' ' : '') + words[i]
      
      onChunk({
        messageId,
        content: accumulatedContent,
        isComplete: i === words.length - 1,
        tokenUsage: i === words.length - 1 ? response.tokenUsage : undefined,
        metadata: i === words.length - 1 ? response.metadata : undefined
      })
      
      // Small delay to simulate streaming
      await new Promise(resolve => setTimeout(resolve, 50))
    }
  }

  async regenerateResponse(
    conversationId: string,
    messageId: string,
    options: LLMRequestOptions = {}
  ): Promise<LLMResponse> {
    const conversation = await this.conversationManager.getConversation(conversationId)
    if (!conversation) {
      throw new Error('Conversation not found')
    }

    const messageIndex = conversation.messages.findIndex(m => m.id === messageId)
    if (messageIndex === -1) {
      throw new Error('Message not found')
    }

    const message = conversation.messages[messageIndex]
    if (message.role !== 'assistant') {
      throw new Error('Can only regenerate assistant messages')
    }

    // Find the previous user message
    const userMessage = conversation.messages[messageIndex - 1]
    if (!userMessage || userMessage.role !== 'user') {
      throw new Error('No user message found to regenerate from')
    }

    // Mark as regenerating
    await this.conversationManager.editMessage(
      conversationId, 
      messageId, 
      message.content, 
      'Regenerating...'
    )

    // Generate new response
    const response = await this.sendMessage(conversationId, userMessage.content, {
      ...options,
      // Increase temperature slightly for variation
      temperature: (options.temperature || 0.7) + 0.1
    })

    // Update the message with new response
    await this.conversationManager.editMessage(
      conversationId,
      messageId,
      response.message,
      'Regenerated response'
    )

    return response
  }

  async summarizeConversation(conversationId: string): Promise<string> {
    const conversation = await this.conversationManager.getConversation(conversationId)
    if (!conversation) {
      throw new Error('Conversation not found')
    }

    const messages = conversation.messages
      .filter(m => m.role !== 'system')
      .map(m => `${m.role}: ${m.content}`)
      .join('\n\n')

    const response = await this.sendMessage(conversationId, 
      `Please provide a concise summary of this conversation:\n\n${messages}`, {
      generateWorkflow: false,
      enableTools: false,
      maxTokens: 300
    })

    return response.message
  }

  async suggestFollowUps(conversationId: string): Promise<string[]> {
    const conversation = await this.conversationManager.getConversation(conversationId)
    if (!conversation || conversation.messages.length === 0) {
      return []
    }

    const lastMessage = conversation.messages[conversation.messages.length - 1]
    if (lastMessage.role !== 'assistant') {
      return []
    }

    const response = await this.sendMessage(conversationId,
      `Based on your last response, suggest 3 relevant follow-up questions the user might ask. Format as a simple list.`, {
      generateWorkflow: false,
      enableTools: false,
      maxTokens: 200
    })

    // Parse the response into individual questions
    return response.message
      .split('\n')
      .filter(line => line.trim())
      .map(line => line.replace(/^[0-9\-\*\•]\s*/, '').trim())
      .filter(line => line.length > 0)
      .slice(0, 3)
  }

  // Tool system integration
  async executeToolCall(_toolCall: ToolCall): Promise<ToolCallResult> {
    // This would integrate with the MCP tool system
    // For now, return a placeholder
    return {
      success: true,
      data: { message: 'Tool execution not yet implemented' },
      metadata: {
        executionTime: 100,
        cost: 0
      }
    }
  }

  // Cost calculation
  calculateCost(tokenUsage: TokenUsage, model: LLMModel): number {
    const inputCost = (tokenUsage.prompt / 1000) * model.costPer1kInput
    const outputCost = (tokenUsage.completion / 1000) * model.costPer1kOutput
    return inputCost + outputCost
  }

  // Private helper methods
  private async buildContext(
    conversationId: string, 
    options: Required<LLMRequestOptions>
  ): Promise<ConversationContext> {
    const conversation = await this.conversationManager.getConversation(conversationId)
    
    if (!conversation) {
      return {
        messages: [],
        settings: {
          temperature: options.temperature,
          maxTokens: options.maxTokens,
          autoSave: true,
          enableTools: options.enableTools,
          enableWorkflowGeneration: options.generateWorkflow
        },
        metadata: {
          totalTokens: 0,
          averageResponseTime: 0,
          topicKeywords: [],
          userPreferences: {}
        }
      }
    }

    // Get recent messages within context window
    const contextMessages = conversation.messages.slice(-options.contextWindow)
    
    return {
      messages: contextMessages,
      settings: conversation.settings,
      metadata: conversation.metadata as any
    }
  }

  private async callOpenAI(
    apiKey: string,
    message: string,
    context: ConversationContext,
    options: Required<LLMRequestOptions>
  ): Promise<LLMResponse> {
    const startTime = Date.now()
    
    // Build messages array for OpenAI API
    const messages: any[] = []
    
    // Add system prompt if provided
    if (options.systemPrompt) {
      messages.push({
        role: 'system',
        content: options.systemPrompt
      })
    }
    
    // Add conversation context
    context.messages.forEach(msg => {
      if (msg.role !== 'system') {
        messages.push({
          role: msg.role === 'user' ? 'user' : 'assistant',
          content: msg.content
        })
      }
    })
    
    // Add current message
    messages.push({
      role: 'user',
      content: message
    })

    // Prepare request body
    const requestBody: any = {
      model: options.model,
      messages,
      temperature: options.temperature,
      max_tokens: options.maxTokens,
      top_p: options.topP,
      frequency_penalty: options.frequencyPenalty,
      presence_penalty: options.presencePenalty
    }

    // Add tools if enabled
    if (options.enableTools) {
      requestBody.tools = [
        {
          type: 'function',
          function: {
            name: 'generate_n8n_workflow',
            description: 'Generate an n8n workflow based on user requirements',
            parameters: {
              type: 'object',
              properties: {
                name: { type: 'string', description: 'Workflow name' },
                description: { type: 'string', description: 'Workflow description' },
                nodes: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      name: { type: 'string' },
                      type: { type: 'string' },
                      nodeType: { type: 'string' }
                    }
                  }
                }
              }
            }
          }
        }
      ]
      requestBody.tool_choice = options.toolChoice
    }

    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody)
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(`OpenAI API error: ${response.status} - ${errorData.error?.message || response.statusText}`)
      }

      const data = await response.json()
      const responseTime = Date.now() - startTime
      
      // Extract message content
      let messageContent = data.choices[0]?.message?.content || ''
      let toolCalls: ToolCall[] = []
      let workflow: WorkflowArtifact | undefined

      // Handle tool calls
      if (data.choices[0]?.message?.tool_calls) {
        for (const toolCall of data.choices[0].message.tool_calls) {
          if (toolCall.function.name === 'generate_n8n_workflow') {
            try {
              const workflowData = JSON.parse(toolCall.function.arguments)
              workflow = {
                id: crypto.randomUUID(),
                name: workflowData.name || 'Generated Workflow',
                description: workflowData.description || '',
                nodes: workflowData.nodes || [],
                connections: workflowData.connections || [],
                json: workflowData,
                tags: workflowData.tags || ['generated'],
                complexity: 'moderate' as const,
                version: '1.0.0',
                createdAt: Date.now(),
                updatedAt: Date.now()
              }
              
              toolCalls.push({
                id: toolCall.id,
                name: toolCall.function.name,
                parameters: workflowData,
                result: { success: true, data: workflow },
                status: 'completed' as const,
                timestamp: Date.now()
              })
            } catch (error) {
              console.error('Failed to parse workflow data:', error)
            }
          }
        }
      }

      const tokenUsage: TokenUsage = {
        prompt: data.usage?.prompt_tokens || 0,
        completion: data.usage?.completion_tokens || 0,
        total: data.usage?.total_tokens || 0
      }

      return {
        message: messageContent,
        workflow,
        tokenUsage,
        metadata: {
          responseTime,
          model: options.model,
          provider: 'openai',
          cost: 0,
          cached: false
        },
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined
      }

    } catch (error) {
      console.error('OpenAI API call failed:', error)
      throw error
    }
  }

  private async callAnthropic(
    apiKey: string,
    message: string,
    context: ConversationContext,
    options: Required<LLMRequestOptions>
  ): Promise<LLMResponse> {
    const startTime = Date.now()
    
    // Build messages array for Anthropic API
    const messages: any[] = []
    
    // Add conversation context
    context.messages.forEach(msg => {
      if (msg.role !== 'system') {
        messages.push({
          role: msg.role === 'user' ? 'user' : 'assistant',
          content: msg.content
        })
      }
    })
    
    // Add current message
    messages.push({
      role: 'user',
      content: message
    })

    // Prepare request body
    const requestBody: any = {
      model: options.model,
      max_tokens: options.maxTokens,
      messages,
      temperature: options.temperature,
      top_p: options.topP
    }

    // Add system prompt if provided
    if (options.systemPrompt) {
      requestBody.system = options.systemPrompt
    }

    // Add tools if enabled
    if (options.enableTools) {
      requestBody.tools = [
        {
          name: 'generate_n8n_workflow',
          description: 'Generate an n8n workflow based on user requirements. Call this when the user asks to create, build, or generate a workflow.',
          input_schema: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Name of the workflow' },
              description: { type: 'string', description: 'Description of what the workflow does' },
              nodes: {
                type: 'array',
                description: 'Array of workflow nodes',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string', description: 'Node name' },
                    type: { type: 'string', description: 'Node type (trigger, action, etc.)' },
                    nodeType: { type: 'string', description: 'Specific n8n node type' },
                    parameters: { type: 'object', description: 'Node configuration parameters' }
                  },
                  required: ['name', 'type', 'nodeType']
                }
              }
            },
            required: ['name', 'description', 'nodes']
          }
        }
      ]
      
      if (options.toolChoice !== 'auto') {
        requestBody.tool_choice = { type: options.toolChoice }
      }
    }

    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'Content-Type': 'application/json',
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true'
        },
        body: JSON.stringify(requestBody)
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(`Anthropic API error: ${response.status} - ${errorData.error?.message || response.statusText}`)
      }

      const data = await response.json()
      const responseTime = Date.now() - startTime
      
      // Extract message content
      let messageContent = ''
      let toolCalls: ToolCall[] = []
      let workflow: WorkflowArtifact | undefined

      // Handle content array from Anthropic
      if (data.content) {
        for (const contentBlock of data.content) {
          if (contentBlock.type === 'text') {
            messageContent += contentBlock.text
          } else if (contentBlock.type === 'tool_use') {
            if (contentBlock.name === 'generate_n8n_workflow') {
              try {
                const workflowData = contentBlock.input
                workflow = {
                  id: crypto.randomUUID(),
                  name: workflowData.name || 'Generated Workflow',
                  description: workflowData.description || '',
                  nodes: workflowData.nodes || [],
                  connections: workflowData.connections || [],
                  json: workflowData,
                  tags: workflowData.tags || ['generated'],
                  complexity: 'moderate' as const,
                  version: '1.0.0',
                  createdAt: Date.now(),
                  updatedAt: Date.now()
                }
                
                toolCalls.push({
                  id: contentBlock.id,
                  name: contentBlock.name,
                  parameters: workflowData,
                  result: { success: true, data: workflow },
                  status: 'completed' as const,
                  timestamp: Date.now()
                })
              } catch (error) {
                console.error('Failed to parse workflow data:', error)
              }
            }
          }
        }
      }

      const tokenUsage: TokenUsage = {
        prompt: data.usage?.input_tokens || 0,
        completion: data.usage?.output_tokens || 0,
        total: (data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0)
      }

      return {
        message: messageContent,
        workflow,
        tokenUsage,
        metadata: {
          responseTime,
          model: options.model,
          provider: 'anthropic',
          cost: 0,
          cached: false
        },
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined
      }

    } catch (error) {
      console.error('Anthropic API call failed:', error)
      if (error instanceof TypeError && error.message.includes('fetch')) {
        throw new Error('Network error: Unable to connect to Anthropic API. Please check your internet connection and API key.')
      }
      throw error
    }
  }

  private async getApiKey(provider: 'openai' | 'anthropic'): Promise<string | null> {
    const keyName = provider === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY'
    return await this.secretsService.getSecret(keyName)
  }

  private async checkRateLimit(provider: 'openai' | 'anthropic'): Promise<void> {
    const now = Date.now()
    const windowMs = 60 * 1000
    const maxRequests = provider === 'openai' ? 60 : 50
    
    const requests = this.rateLimitCache.get(provider) || []
    const recentRequests = requests.filter(time => now - time < windowMs)
    
    if (recentRequests.length >= maxRequests) {
      throw new Error(`Rate limit exceeded for ${provider}. Try again later.`)
    }
    
    recentRequests.push(now)
    this.rateLimitCache.set(provider, recentRequests)
  }

  private generateCacheKey(
    conversationId: string,
    message: string,
    options: Required<LLMRequestOptions>
  ): string {
    const keyData = {
      conversationId,
      message,
      provider: options.provider,
      model: options.model,
      temperature: options.temperature,
      systemPrompt: options.systemPrompt
    }
    return btoa(JSON.stringify(keyData))
  }

  private shouldUseCache(cacheKey: string): boolean {
    const cached = this.responseCache.get(cacheKey)
    if (!cached) return false
    
    // Cache for 1 hour
    const maxAge = 60 * 60 * 1000
    return Date.now() - cached.timestamp < maxAge
  }

  private cacheResponse(cacheKey: string, response: LLMResponse): void {
    this.responseCache.set(cacheKey, {
      response,
      timestamp: Date.now()
    })
    
    // Cleanup old cache entries
    const maxCacheSize = 100
    if (this.responseCache.size > maxCacheSize) {
      const entries = Array.from(this.responseCache.entries())
      entries.sort(([,a], [,b]) => a.timestamp - b.timestamp)
      
      for (let i = 0; i < entries.length - maxCacheSize; i++) {
        this.responseCache.delete(entries[i][0])
      }
    }
  }

  private sanitizeOptions(options: Required<LLMRequestOptions>): Partial<LLMRequestOptions> {
    return {
      provider: options.provider,
      model: options.model,
      temperature: options.temperature,
      maxTokens: options.maxTokens,
      generateWorkflow: options.generateWorkflow,
      enableTools: options.enableTools
    }
  }

  clearRateLimit(provider?: 'openai' | 'anthropic'): void {
    if (provider) {
      this.rateLimitCache.delete(provider)
    } else {
      this.rateLimitCache.clear()
    }
  }

  clearCache(): void {
    this.responseCache.clear()
  }
}