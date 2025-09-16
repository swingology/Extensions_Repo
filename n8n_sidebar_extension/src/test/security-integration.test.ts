import { describe, it, expect, beforeEach, vi } from 'vitest'
import { webcrypto } from 'node:crypto'

// Make crypto available in test environment
Object.defineProperty(global, 'crypto', {
  value: webcrypto,
  writable: true
})
import { EncryptionService } from '@/lib/services/encryption-service'
import { SecretsService } from '@/lib/services/secrets-service'
import { ApiValidationService } from '@/lib/services/api-validation-service'
import { NetworkSecurityService } from '@/lib/services/network-security-service'
import { PIIRedactionService } from '@/lib/services/pii-redaction-service'
import { AuditService } from '@/lib/services/audit-service'
import { ExportImportService } from '@/lib/services/export-import-service'

// Mock chrome storage API
const mockStorage = new Map()
global.chrome = {
  storage: {
    local: {
      get: vi.fn().mockImplementation((keys) => {
        if (typeof keys === 'string') {
          return Promise.resolve({ [keys]: mockStorage.get(keys) })
        }
        if (Array.isArray(keys)) {
          const result: any = {}
          for (const key of keys) {
            result[key] = mockStorage.get(key)
          }
          return Promise.resolve(result)
        }
        return Promise.resolve({})
      }),
      set: vi.fn().mockImplementation((items) => {
        for (const [key, value] of Object.entries(items)) {
          mockStorage.set(key, value)
        }
        return Promise.resolve()
      })
    },
    session: {
      get: vi.fn().mockResolvedValue({}),
      set: vi.fn().mockResolvedValue({})
    }
  }
} as any

// Mock fetch
global.fetch = vi.fn()

describe('Security Integration Tests', () => {
  let encryptionService: EncryptionService
  let secretsService: SecretsService
  let apiValidationService: ApiValidationService
  let networkSecurityService: NetworkSecurityService
  let piiRedactionService: PIIRedactionService
  let auditService: AuditService
  let exportImportService: ExportImportService

  beforeEach(() => {
    mockStorage.clear()
    vi.clearAllMocks()
    
    encryptionService = EncryptionService.getInstance()
    secretsService = SecretsService.getInstance()
    apiValidationService = ApiValidationService.getInstance()
    networkSecurityService = NetworkSecurityService.getInstance()
    piiRedactionService = PIIRedactionService.getInstance()
    auditService = AuditService.getInstance()
    exportImportService = ExportImportService.getInstance()
  })

  describe('Encryption Service Integration', () => {
    it('should encrypt and decrypt data successfully', async () => {
      const originalData = 'sensitive API key: sk-1234567890'
      const passphrase = 'TestPass123!'
      
      const encrypted = await encryptionService.encrypt(originalData, passphrase)
      expect(encrypted).toBeDefined()
      expect(encrypted).not.toContain('sk-1234567890')
      
      const decrypted = await encryptionService.decrypt(encrypted, passphrase)
      expect(decrypted).toBe(originalData)
    })

    it('should fail with wrong passphrase', async () => {
      const originalData = 'sensitive data'
      const passphrase = 'TestPass123!'
      const wrongPassphrase = 'WrongPass123!'
      
      const encrypted = await encryptionService.encrypt(originalData, passphrase)
      
      await expect(
        encryptionService.decrypt(encrypted, wrongPassphrase)
      ).rejects.toThrow('Failed to decrypt data')
    })

    it('should validate passphrase requirements', async () => {
      const weakPassphrase = 'weak'
      const strongPassphrase = 'StrongPass123!'
      
      const weakValid = await encryptionService.validatePassphrase(weakPassphrase)
      const strongValid = await encryptionService.validatePassphrase(strongPassphrase)
      
      expect(weakValid).toBe(false)
      expect(strongValid).toBe(true)
    })
  })

  describe('Secrets Service Integration', () => {
    it('should store and retrieve secrets in session mode', async () => {
      await secretsService.setStorageMode('session')
      
      await secretsService.storeSecret('OPENAI_API_KEY', 'sk-test123', 'openai')
      const retrievedSecret = await secretsService.getSecret('OPENAI_API_KEY')
      
      expect(retrievedSecret).toBe('sk-test123')
    })

    it('should store and retrieve secrets in encrypted mode', async () => {
      const passphrase = 'TestPass123!'
      await secretsService.setStorageMode('encrypted', passphrase)
      
      await secretsService.storeSecret('OPENAI_API_KEY', 'sk-test123', 'openai')
      const retrievedSecret = await secretsService.getSecret('OPENAI_API_KEY')
      
      expect(retrievedSecret).toBe('sk-test123')
    })

    it('should require passphrase for encrypted mode', async () => {
      await expect(
        secretsService.setStorageMode('encrypted')
      ).rejects.toThrow('Passphrase required for encrypted storage mode')
    })

    it('should list secrets without exposing values', async () => {
      await secretsService.setStorageMode('session')
      
      await secretsService.storeSecret('OPENAI_API_KEY', 'sk-test123', 'openai')
      await secretsService.storeSecret('CUSTOM_KEY', 'custom-value', 'custom')
      
      const secretsList = await secretsService.listSecrets()
      
      expect(secretsList).toHaveLength(2)
      expect(secretsList[0]).toHaveProperty('key')
      expect(secretsList[0]).toHaveProperty('provider')
      expect(secretsList[0]).not.toHaveProperty('value')
    })
  })

  describe('API Validation Service Integration', () => {
    it('should validate OpenAI API key', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200
      })
      global.fetch = mockFetch

      const result = await apiValidationService.validateOpenAIKey('sk-test123')
      
      expect(result.valid).toBe(true)
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.openai.com/v1/models',
        expect.objectContaining({
          headers: expect.objectContaining({
            'Authorization': 'Bearer sk-test123'
          })
        })
      )
    })

    it('should validate Anthropic API key', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 400 // Anthropic returns 400 for test requests
      })
      global.fetch = mockFetch

      const result = await apiValidationService.validateAnthropicKey('sk-ant-test123')
      
      expect(result.valid).toBe(true)
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.anthropic.com/v1/messages',
        expect.objectContaining({
          headers: expect.objectContaining({
            'x-api-key': 'sk-ant-test123'
          })
        })
      )
    })

    it('should cache validation results', async () => {
      // Clear cache first
      apiValidationService.clearCache()
      
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200
      })
      global.fetch = mockFetch

      const result1 = await apiValidationService.validateOpenAIKey('sk-test123')
      const result2 = await apiValidationService.validateOpenAIKey('sk-test123') // Should use cache
      
      expect(result1.valid).toBe(true)
      expect(result2.valid).toBe(true)
      expect(mockFetch).toHaveBeenCalledTimes(1) // Should only call once due to caching
    })
  })

  describe('Network Security Service Integration', () => {
    it('should enforce HTTPS-only policy', async () => {
      const settings = {
        enforceTlsOnly: true,
        networkTimeoutMs: 30000,
        enableRateLimiting: false,
        maxApiRequestsPerMinute: 60
      } as any

      await expect(
        networkSecurityService.secureRequest({
          url: 'http://example.com/api',
          method: 'GET'
        }, settings)
      ).rejects.toThrow('Non-HTTPS requests are blocked by security policy')
    })

    it('should add security headers', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Map()
      })
      global.fetch = mockFetch

      const settings = {
        enforceTlsOnly: true,
        networkTimeoutMs: 30000,
        enableRateLimiting: false,
        maxApiRequestsPerMinute: 60
      } as any

      await networkSecurityService.secureRequest({
        url: 'https://example.com/api',
        method: 'GET'
      }, settings)

      expect(mockFetch).toHaveBeenCalledWith(
        'https://example.com/api',
        expect.objectContaining({
          headers: expect.objectContaining({
            'User-Agent': 'n8n-sidebar-extension/1.0',
            'X-Requested-With': 'n8n-sidebar-extension'
          })
        })
      )
    })

    it('should implement rate limiting', async () => {
      const settings = {
        enforceTlsOnly: true,
        networkTimeoutMs: 30000,
        enableRateLimiting: true,
        maxApiRequestsPerMinute: 1 // Very low limit for testing
      } as any

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Map()
      })
      global.fetch = mockFetch

      // First request should succeed
      await networkSecurityService.secureRequest({
        url: 'https://example.com/api',
        method: 'GET'
      }, settings)

      // Second request should be rate limited
      await expect(
        networkSecurityService.secureRequest({
          url: 'https://example.com/api',
          method: 'GET'
        }, settings)
      ).rejects.toThrow('Rate limit exceeded')
    })
  })

  describe('PII Redaction Service Integration', () => {
    it('should redact sensitive information from text', () => {
      const sensitiveText = `
        Email: user@example.com
        Phone: 555-123-4567
        API Key: sk-1234567890abcdef
        Credit Card: 4111-1111-1111-1111
      `

      const result = piiRedactionService.redactText(sensitiveText)

      expect(result.redactedText).not.toContain('user@example.com')
      expect(result.redactedText).not.toContain('555-123-4567')
      expect(result.redactedText).not.toContain('sk-1234567890abcdef')
      expect(result.redactedText).not.toContain('4111-1111-1111-1111')
      expect(result.redactionCount).toBeGreaterThan(0)
    })

    it('should redact sensitive object properties', () => {
      const sensitiveObj = {
        username: 'testuser',
        password: 'secret123',
        email: 'user@example.com',
        apiKey: 'sk-1234567890',
        publicData: 'safe information'
      }

      const result = piiRedactionService.redactObject(sensitiveObj)

      expect(result.password).toBe('[REDACTED]')
      expect(result.email).toBe('[REDACTED]')
      expect(result.apiKey).toBe('[REDACTED]')
      expect(result.publicData).toBe('safe information')
    })

    it('should sanitize URLs', () => {
      const sensitiveUrl = 'https://api.example.com/data?token=secret123&key=apikey456'

      const result = piiRedactionService.redactUrl(sensitiveUrl)

      expect(result).not.toContain('secret123')
      expect(result).not.toContain('apikey456')
      expect(result).toContain('%5BREDACTED%5D') // URL encoded [REDACTED]
    })
  })

  describe('Audit Service Integration', () => {
    it('should log security events', async () => {
      await auditService.logSecurityEvent('unauthorized_access_attempt', {
        ip: '192.168.1.1',
        endpoint: '/api/secrets'
      })

      const events = await auditService.queryEvents({ category: 'security' })
      expect(events.events).toHaveLength(1)
      expect(events.events[0].event).toBe('unauthorized_access_attempt')
      expect(events.events[0].category).toBe('security')
    })

    it('should redact PII from audit logs', async () => {
      const sensitiveDetails = {
        userEmail: 'user@example.com',
        apiKey: 'sk-secret123',
        normalData: 'safe information'
      }

      await auditService.logDataEvent('data_access', sensitiveDetails)

      const events = await auditService.queryEvents({ category: 'data' })
      const loggedDetails = events.events[0].details

      expect(loggedDetails.userEmail).toBe('[REDACTED]')
      expect(loggedDetails.apiKey).toBe('[REDACTED]')
      expect(loggedDetails.normalData).toBe('safe information')
    })

    it('should provide audit statistics', async () => {
      await auditService.logSecurityEvent('login_attempt')
      await auditService.logSecurityEvent('password_change')
      await auditService.logDataEvent('data_export')

      const stats = await auditService.getAuditStatistics(1)

      expect(stats.totalEvents).toBe(3)
      expect(stats.eventsByCategory.security).toBe(2)
      expect(stats.eventsByCategory.data).toBe(1)
    })
  })

  describe('Export/Import Service Integration', () => {
    it('should export data without secrets by default', async () => {
      // Set up some test data
      mockStorage.set('servers', [{ id: '1', name: 'Test Server', apiToken: 'secret' }])
      mockStorage.set('settings', { theme: 'dark', telemetryEnabled: false })

      const exportedData = await exportImportService.exportData(false)
      const parsedData = JSON.parse(exportedData)

      expect(parsedData.includeSecrets).toBe(false)
      expect(parsedData.encryptedSecrets).toBeUndefined()
      expect(parsedData.data.servers[0].apiToken).toBe('[REDACTED]')
    })

    it('should validate import data format', async () => {
      const invalidData = '{"invalid": true}'

      const validation = await exportImportService.validateImportData(invalidData)

      expect(validation.valid).toBe(false)
      expect(validation.errors.length).toBeGreaterThan(0) // Should have validation errors
    })

    it('should import valid data successfully', async () => {
      const validExportData = {
        version: 1,
        timestamp: Date.now(),
        data: {
          settings: { theme: 'light', telemetryEnabled: true }
        },
        includeSecrets: false
      }

      await exportImportService.importData(JSON.stringify(validExportData))

      const storedSettings = mockStorage.get('settings')
      expect(storedSettings.theme).toBe('light')
      expect(storedSettings.telemetryEnabled).toBe(true)
    })
  })

  describe('End-to-End Security Integration', () => {
    it('should demonstrate complete security workflow', async () => {
      // 1. Set up encrypted secrets storage
      const passphrase = 'SecurePass123!'
      await secretsService.setStorageMode('encrypted', passphrase)
      
      // 2. Store API keys
      await secretsService.storeSecret('OPENAI_API_KEY', 'sk-test123', 'openai')
      await secretsService.storeSecret('ANTHROPIC_API_KEY', 'sk-ant-test456', 'anthropic')
      
      // 3. Export data with encrypted secrets
      const exportedData = await exportImportService.exportData(true, passphrase)
      const parsedExport = JSON.parse(exportedData)
      
      expect(parsedExport.includeSecrets).toBe(true)
      expect(parsedExport.encryptedSecrets).toBeDefined()
      
      // 4. Clear secrets and import them back
      await secretsService.clearAllSecrets()
      let retrievedSecret = await secretsService.getSecret('OPENAI_API_KEY')
      expect(retrievedSecret).toBeNull()
      
      // 5. Import with encrypted secrets
      await exportImportService.importData(exportedData, {
        importSecrets: true,
        secretsPassphrase: passphrase
      })
      
      // 6. Verify secrets are restored
      retrievedSecret = await secretsService.getSecret('OPENAI_API_KEY')
      expect(retrievedSecret).toBe('sk-test123')
    })

    it('should maintain security boundaries across services', async () => {
      // Test that services properly sanitize data when interacting
      const sensitiveData = {
        email: 'user@example.com',
        apiKey: 'sk-secret123',
        password: 'password123'
      }

      // Audit service should redact PII
      await auditService.logDataEvent('test_event', sensitiveData)
      const auditEvents = await auditService.queryEvents()
      const auditDetails = auditEvents.events[0].details

      expect(auditDetails.email).toBe('[REDACTED]')
      expect(auditDetails.apiKey).toBe('[REDACTED]')
      expect(auditDetails.password).toBe('[REDACTED]')

      // Network service should sanitize URLs
      const sensitiveUrl = 'https://api.example.com/data?token=secret&email=user@example.com'
      const sanitizedUrl = networkSecurityService.sanitizeUrlForLogging(sensitiveUrl)

      expect(sanitizedUrl).not.toContain('secret')
      expect(sanitizedUrl).not.toContain('user@example.com')
    })
  })
})