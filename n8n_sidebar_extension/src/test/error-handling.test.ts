import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ExecutionService } from '@/lib/services/workflow/execution-service'
import { WorkflowManager } from '@/lib/services/workflow/workflow-manager'
import { PayloadTemplateService } from '@/lib/services/workflow/payload-template-service'
import { Server } from '@/types'

describe('Error Handling', () => {
  let executionService: ExecutionService
  let workflowManager: WorkflowManager
  let templateService: PayloadTemplateService
  let mockServer: Server

  beforeEach(() => {
    executionService = new ExecutionService()
    workflowManager = new WorkflowManager()
    templateService = new PayloadTemplateService()

    mockServer = {
      id: 'test-server',
      name: 'Test Server',
      baseUrl: 'https://test.example.com',
      createdAt: Date.now(),
      updatedAt: Date.now()
    }

    vi.mocked(fetch).mockReset()
  })

  describe('Network Errors', () => {
    it('should handle connection timeouts', async () => {
      vi.mocked(fetch).mockRejectedValue(new Error('Request timeout'))

      const result = await executionService.executeWebhook({
        url: 'https://test.example.com/webhook',
        method: 'POST',
        server: mockServer
      })

      expect(result.success).toBe(false)
      expect(result.error).toBe('Request timeout')
    })

    it('should handle DNS resolution failures', async () => {
      vi.mocked(fetch).mockRejectedValue(new Error('getaddrinfo ENOTFOUND'))

      const result = await executionService.executeWebhook({
        url: 'https://nonexistent.example.com/webhook',
        method: 'POST',
        server: mockServer
      })

      expect(result.success).toBe(false)
      expect(result.error).toBe('getaddrinfo ENOTFOUND')
    })
  })

  describe('HTTP Error Responses', () => {
    it('should handle 401 Unauthorized', async () => {
      const mockResponse = {
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        headers: new Headers(),
        text: vi.fn().mockResolvedValue('Invalid API token')
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      const result = await executionService.executeWebhook({
        url: 'https://test.example.com/webhook',
        method: 'POST',
        server: mockServer
      })

      expect(result.success).toBe(false)
      expect(result.status).toBe(401)
      expect(result.statusText).toBe('Unauthorized')
    })

    it('should handle 404 Not Found', async () => {
      const mockResponse = {
        ok: false,
        status: 404,
        statusText: 'Not Found',
        headers: new Headers(),
        text: vi.fn().mockResolvedValue('Webhook not found')
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      const result = await executionService.executeWebhook({
        url: 'https://test.example.com/webhook/missing',
        method: 'POST',
        server: mockServer
      })

      expect(result.success).toBe(false)
      expect(result.status).toBe(404)
      expect(result.body).toBe('Webhook not found')
    })

    it('should handle 500 Internal Server Error', async () => {
      const mockResponse = {
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        headers: new Headers(),
        text: vi.fn().mockResolvedValue('Server crashed')
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      const result = await executionService.executeWebhook({
        url: 'https://test.example.com/webhook',
        method: 'POST',
        server: mockServer
      })

      expect(result.success).toBe(false)
      expect(result.status).toBe(500)
      expect(result.error).toBeUndefined() // Error comes from body, not error field
      expect(result.body).toBe('Server crashed')
    })
  })

  describe('Invalid Input Handling', () => {
    it('should handle malformed URLs', async () => {
      vi.mocked(fetch).mockRejectedValue(new TypeError('Invalid URL'))

      const result = await executionService.executeWebhook({
        url: 'not-a-valid-url',
        method: 'POST',
        server: mockServer
      })

      expect(result.success).toBe(false)
      expect(result.error).toBe('Invalid URL')
    })

    it('should handle missing server information', async () => {
      const serverWithoutUrl = {
        ...mockServer,
        baseUrl: ''
      }

      const result = await executionService.executeWebhook({
        url: '',
        method: 'POST',
        server: serverWithoutUrl
      })

      expect(result.success).toBe(false)
      expect(result.error).toBeTruthy()
    })
  })

  describe('Workflow Manager Error Handling', () => {
    it('should handle API token missing', async () => {
      const serverWithoutToken = { ...mockServer }
      delete serverWithoutToken.apiToken

      await expect(
        workflowManager.fetchWorkflows(serverWithoutToken, { useCache: false })
      ).rejects.toThrow('API token required')
    })

    it('should handle invalid API responses', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        json: vi.fn().mockResolvedValue({ invalid: 'response' }) // Missing 'data' field
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      await expect(
        workflowManager.fetchWorkflows(mockServer, { useCache: false })
      ).rejects.toThrow('Invalid response format')
    })

    it('should handle JSON parse errors', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        json: vi.fn().mockRejectedValue(new Error('Unexpected token'))
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      await expect(
        workflowManager.fetchWorkflows(mockServer, { useCache: false })
      ).rejects.toThrow('Unexpected token')
    })
  })

  describe('Template Processing Error Handling', () => {
    it('should handle malformed variable syntax', () => {
      const template = 'Hello {{name} missing closing bracket'
      const result = templateService.processTemplate(template, { name: 'John' })
      
      // Should not throw, just leave malformed syntax as-is
      expect(result).toBe(template)
    })

    it('should handle null/undefined variables gracefully', () => {
      const template = 'Hello {{name}}, your score is {{score}}'
      const variables = { name: null, score: undefined }
      
      const result = templateService.processTemplate(template, variables)
      
      expect(result).toBe('Hello , your score is ')
    })

    it('should handle circular reference in variables', () => {
      const circularObj: any = { name: 'test' }
      circularObj.self = circularObj
      
      const template = 'Data: {{data}}'
      
      // Should handle circular reference gracefully without throwing
      expect(() => {
        templateService.processTemplate(template, { data: circularObj })
      }).not.toThrow()
    })
  })

  describe('Graceful Degradation', () => {
    it('should work without network connectivity', async () => {
      // Test that the application can still function for basic operations
      // when network requests fail
      
      const template = '{"user": "{{name}}", "offline": true}'
      const result = templateService.processTemplate(template, { name: 'user' })
      
      expect(result).toBe('{"user": "user", "offline": true}')
      
      // Extracting variables should work offline
      const variables = templateService.extractVariables(template)
      expect(variables).toHaveLength(1)
      expect(variables[0].name).toBe('name')
    })

    it('should provide meaningful error messages', async () => {
      vi.mocked(fetch).mockRejectedValue(new Error('fetch is not defined'))

      const result = await executionService.executeWebhook({
        url: 'https://test.example.com/webhook',
        method: 'POST',
        server: mockServer
      })

      expect(result.success).toBe(false)
      expect(result.error).toBe('fetch is not defined')
      expect(result.timestamp).toBeDefined()
      expect(result.duration).toBeGreaterThan(0)
    })
  })
})