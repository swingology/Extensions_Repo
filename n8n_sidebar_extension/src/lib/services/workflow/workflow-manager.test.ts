import { describe, it, expect, beforeEach, vi } from 'vitest'
import { WorkflowManager, N8nWorkflow } from './workflow-manager'
import { Server } from '@/types'

describe('WorkflowManager', () => {
  let manager: WorkflowManager
  let mockServer: Server
  
  beforeEach(() => {
    manager = new WorkflowManager()
    mockServer = {
      id: 'test-server',
      name: 'Test Server',
      baseUrl: 'https://n8n.example.com',
      apiToken: 'test-token',
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
    
    vi.mocked(fetch).mockReset()
    vi.mocked(chrome.storage.local.get).mockResolvedValue({})
  })

  describe('Workflow Fetching', () => {
    it('should fetch workflows from API', async () => {
      const mockWorkflows: N8nWorkflow[] = [
        {
          id: 'workflow-1',
          name: 'Test Workflow 1',
          active: true,
          tags: ['test'],
          createdAt: '2023-01-01T00:00:00Z',
          updatedAt: '2023-01-01T00:00:00Z'
        },
        {
          id: 'workflow-2',
          name: 'Test Workflow 2',
          active: false,
          tags: ['test', 'inactive'],
          createdAt: '2023-01-01T00:00:00Z',
          updatedAt: '2023-01-01T00:00:00Z'
        }
      ]

      const mockResponse = {
        ok: true,
        status: 200,
        json: vi.fn().mockResolvedValue({ data: mockWorkflows })
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      const result = await manager.fetchWorkflows(mockServer, { useCache: false })

      expect(result).toEqual(mockWorkflows)
      expect(fetch).toHaveBeenCalledWith(
        'https://n8n.example.com/api/v1/workflows',
        expect.objectContaining({
          method: 'GET',
          headers: expect.objectContaining({
            'Authorization': 'Bearer test-token'
          })
        })
      )
    })

    it('should handle API errors', async () => {
      const mockResponse = {
        ok: false,
        status: 401,
        statusText: 'Unauthorized'
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      await expect(manager.fetchWorkflows(mockServer, { useCache: false }))
        .rejects.toThrow('Failed to fetch workflows: 401 Unauthorized')
    })

    it('should use cached data when available', async () => {
      const mockWorkflows: N8nWorkflow[] = [
        {
          id: 'cached-workflow',
          name: 'Cached Workflow',
          active: true,
          tags: [],
          createdAt: '2023-01-01T00:00:00Z',
          updatedAt: '2023-01-01T00:00:00Z'
        }
      ]

      // Set up cache
      manager['cache'].set(mockServer.id, {
        workflows: mockWorkflows,
        timestamp: Date.now(),
        serverId: mockServer.id,
        expiresAt: Date.now() + 300000 // 5 minutes from now
      })

      const result = await manager.fetchWorkflows(mockServer, { useCache: true })

      expect(result).toEqual(mockWorkflows)
      expect(fetch).not.toHaveBeenCalled()
    })

    it('should refresh expired cache', async () => {
      const oldWorkflows: N8nWorkflow[] = [
        {
          id: 'old-workflow',
          name: 'Old Workflow',
          active: true,
          tags: [],
          createdAt: '2023-01-01T00:00:00Z',
          updatedAt: '2023-01-01T00:00:00Z'
        }
      ]

      const newWorkflows: N8nWorkflow[] = [
        {
          id: 'new-workflow',
          name: 'New Workflow',
          active: true,
          tags: [],
          createdAt: '2023-01-01T00:00:00Z',
          updatedAt: '2023-01-01T00:00:00Z'
        }
      ]

      // Set up expired cache
      manager['cache'].set(mockServer.id, {
        workflows: oldWorkflows,
        timestamp: Date.now() - 600000, // 10 minutes ago
        serverId: mockServer.id,
        expiresAt: Date.now() - 300000 // 5 minutes ago (expired)
      })

      const mockResponse = {
        ok: true,
        status: 200,
        json: vi.fn().mockResolvedValue({ data: newWorkflows })
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      const result = await manager.fetchWorkflows(mockServer, { useCache: true })

      expect(result).toEqual(newWorkflows)
      expect(fetch).toHaveBeenCalled()
    })
  })

  describe('Webhook URL Building', () => {
    it('should build webhook URL for workflow with webhook node', () => {
      const workflow: N8nWorkflow = {
        id: 'webhook-workflow',
        name: 'Webhook Test',
        active: true,
        tags: [],
        createdAt: '2023-01-01T00:00:00Z',
        updatedAt: '2023-01-01T00:00:00Z',
        nodes: [
          {
            name: 'Webhook',
            type: 'n8n-nodes-base.webhook',
            position: [0, 0],
            parameters: {
              path: 'test-webhook',
              httpMethod: 'POST'
            }
          }
        ]
      }

      const url = manager.getWebhookUrl(workflow, mockServer)

      expect(url).toBe('https://n8n.example.com/webhook/test-webhook')
    })

    it('should return null for workflow without webhook node', () => {
      const workflow: N8nWorkflow = {
        id: 'no-webhook',
        name: 'No Webhook',
        active: true,
        tags: [],
        createdAt: '2023-01-01T00:00:00Z',
        updatedAt: '2023-01-01T00:00:00Z',
        nodes: [
          {
            name: 'Manual Trigger',
            type: 'n8n-nodes-base.manualTrigger',
            position: [0, 0]
          }
        ]
      }

      const url = manager.getWebhookUrl(workflow, mockServer)

      expect(url).toBeNull()
    })

    it('should handle server URLs with trailing slash', () => {
      const serverWithSlash = {
        ...mockServer,
        baseUrl: 'https://n8n.example.com/'
      }

      const workflow: N8nWorkflow = {
        id: 'webhook-workflow',
        name: 'Webhook Test',
        active: true,
        tags: [],
        createdAt: '2023-01-01T00:00:00Z',
        updatedAt: '2023-01-01T00:00:00Z',
        nodes: [
          {
            name: 'Webhook',
            type: 'n8n-nodes-base.webhook',
            position: [0, 0],
            parameters: {
              path: 'test-webhook'
            }
          }
        ]
      }

      const url = manager.getWebhookUrl(workflow, serverWithSlash)

      expect(url).toBe('https://n8n.example.com/webhook/test-webhook')
    })
  })

  describe('Workflow Searching', () => {
    it('should search workflows by name and tags', () => {
      const workflows: N8nWorkflow[] = [
        {
          id: '1',
          name: 'Email Automation',
          active: true,
          tags: ['email', 'automation'],
          createdAt: '2023-01-01T00:00:00Z',
          updatedAt: '2023-01-01T00:00:00Z'
        },
        {
          id: '2',
          name: 'Slack Notifications',
          active: true,
          tags: ['slack', 'notifications'],
          createdAt: '2023-01-01T00:00:00Z',
          updatedAt: '2023-01-01T00:00:00Z'
        },
        {
          id: '3',
          name: 'Database Sync',
          active: false,
          tags: ['database', 'sync'],
          createdAt: '2023-01-01T00:00:00Z',
          updatedAt: '2023-01-01T00:00:00Z'
        }
      ]

      const emailResults = manager.searchWorkflows(workflows, 'email')
      expect(emailResults).toHaveLength(1)
      expect(emailResults[0].name).toBe('Email Automation')

      const notificationResults = manager.searchWorkflows(workflows, 'notifications')
      expect(notificationResults).toHaveLength(1)
      expect(notificationResults[0].name).toBe('Slack Notifications')

      const allResults = manager.searchWorkflows(workflows, '')
      expect(allResults).toHaveLength(3)
    })

    it('should handle empty search results', () => {
      const workflows: N8nWorkflow[] = [
        {
          id: '1',
          name: 'Test Workflow',
          active: true,
          tags: [],
          createdAt: '2023-01-01T00:00:00Z',
          updatedAt: '2023-01-01T00:00:00Z'
        }
      ]

      const results = manager.searchWorkflows(workflows, 'nonexistent')
      expect(results).toHaveLength(0)
    })
  })

  describe('Workflow Filtering', () => {
    it('should filter workflows by active status', () => {
      const workflows: N8nWorkflow[] = [
        {
          id: '1',
          name: 'Active Workflow',
          active: true,
          tags: [],
          createdAt: '2023-01-01T00:00:00Z',
          updatedAt: '2023-01-01T00:00:00Z'
        },
        {
          id: '2',
          name: 'Inactive Workflow',
          active: false,
          tags: [],
          createdAt: '2023-01-01T00:00:00Z',
          updatedAt: '2023-01-01T00:00:00Z'
        }
      ]

      const activeResults = manager.filterWorkflows(workflows, { active: true })
      expect(activeResults).toHaveLength(1)
      expect(activeResults[0].active).toBe(true)

      const inactiveResults = manager.filterWorkflows(workflows, { active: false })
      expect(inactiveResults).toHaveLength(1)
      expect(inactiveResults[0].active).toBe(false)
    })
  })
})