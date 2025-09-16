import { SecretsService } from './secrets-service'
import { AuditService } from './audit-service'

interface ModelInfo {
  id: string
  name: string
  provider: 'openai' | 'anthropic'
  contextLength: number
  maxOutput: number
  costPer1kInput: number
  costPer1kOutput: number
  supportsStreaming: boolean
  supportsTools: boolean
  supportsVision: boolean
  description?: string
  isAvailable: boolean
  lastTested: number
}

interface ModelTestResult {
  modelId: string
  isAvailable: boolean
  error?: string
  responseTime?: number
}

export class ModelDiscoveryService {
  private static instance: ModelDiscoveryService
  private secretsService: SecretsService
  private auditService: AuditService
  private modelCache = new Map<string, ModelInfo>()
  private lastPolled = 0
  private pollingInterval = 24 * 60 * 60 * 1000 // 24 hours
  private isPolling = false

  // Known models to test - this list gets updated from external sources
  private knownModels: Partial<ModelInfo>[] = [
    // OpenAI Models
    {
      id: 'gpt-4',
      name: 'GPT-4',
      provider: 'openai',
      contextLength: 8192,
      maxOutput: 4096,
      costPer1kInput: 0.03,
      costPer1kOutput: 0.06,
      supportsStreaming: true,
      supportsTools: true,
      supportsVision: false,
    },
    {
      id: 'gpt-4-turbo-preview',
      name: 'GPT-4 Turbo',
      provider: 'openai',
      contextLength: 128000,
      maxOutput: 4096,
      costPer1kInput: 0.01,
      costPer1kOutput: 0.03,
      supportsStreaming: true,
      supportsTools: true,
      supportsVision: true,
    },
    {
      id: 'gpt-3.5-turbo',
      name: 'GPT-3.5 Turbo',
      provider: 'openai',
      contextLength: 4096,
      maxOutput: 4096,
      costPer1kInput: 0.0015,
      costPer1kOutput: 0.002,
      supportsStreaming: true,
      supportsTools: true,
      supportsVision: false,
    },
    // Anthropic Models
    {
      id: 'claude-3-5-sonnet-20241022',
      name: 'Claude 3.5 Sonnet',
      provider: 'anthropic',
      contextLength: 200000,
      maxOutput: 8192,
      costPer1kInput: 0.003,
      costPer1kOutput: 0.015,
      supportsStreaming: true,
      supportsTools: true,
      supportsVision: true,
    },
    {
      id: 'claude-3-5-haiku-20241022',
      name: 'Claude 3.5 Haiku',
      provider: 'anthropic',
      contextLength: 200000,
      maxOutput: 8192,
      costPer1kInput: 0.001,
      costPer1kOutput: 0.005,
      supportsStreaming: true,
      supportsTools: true,
      supportsVision: true,
    },
    {
      id: 'claude-3-opus-20240229',
      name: 'Claude 3 Opus',
      provider: 'anthropic',
      contextLength: 200000,
      maxOutput: 4096,
      costPer1kInput: 0.015,
      costPer1kOutput: 0.075,
      supportsStreaming: true,
      supportsTools: true,
      supportsVision: true,
    },
    {
      id: 'claude-3-haiku-20240307',
      name: 'Claude 3 Haiku',
      provider: 'anthropic',
      contextLength: 200000,
      maxOutput: 4096,
      costPer1kInput: 0.00025,
      costPer1kOutput: 0.00125,
      supportsStreaming: true,
      supportsTools: true,
      supportsVision: true,
    },
    // Potential new models to test
    {
      id: 'claude-3-5-sonnet-20250115',
      name: 'Claude 3.5 Sonnet (2025-01)',
      provider: 'anthropic',
      contextLength: 200000,
      maxOutput: 8192,
      costPer1kInput: 0.003,
      costPer1kOutput: 0.015,
      supportsStreaming: true,
      supportsTools: true,
      supportsVision: true,
    },
    {
      id: 'claude-4-20250101',
      name: 'Claude 4',
      provider: 'anthropic',
      contextLength: 500000,
      maxOutput: 16384,
      costPer1kInput: 0.005,
      costPer1kOutput: 0.025,
      supportsStreaming: true,
      supportsTools: true,
      supportsVision: true,
    }
  ]

  static getInstance(): ModelDiscoveryService {
    if (!ModelDiscoveryService.instance) {
      ModelDiscoveryService.instance = new ModelDiscoveryService()
    }
    return ModelDiscoveryService.instance
  }

  constructor() {
    this.secretsService = SecretsService.getInstance()
    this.auditService = AuditService.getInstance()
    this.initializeService()
  }

  private async initializeService() {
    // Load cached models
    await this.loadCachedModels()
    
    // Start periodic polling
    this.startPeriodicPolling()
    
    // Do initial poll if cache is stale
    if (Date.now() - this.lastPolled > this.pollingInterval) {
      this.pollModels()
    }
  }

  private async loadCachedModels() {
    try {
      const cached = await chrome.storage.local.get('discoveredModels')
      if (cached.discoveredModels) {
        const models = JSON.parse(cached.discoveredModels)
        models.forEach((model: ModelInfo) => {
          this.modelCache.set(model.id, model)
        })
        this.lastPolled = models.lastPolled || 0
      }
    } catch (error) {
      console.warn('Failed to load cached models:', error)
    }
  }

  private async saveCachedModels() {
    try {
      const models = Array.from(this.modelCache.values())
      await chrome.storage.local.set({
        discoveredModels: JSON.stringify({
          models,
          lastPolled: this.lastPolled
        })
      })
    } catch (error) {
      console.error('Failed to save cached models:', error)
    }
  }

  private startPeriodicPolling() {
    // Poll every 6 hours
    setInterval(() => {
      if (Date.now() - this.lastPolled > this.pollingInterval) {
        this.pollModels()
      }
    }, 6 * 60 * 60 * 1000)
  }

  async pollModels(): Promise<void> {
    if (this.isPolling) return
    
    this.isPolling = true
    console.log('Starting model discovery polling...')
    
    try {
      // First, try to fetch updated model list from external sources
      await this.updateKnownModels()
      
      // Test all known models
      const testResults = await Promise.allSettled([
        this.testProviderModels('openai'),
        this.testProviderModels('anthropic')
      ])
      
      this.lastPolled = Date.now()
      await this.saveCachedModels()
      
      // Log results
      const availableModels = Array.from(this.modelCache.values()).filter(m => m.isAvailable)
      console.log(`Model discovery complete. Found ${availableModels.length} available models.`)
      
      await this.auditService.logDataEvent('model_discovery_complete', {
        totalModels: this.modelCache.size,
        availableModels: availableModels.length,
        anthropicModels: availableModels.filter(m => m.provider === 'anthropic').length,
        openaiModels: availableModels.filter(m => m.provider === 'openai').length
      })
      
    } catch (error) {
      console.error('Model discovery polling failed:', error)
      await this.auditService.logSecurityEvent('model_discovery_error', {
        error: error instanceof Error ? error.message : String(error)
      }, 'error')
    } finally {
      this.isPolling = false
    }
  }

  private async updateKnownModels() {
    try {
      // Try to fetch latest model information from Anthropic's documentation
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 10000) // 10 second timeout
      
      const response = await fetch('https://docs.anthropic.com/en/docs/about-claude/models', {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; n8n-extension/1.0)'
        },
        signal: controller.signal
      })
      
      clearTimeout(timeoutId)
      
      if (response.ok) {
        const html = await response.text()
        const newModels = this.parseAnthropicModelsFromDocs(html)
        
        // Add any new models we discovered
        newModels.forEach(model => {
          if (!this.knownModels.find(km => km.id === model.id)) {
            this.knownModels.push(model)
            console.log('Discovered new potential model:', model.id)
          }
        })
        
        console.log(`Model discovery found ${newModels.length} new potential models`)
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        console.warn('Model discovery docs fetch timed out')
      } else {
        console.warn('Failed to update known models from docs:', error)
      }
      // Continue with existing known models
    }
  }

  private parseAnthropicModelsFromDocs(html: string): Partial<ModelInfo>[] {
    const models: Partial<ModelInfo>[] = []
    
    // Look for Claude model IDs in the documentation
    const modelRegex = /claude-[\d](?:\.[\d])?-(?:opus|sonnet|haiku)-\d{8}/gi
    const matches = html.match(modelRegex) || []
    
    matches.forEach(modelId => {
      if (!this.knownModels.find(km => km.id === modelId)) {
        models.push({
          id: modelId,
          name: this.generateModelName(modelId),
          provider: 'anthropic',
          contextLength: 200000, // Default values
          maxOutput: 8192,
          costPer1kInput: 0.003,
          costPer1kOutput: 0.015,
          supportsStreaming: true,
          supportsTools: true,
          supportsVision: true,
        })
      }
    })
    
    return models
  }

  private generateModelName(modelId: string): string {
    if (modelId.includes('claude-4')) return 'Claude 4'
    if (modelId.includes('claude-3-5-sonnet')) return 'Claude 3.5 Sonnet'
    if (modelId.includes('claude-3-5-haiku')) return 'Claude 3.5 Haiku'
    if (modelId.includes('claude-3-opus')) return 'Claude 3 Opus'
    if (modelId.includes('claude-3-sonnet')) return 'Claude 3 Sonnet'
    if (modelId.includes('claude-3-haiku')) return 'Claude 3 Haiku'
    return modelId
  }

  private async testProviderModels(provider: 'openai' | 'anthropic'): Promise<ModelTestResult[]> {
    const apiKey = await this.secretsService.getSecret(
      provider === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY'
    )
    
    if (!apiKey) {
      console.log(`No API key for ${provider}, skipping model tests`)
      return []
    }
    
    const providerModels = this.knownModels.filter(m => m.provider === provider)
    const results: ModelTestResult[] = []
    
    // Test models in batches to avoid rate limiting
    for (let i = 0; i < providerModels.length; i += 3) {
      const batch = providerModels.slice(i, i + 3)
      const batchResults = await Promise.allSettled(
        batch.map(model => this.testSingleModel(model.id!, provider, apiKey))
      )
      
      batchResults.forEach((result, idx) => {
        if (result.status === 'fulfilled') {
          results.push(result.value)
        } else {
          results.push({
            modelId: batch[idx].id!,
            isAvailable: false,
            error: result.reason?.message || 'Test failed'
          })
        }
      })
      
      // Wait between batches to respect rate limits
      if (i + 3 < providerModels.length) {
        await new Promise(resolve => setTimeout(resolve, 1000))
      }
    }
    
    // Update cache with results
    results.forEach(result => {
      const modelInfo = this.knownModels.find(m => m.id === result.modelId)
      if (modelInfo) {
        this.modelCache.set(result.modelId, {
          ...modelInfo as ModelInfo,
          isAvailable: result.isAvailable,
          lastTested: Date.now()
        })
      }
    })
    
    return results
  }

  private async testSingleModel(modelId: string, provider: 'openai' | 'anthropic', apiKey: string): Promise<ModelTestResult> {
    const startTime = Date.now()
    
    try {
      let response: Response
      
      if (provider === 'openai') {
        response = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: modelId,
            messages: [{ role: 'user', content: 'Hi' }],
            max_tokens: 1
          })
        })
      } else {
        response = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'x-api-key': apiKey,
            'Content-Type': 'application/json',
            'anthropic-version': '2023-06-01'
          },
          body: JSON.stringify({
            model: modelId,
            max_tokens: 1,
            messages: [{ role: 'user', content: 'Hi' }]
          })
        })
      }
      
      const responseTime = Date.now() - startTime
      
      if (response.ok) {
        return {
          modelId,
          isAvailable: true,
          responseTime
        }
      } else if (response.status === 404) {
        return {
          modelId,
          isAvailable: false,
          error: 'Model not found'
        }
      } else {
        return {
          modelId,
          isAvailable: false,
          error: `HTTP ${response.status}`
        }
      }
      
    } catch (error) {
      return {
        modelId,
        isAvailable: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  async getAvailableModels(provider?: 'openai' | 'anthropic'): Promise<ModelInfo[]> {
    const allModels = Array.from(this.modelCache.values())
      .filter(model => model.isAvailable)
    
    if (provider) {
      return allModels.filter(model => model.provider === provider)
    }
    
    return allModels
  }

  async getModelInfo(modelId: string): Promise<ModelInfo | null> {
    return this.modelCache.get(modelId) || null
  }

  async forceRefresh(): Promise<void> {
    await this.pollModels()
  }

  getLastPolled(): number {
    return this.lastPolled
  }

  isCurrentlyPolling(): boolean {
    return this.isPolling
  }
}