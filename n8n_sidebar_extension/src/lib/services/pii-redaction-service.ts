export class PIIRedactionService {
  private static instance: PIIRedactionService
  private readonly patterns: Array<{ name: string; regex: RegExp; replacement: string }> = [
    {
      name: 'email',
      regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g,
      replacement: '[EMAIL_REDACTED]'
    },
    {
      name: 'ssn',
      regex: /\b\d{3}-\d{2}-\d{4}\b/g,
      replacement: '[SSN_REDACTED]'
    },
    {
      name: 'phone',
      regex: /\b(\+?1[-.\s]?)?\(?([0-9]{3})\)?[-.\s]?([0-9]{3})[-.\s]?([0-9]{4})\b/g,
      replacement: '[PHONE_REDACTED]'
    },
    {
      name: 'credit_card',
      regex: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g,
      replacement: '[CARD_REDACTED]'
    },
    {
      name: 'ip_address',
      regex: /\b(?:[0-9]{1,3}\.){3}[0-9]{1,3}\b/g,
      replacement: '[IP_REDACTED]'
    },
    {
      name: 'api_key',
      regex: /\b(?:sk-|pk_|rk_|sk-ant-)[a-zA-Z0-9_-]{10,}\b/g,
      replacement: '[API_KEY_REDACTED]'
    },
    {
      name: 'bearer_token',
      regex: /Bearer\s+[a-zA-Z0-9_-]{20,}/gi,
      replacement: 'Bearer [TOKEN_REDACTED]'
    },
    {
      name: 'basic_auth',
      regex: /Basic\s+[A-Za-z0-9+/]+=*/gi,
      replacement: 'Basic [AUTH_REDACTED]'
    },
    {
      name: 'jwt',
      regex: /eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]*\.[A-Za-z0-9_-]*/g,
      replacement: '[JWT_REDACTED]'
    },
    {
      name: 'uuid',
      regex: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
      replacement: '[UUID_REDACTED]'
    },
    {
      name: 'aws_access_key',
      regex: /\bAKIA[0-9A-Z]{16}\b/g,
      replacement: '[AWS_ACCESS_KEY_REDACTED]'
    },
    {
      name: 'aws_secret_key',
      regex: /\b[A-Za-z0-9/+=]{40}\b/g,
      replacement: '[AWS_SECRET_REDACTED]'
    },
    {
      name: 'password_field',
      regex: /"password"\s*:\s*"[^"]*"/gi,
      replacement: '"password": "[REDACTED]"'
    },
    {
      name: 'secret_field',
      regex: /"secret"\s*:\s*"[^"]*"/gi,
      replacement: '"secret": "[REDACTED]"'
    },
    {
      name: 'token_field',
      regex: /"token"\s*:\s*"[^"]*"/gi,
      replacement: '"token": "[REDACTED]"'
    }
  ]

  private readonly contextualPatterns = [
    {
      name: 'username_password',
      regex: /username[:\s=]+([^\s&]+)[\s&]*password[:\s=]+([^\s&]+)/gi,
      replacement: 'username=[REDACTED] password=[REDACTED]'
    },
    {
      name: 'auth_header',
      regex: /Authorization:\s*([^\r\n]+)/gi,
      replacement: 'Authorization: [REDACTED]'
    },
    {
      name: 'api_key_header',
      regex: /(?:X-API-Key|Api-Key):\s*([^\r\n]+)/gi,
      replacement: '$&: [REDACTED]'
    }
  ]

  static getInstance(): PIIRedactionService {
    if (!PIIRedactionService.instance) {
      PIIRedactionService.instance = new PIIRedactionService()
    }
    return PIIRedactionService.instance
  }

  redactText(text: string, options: {
    enabledPatterns?: string[]
    customPatterns?: Array<{ name: string; regex: RegExp; replacement: string }>
    preserveStructure?: boolean
  } = {}): {
    redactedText: string
    redactionCount: number
    redactedPatterns: string[]
  } {
    let redactedText = text
    let redactionCount = 0
    const redactedPatterns: string[] = []

    const patternsToUse = options.enabledPatterns 
      ? this.patterns.filter(p => options.enabledPatterns!.includes(p.name))
      : this.patterns

    const allPatterns = [
      ...patternsToUse,
      ...this.contextualPatterns,
      ...(options.customPatterns || [])
    ]

    for (const pattern of allPatterns) {
      const matches = redactedText.match(pattern.regex)
      if (matches) {
        redactionCount += matches.length
        redactedPatterns.push(pattern.name)
        redactedText = redactedText.replace(pattern.regex, pattern.replacement)
      }
    }

    if (options.preserveStructure) {
      redactedText = this.preserveJsonStructure(redactedText)
    }

    return {
      redactedText,
      redactionCount,
      redactedPatterns: [...new Set(redactedPatterns)]
    }
  }

  redactObject(obj: any, options: {
    sensitiveKeys?: string[]
    deepRedact?: boolean
    preserveType?: boolean
  } = {}): any {
    const sensitiveKeys = options.sensitiveKeys || [
      'password', 'secret', 'token', 'key', 'auth', 'credential',
      'email', 'phone', 'ssn', 'address', 'name', 'username'
    ]

    const redactValue = (value: any, key: string): any => {
      if (value === null || value === undefined) return value

      const keyLower = key.toLowerCase()
      const isSensitive = sensitiveKeys.some(sensitiveKey => 
        keyLower.includes(sensitiveKey.toLowerCase())
      )

      if (isSensitive) {
        if (options.preserveType) {
          if (typeof value === 'string') return '[REDACTED]'
          if (typeof value === 'number') return 0
          if (typeof value === 'boolean') return false
          if (Array.isArray(value)) return []
          if (typeof value === 'object') return {}
        }
        return '[REDACTED]'
      }

      if (typeof value === 'string' && options.deepRedact) {
        const result = this.redactText(value)
        return result.redactionCount > 0 ? result.redactedText : value
      }

      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        const redacted: any = {}
        for (const [k, v] of Object.entries(value)) {
          redacted[k] = redactValue(v, k)
        }
        return redacted
      }

      if (Array.isArray(value)) {
        return value.map((item, index) => redactValue(item, `${key}[${index}]`))
      }

      return value
    }

    return redactValue(obj, '')
  }

  redactUrl(url: string): string {
    try {
      const parsed = new URL(url)
      
      if (parsed.username) {
        parsed.username = '[REDACTED]'
      }
      if (parsed.password) {
        parsed.password = '[REDACTED]'
      }

      const sensitiveParams = ['token', 'key', 'secret', 'password', 'auth']
      const params = new URLSearchParams(parsed.search)
      
      for (const [key, _value] of params.entries()) {
        const keyLower = key.toLowerCase()
        if (sensitiveParams.some(param => keyLower.includes(param))) {
          params.set(key, '[REDACTED]')
        }
      }
      
      parsed.search = params.toString()
      return parsed.toString()
    } catch {
      return '[INVALID_URL]'
    }
  }

  redactHeaders(headers: Record<string, string>): Record<string, string> {
    const sensitiveHeaders = [
      'authorization',
      'x-api-key',
      'cookie',
      'x-auth-token',
      'x-access-token',
      'x-session-token',
      'authentication',
      'proxy-authorization'
    ]

    const redacted: Record<string, string> = {}
    
    for (const [key, value] of Object.entries(headers)) {
      const keyLower = key.toLowerCase()
      if (sensitiveHeaders.some(header => keyLower.includes(header))) {
        redacted[key] = '[REDACTED]'
      } else {
        const result = this.redactText(value)
        redacted[key] = result.redactionCount > 0 ? result.redactedText : value
      }
    }

    return redacted
  }

  createRedactionReport(text: string): {
    originalLength: number
    redactedLength: number
    redactionCount: number
    redactedPatterns: string[]
    riskLevel: 'low' | 'medium' | 'high'
  } {
    const result = this.redactText(text)
    
    const riskLevel = (() => {
      if (result.redactionCount === 0) return 'low'
      if (result.redactionCount <= 3) return 'medium'
      return 'high'
    })()

    return {
      originalLength: text.length,
      redactedLength: result.redactedText.length,
      redactionCount: result.redactionCount,
      redactedPatterns: result.redactedPatterns,
      riskLevel
    }
  }

  private preserveJsonStructure(text: string): string {
    try {
      const parsed = JSON.parse(text)
      return JSON.stringify(parsed, null, 2)
    } catch {
      return text
    }
  }

  addCustomPattern(name: string, regex: RegExp, replacement: string): void {
    this.patterns.push({ name, regex, replacement })
  }

  removePattern(name: string): void {
    const index = this.patterns.findIndex(p => p.name === name)
    if (index >= 0) {
      this.patterns.splice(index, 1)
    }
  }

  getAvailablePatterns(): string[] {
    return this.patterns.map(p => p.name)
  }
}