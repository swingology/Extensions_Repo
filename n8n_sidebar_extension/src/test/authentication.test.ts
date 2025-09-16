import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ServerManager } from '@/lib/services/server-manager'
import { Server } from '@/types'

// Mock fetch globally
global.fetch = vi.fn()

describe('X-N8N-API-KEY Authentication', () => {
  let serverManager: ServerManager
  let mockServer: Server

  beforeEach(() => {
    vi.clearAllMocks()
    serverManager = new ServerManager()
    mockServer = {
      id: 'test-server',
      name: 'Test Server',
      baseUrl: 'https://test.example.com',
      apiToken: 'test-api-key-123',
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
  })

  it('should use X-N8N-API-KEY header when API token is provided', async () => {
    // Mock successful response
    const mockResponse = {
      ok: true,
      status: 200,
      statusText: 'OK',
      json: vi.fn().mockResolvedValue({ data: [] }),
      headers: new Headers()
    }
    ;(fetch as any).mockResolvedValue(mockResponse)

    await serverManager.testConnection(mockServer)

    // Check that fetch was called with correct headers
    expect(fetch).toHaveBeenCalledWith(
      'https://test.example.com/api/v1/workflows',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          'X-N8N-API-KEY': 'test-api-key-123',
          'Content-Type': 'application/json',
          'User-Agent': 'n8n-sidebar-extension/0.1.0'
        })
      })
    )
  })

  it('should not include X-N8N-API-KEY header when API token is not provided', async () => {
    const serverWithoutToken: Server = {
      ...mockServer,
      apiToken: undefined
    }

    const mockResponse = {
      ok: true,
      status: 200,
      statusText: 'OK',
      json: vi.fn().mockResolvedValue({ data: [] }),
      headers: new Headers()
    }
    ;(fetch as any).mockResolvedValue(mockResponse)

    await serverManager.testConnection(serverWithoutToken)

    // Check that fetch was called without X-N8N-API-KEY header
    const fetchCall = (fetch as any).mock.calls[0]
    const headers = fetchCall[1].headers
    expect(headers).not.toHaveProperty('X-N8N-API-KEY')
    expect(headers).toHaveProperty('Content-Type', 'application/json')
    expect(headers).toHaveProperty('User-Agent', 'n8n-sidebar-extension/0.1.0')
  })

  it('should handle 401 unauthorized response correctly', async () => {
    const mockResponse = {
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: vi.fn().mockResolvedValue({ error: 'Invalid API key' })
    }
    ;(fetch as any).mockResolvedValue(mockResponse)

    const result = await serverManager.testConnection(mockServer)

    expect(result).toEqual(
      expect.objectContaining({
        success: false,
        status: 'unauthorized',
        statusCode: 401,
        errorMessage: 'Authentication failed'
      })
    )
  })

  it('should include custom headers along with authentication', async () => {
    const serverWithCustomHeaders: Server = {
      ...mockServer,
      headers: {
        'Custom-Header': 'custom-value',
        'Another-Header': 'another-value'
      }
    }

    const mockResponse = {
      ok: true,
      status: 200,
      statusText: 'OK',
      json: vi.fn().mockResolvedValue({ data: [] }),
      headers: new Headers()
    }
    ;(fetch as any).mockResolvedValue(mockResponse)

    await serverManager.testConnection(serverWithCustomHeaders)

    // Check that both custom and auth headers are included
    expect(fetch).toHaveBeenCalledWith(
      'https://test.example.com/api/v1/workflows',
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-N8N-API-KEY': 'test-api-key-123',
          'Content-Type': 'application/json',
          'User-Agent': 'n8n-sidebar-extension/0.1.0',
          'Custom-Header': 'custom-value',
          'Another-Header': 'another-value'
        })
      })
    )
  })
})