export class ApiValidationService {
  private static instance: ApiValidationService
  private validationCache: Map<string, { valid: boolean; timestamp: number }> = new Map()
  private readonly CACHE_DURATION = 5 * 60 * 1000 // 5 minutes

  static getInstance(): ApiValidationService {
    if (!ApiValidationService.instance) {
      ApiValidationService.instance = new ApiValidationService()
    }
    return ApiValidationService.instance
  }

  async validateOpenAIKey(apiKey: string): Promise<{ valid: boolean; error?: string }> {
    const cacheKey = `openai_${this.hashKey(apiKey)}`
    const cached = this.getFromCache(cacheKey)
    
    if (cached !== null) {
      return { valid: cached }
    }

    try {
      const response = await fetch('https://api.openai.com/v1/models', {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'User-Agent': 'n8n-sidebar-extension/1.0'
        },
        signal: AbortSignal.timeout(10000)
      })

      const valid = response.ok
      this.setCache(cacheKey, valid)

      if (!valid) {
        if (response.status === 401) {
          return { valid: false, error: 'Invalid API key' }
        } else if (response.status === 429) {
          return { valid: false, error: 'Rate limit exceeded' }
        } else {
          return { valid: false, error: `API error: ${response.status}` }
        }
      }

      return { valid: true }
    } catch (error) {
      return { 
        valid: false, 
        error: error instanceof Error ? error.message : 'Network error'
      }
    }
  }

  async validateAnthropicKey(apiKey: string): Promise<{ valid: boolean; error?: string }> {
    const cacheKey = `anthropic_${this.hashKey(apiKey)}`
    const cached = this.getFromCache(cacheKey)
    
    if (cached !== null) {
      return { valid: cached }
    }

    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'Content-Type': 'application/json',
          'anthropic-version': '2023-06-01',
          'User-Agent': 'n8n-sidebar-extension/1.0'
        },
        body: JSON.stringify({
          model: 'claude-3-haiku-20240307',
          max_tokens: 1,
          messages: [{ role: 'user', content: 'test' }]
        }),
        signal: AbortSignal.timeout(10000)
      })

      const valid = response.status === 400 || response.ok
      this.setCache(cacheKey, valid)

      if (!valid) {
        if (response.status === 401) {
          return { valid: false, error: 'Invalid API key' }
        } else if (response.status === 429) {
          return { valid: false, error: 'Rate limit exceeded' }
        } else {
          return { valid: false, error: `API error: ${response.status}` }
        }
      }

      return { valid: true }
    } catch (error) {
      return { 
        valid: false, 
        error: error instanceof Error ? error.message : 'Network error'
      }
    }
  }

  async validateCustomApiEndpoint(
    url: string, 
    method: string = 'GET', 
    headers: Record<string, string> = {}
  ): Promise<{ valid: boolean; error?: string; responseTime?: number }> {
    try {
      const startTime = Date.now()
      const response = await fetch(url, {
        method,
        headers: {
          'User-Agent': 'n8n-sidebar-extension/1.0',
          ...headers
        },
        signal: AbortSignal.timeout(15000)
      })

      const responseTime = Date.now() - startTime

      return { 
        valid: response.ok, 
        responseTime,
        error: response.ok ? undefined : `HTTP ${response.status}: ${response.statusText}`
      }
    } catch (error) {
      return { 
        valid: false, 
        error: error instanceof Error ? error.message : 'Network error'
      }
    }
  }

  private hashKey(key: string): string {
    let hash = 0
    for (let i = 0; i < key.length; i++) {
      const char = key.charCodeAt(i)
      hash = ((hash << 5) - hash) + char
      hash = hash & hash
    }
    return Math.abs(hash).toString(16)
  }

  private getFromCache(key: string): boolean | null {
    const cached = this.validationCache.get(key)
    if (!cached) return null

    if (Date.now() - cached.timestamp > this.CACHE_DURATION) {
      this.validationCache.delete(key)
      return null
    }

    return cached.valid
  }

  private setCache(key: string, valid: boolean): void {
    this.validationCache.set(key, {
      valid,
      timestamp: Date.now()
    })

    if (this.validationCache.size > 100) {
      const oldestKey = this.validationCache.keys().next().value
      if (oldestKey) {
        this.validationCache.delete(oldestKey)
      }
    }
  }

  clearCache(): void {
    this.validationCache.clear()
  }
}