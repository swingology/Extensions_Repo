import { describe, it, expect, beforeEach, vi } from 'vitest'
import { ExecutionService, ExecutionRequest } from './execution-service'

describe('ExecutionService', () => {
  let service: ExecutionService
  let mockServer: any
  
  beforeEach(() => {
    service = new ExecutionService()
    mockServer = {
      id: 'test-server',
      name: 'Test Server',
      baseUrl: 'https://test.example.com',
      timeout: 5000
    }
    
    // Reset fetch mock
    vi.mocked(fetch).mockReset()
  })

  describe('Webhook Execution', () => {
    it('should execute webhook successfully', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers({ 'content-type': 'application/json' }),
        text: vi.fn().mockResolvedValue('{"success": true}'),
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      const request: ExecutionRequest = {
        url: 'https://test.example.com/webhook/test',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"test": true}',
        server: mockServer
      }

      const result = await service.executeWebhook(request)

      expect(result.success).toBe(true)
      expect(result.status).toBe(200)
      expect(result.body).toBe('{"success": true}')
      expect(result.duration).toBeGreaterThan(0)
      expect(fetch).toHaveBeenCalledWith(
        request.url,
        expect.objectContaining({
          method: 'POST',
          headers: request.headers,
          body: request.body
        })
      )
    })

    it('should handle HTTP errors', async () => {
      const mockResponse = {
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        headers: new Headers(),
        text: vi.fn().mockResolvedValue('Bad request body'),
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      const request: ExecutionRequest = {
        url: 'https://test.example.com/webhook/test',
        method: 'POST',
        server: mockServer
      }

      const result = await service.executeWebhook(request)

      expect(result.success).toBe(false)
      expect(result.status).toBe(400)
      expect(result.statusText).toBe('Bad Request')
      expect(result.body).toBe('Bad request body')
    })

    it('should handle network errors', async () => {
      vi.mocked(fetch).mockRejectedValue(new Error('Network error'))

      const request: ExecutionRequest = {
        url: 'https://test.example.com/webhook/test',
        method: 'GET',
        server: mockServer
      }

      const result = await service.executeWebhook(request)

      expect(result.success).toBe(false)
      expect(result.error).toBe('Network error')
    })

    it('should respect timeout settings', async () => {
      const request: ExecutionRequest = {
        url: 'https://test.example.com/webhook/test',
        method: 'GET',
        server: { ...mockServer, timeout: 1000 }
      }

      const mockResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers(),
        text: vi.fn().mockResolvedValue('success'),
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      await service.executeWebhook(request)

      expect(fetch).toHaveBeenCalledWith(
        request.url,
        expect.objectContaining({
          signal: expect.any(AbortSignal)
        })
      )
    })
  })

  describe('Retry Mechanism', () => {
    it('should retry on retryable errors', async () => {
      // First call fails, second succeeds
      vi.mocked(fetch)
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          statusText: 'OK',
          headers: new Headers(),
          text: vi.fn().mockResolvedValue('success'),
        } as any)

      const request: ExecutionRequest = {
        url: 'https://test.example.com/webhook/test',
        method: 'POST',
        server: mockServer
      }

      const result = await service.executeWebhook(request, { retryCount: 1 })

      expect(result.success).toBe(true)
      expect(fetch).toHaveBeenCalledTimes(2)
    })

    it('should not retry on non-retryable errors', async () => {
      const mockResponse = {
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        headers: new Headers(),
        text: vi.fn().mockResolvedValue('Unauthorized'),
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      const request: ExecutionRequest = {
        url: 'https://test.example.com/webhook/test',
        method: 'POST',
        server: mockServer
      }

      const result = await service.executeWebhook(request, { retryCount: 2 })

      expect(result.success).toBe(false)
      expect(result.status).toBe(401)
      expect(fetch).toHaveBeenCalledTimes(1) // No retries for 401
    })

    it('should exhaust all retry attempts', async () => {
      vi.mocked(fetch).mockRejectedValue(new Error('Network error'))

      const request: ExecutionRequest = {
        url: 'https://test.example.com/webhook/test',
        method: 'POST',
        server: mockServer
      }

      const result = await service.executeWebhook(request, { retryCount: 3 })

      expect(result.success).toBe(false)
      expect(result.error).toBe('Network error')
      expect(fetch).toHaveBeenCalledTimes(4) // Original + 3 retries
    })
  })

  describe('Request Building', () => {
    it('should handle GET requests without body', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers(),
        text: vi.fn().mockResolvedValue('success'),
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      const request: ExecutionRequest = {
        url: 'https://test.example.com/webhook/test',
        method: 'GET',
        server: mockServer
      }

      await service.executeWebhook(request)

      expect(fetch).toHaveBeenCalledWith(
        request.url,
        expect.objectContaining({
          method: 'GET',
          body: undefined
        })
      )
    })

    it('should include custom headers', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers(),
        text: vi.fn().mockResolvedValue('success'),
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      const customHeaders = {
        'X-Custom-Header': 'test-value',
        'Authorization': 'Bearer token'
      }

      const request: ExecutionRequest = {
        url: 'https://test.example.com/webhook/test',
        method: 'POST',
        headers: customHeaders,
        server: mockServer
      }

      await service.executeWebhook(request)

      expect(fetch).toHaveBeenCalledWith(
        request.url,
        expect.objectContaining({
          headers: expect.objectContaining(customHeaders)
        })
      )
    })
  })

  describe('Response Processing', () => {
    it('should extract execution ID from response', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers(),
        text: vi.fn().mockResolvedValue('{"executionId": "exec-123", "success": true}'),
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      const request: ExecutionRequest = {
        url: 'https://test.example.com/webhook/test',
        method: 'POST',
        server: mockServer
      }

      const result = await service.executeWebhook(request)

      expect(result.executionId).toBe('exec-123')
    })

    it('should handle non-JSON responses', async () => {
      const mockResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers({ 'content-type': 'text/plain' }),
        text: vi.fn().mockResolvedValue('Plain text response'),
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      const request: ExecutionRequest = {
        url: 'https://test.example.com/webhook/test',
        method: 'GET',
        server: mockServer
      }

      const result = await service.executeWebhook(request)

      expect(result.success).toBe(true)
      expect(result.body).toBe('Plain text response')
      expect(result.executionId).toBeUndefined()
    })
  })
})