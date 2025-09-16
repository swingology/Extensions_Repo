import { ExtensionSettings } from '@/types'

interface RequestConfig {
  url: string
  method: string
  headers?: Record<string, string>
  body?: string
  timeout?: number
}

interface RateLimitEntry {
  count: number
  resetTime: number
}

export class NetworkSecurityService {
  private static instance: NetworkSecurityService
  private rateLimitMap: Map<string, RateLimitEntry> = new Map()

  static getInstance(): NetworkSecurityService {
    if (!NetworkSecurityService.instance) {
      NetworkSecurityService.instance = new NetworkSecurityService()
    }
    return NetworkSecurityService.instance
  }

  async secureRequest(
    config: RequestConfig, 
    settings: ExtensionSettings
  ): Promise<Response> {
    this.validateUrl(config.url, settings)
    
    if (settings.enableRateLimiting) {
      this.checkRateLimit(config.url, settings.maxApiRequestsPerMinute)
    }

    const secureHeaders = this.addSecurityHeaders(config.headers || {})
    
    const controller = new AbortController()
    const timeoutId = setTimeout(() => {
      controller.abort()
    }, config.timeout || settings.networkTimeoutMs)

    try {
      const response = await fetch(config.url, {
        method: config.method,
        headers: secureHeaders,
        body: config.body,
        signal: controller.signal,
        credentials: 'omit', // Never send credentials cross-origin
        referrer: 'no-referrer' // Don't send referrer for privacy
      })

      clearTimeout(timeoutId)

      if (settings.enableRateLimiting) {
        this.recordRequest(config.url)
      }

      this.validateResponse(response, settings)
      
      return response
    } catch (error) {
      clearTimeout(timeoutId)
      
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`Request timeout after ${config.timeout || settings.networkTimeoutMs}ms`)
      }
      
      throw error
    }
  }

  private validateUrl(url: string, settings: ExtensionSettings): void {
    try {
      const parsed = new URL(url)
      
      if (settings.enforceTlsOnly && parsed.protocol !== 'https:') {
        throw new Error('Non-HTTPS requests are blocked by security policy')
      }

      if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
        console.warn('Request to localhost detected - ensure this is intended')
      }

      const blockedHosts = [
        'metadata.google.internal',
        '169.254.169.254', // AWS metadata
        '100.100.100.200', // Alibaba metadata
        'metadata.azure.com'
      ]

      if (blockedHosts.some(host => parsed.hostname.includes(host))) {
        throw new Error('Request to metadata service blocked for security')
      }

    } catch (error) {
      if (error instanceof TypeError) {
        throw new Error('Invalid URL format')
      }
      throw error
    }
  }

  private addSecurityHeaders(headers: Record<string, string>): Record<string, string> {
    const secureHeaders: Record<string, string> = {
      ...headers,
      'User-Agent': 'n8n-sidebar-extension/1.0',
      'X-Requested-With': 'n8n-sidebar-extension',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache'
    }

    delete secureHeaders['Cookie']
    delete secureHeaders['cookie']
    
    return secureHeaders
  }

  private checkRateLimit(url: string, maxRequestsPerMinute: number): void {
    const now = Date.now()
    const hostname = new URL(url).hostname
    const entry = this.rateLimitMap.get(hostname)

    if (!entry) {
      this.rateLimitMap.set(hostname, {
        count: 1,
        resetTime: now + 60000 // 1 minute
      })
      return
    }

    if (now > entry.resetTime) {
      entry.count = 1
      entry.resetTime = now + 60000
      return
    }

    if (entry.count >= maxRequestsPerMinute) {
      const resetInSeconds = Math.ceil((entry.resetTime - now) / 1000)
      throw new Error(`Rate limit exceeded. Try again in ${resetInSeconds} seconds`)
    }
  }

  private recordRequest(url: string): void {
    const hostname = new URL(url).hostname
    const entry = this.rateLimitMap.get(hostname)
    
    if (entry) {
      entry.count++
    }
  }

  private validateResponse(response: Response, _settings: ExtensionSettings): void {
    const contentType = response.headers.get('content-type') || ''
    
    if (contentType.includes('text/html')) {
      console.warn('Received HTML response - possible redirect or error page')
    }

    const contentLength = response.headers.get('content-length')
    if (contentLength && parseInt(contentLength) > 10 * 1024 * 1024) { // 10MB
      console.warn('Large response detected - potential DoS risk')
    }

    if (!response.ok) {
      const rateLimitHeaders = [
        'x-ratelimit-remaining',
        'x-ratelimit-reset',
        'retry-after'
      ]
      
      const rateLimitInfo = rateLimitHeaders
        .map(header => {
          const value = response.headers.get(header)
          return value ? `${header}: ${value}` : null
        })
        .filter(Boolean)
        .join(', ')

      if (rateLimitInfo) {
        console.warn('Rate limit headers detected:', rateLimitInfo)
      }
    }
  }

  async validateCertificate(hostname: string): Promise<{
    valid: boolean
    issuer?: string
    expiresAt?: number
    error?: string
  }> {
    try {
      const response = await fetch(`https://${hostname}`, {
        method: 'HEAD',
        signal: AbortSignal.timeout(10000)
      })

      return {
        valid: response.ok,
        issuer: 'Certificate validation not available in browser context',
        expiresAt: Date.now() + (90 * 24 * 60 * 60 * 1000) // Assume 90 days
      }
    } catch (error) {
      return {
        valid: false,
        error: error instanceof Error ? error.message : 'Certificate validation failed'
      }
    }
  }

  clearRateLimits(): void {
    this.rateLimitMap.clear()
  }

  getRateLimitStatus(): Array<{
    hostname: string
    count: number
    resetTime: number
    remaining: number
  }> {
    const now = Date.now()
    const status: Array<{
      hostname: string
      count: number
      resetTime: number
      remaining: number
    }> = []

    for (const [hostname, entry] of this.rateLimitMap.entries()) {
      if (entry.resetTime > now) {
        status.push({
          hostname,
          count: entry.count,
          resetTime: entry.resetTime,
          remaining: Math.max(0, 60 - entry.count)
        })
      }
    }

    return status
  }

  sanitizeUrlForLogging(url: string): string {
    try {
      const parsed = new URL(url)
      
      parsed.search = ''
      parsed.hash = ''
      
      if (parsed.username) {
        parsed.username = '[REDACTED]'
      }
      if (parsed.password) {
        parsed.password = '[REDACTED]'
      }

      return parsed.toString()
    } catch {
      return '[INVALID_URL]'
    }
  }

  redactSensitiveHeaders(headers: Record<string, string>): Record<string, string> {
    const sensitiveHeaders = [
      'authorization',
      'x-api-key',
      'cookie',
      'x-auth-token',
      'x-access-token'
    ]

    const redacted: Record<string, string> = {}
    
    for (const [key, value] of Object.entries(headers)) {
      const lowerKey = key.toLowerCase()
      if (sensitiveHeaders.some(sensitive => lowerKey.includes(sensitive))) {
        redacted[key] = '[REDACTED]'
      } else {
        redacted[key] = value
      }
    }

    return redacted
  }
}