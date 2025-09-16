import { describe, it, expect, beforeEach, vi } from 'vitest'
import { WorkflowManager, N8nWorkflow } from '@/lib/services/workflow/workflow-manager'
import { ExecutionService, ExecutionRequest } from '@/lib/services/workflow/execution-service'
import { PayloadTemplateService } from '@/lib/services/workflow/payload-template-service'
import { ExecutionLogger } from '@/lib/services/workflow/execution-logger'
import { Server } from '@/types'

describe('Workflow Execution Integration', () => {
  let workflowManager: WorkflowManager
  let executionService: ExecutionService
  let templateService: PayloadTemplateService
  let executionLogger: ExecutionLogger
  let mockServer: Server
  let mockWorkflow: N8nWorkflow

  beforeEach(() => {
    workflowManager = new WorkflowManager()
    executionService = new ExecutionService()
    templateService = new PayloadTemplateService()
    executionLogger = new ExecutionLogger()

    mockServer = {
      id: 'test-server-id',
      name: 'Test Server',
      baseUrl: 'https://n8n.test.com',
      apiToken: 'test-api-token',
      createdAt: Date.now(),
      updatedAt: Date.now()
    }

    mockWorkflow = {
      id: 'test-workflow-id',
      name: 'Test Workflow',
      active: true,
      tags: ['test'],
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

    vi.mocked(fetch).mockReset()
    vi.mocked(chrome.storage.local.get).mockResolvedValue({})
    vi.mocked(chrome.storage.local.set).mockResolvedValue(undefined)
  })

  describe('End-to-End Workflow Execution', () => {
    it('should execute a complete workflow pipeline', async () => {
      // 1. Generate webhook URL
      const webhookUrl = workflowManager.getWebhookUrl(mockWorkflow, mockServer)
      expect(webhookUrl).toBe('https://n8n.test.com/webhook/test-webhook')

      // 2. Process payload template
      const template = '{"user": "{{username}}", "timestamp": {{timestamp}}}'
      const processedPayload = templateService.processTemplate(template, { username: 'testuser' })
      expect(processedPayload).toMatch(/{"user": "testuser", "timestamp": \d+}/)

      // 3. Mock successful webhook execution
      const mockResponse = {
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers({ 'content-type': 'application/json' }),
        text: vi.fn().mockResolvedValue('{"success": true, "executionId": "exec-123"}')
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      // 4. Execute webhook
      const executionRequest: ExecutionRequest = {
        url: webhookUrl,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: processedPayload,
        server: mockServer,
        workflowId: mockWorkflow.id,
        workflowName: mockWorkflow.name
      }

      const result = await executionService.executeWebhook(executionRequest)

      // 5. Verify execution result
      expect(result.success).toBe(true)
      expect(result.status).toBe(200)
      expect(result.executionId).toBe('exec-123')
      expect(result.body).toBe('{"success": true, "executionId": "exec-123"}')

      // 6. Verify fetch was called with correct parameters
      expect(fetch).toHaveBeenCalledWith(
        webhookUrl,
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Content-Type': 'application/json'
          }),
          body: processedPayload
        })
      )
    })

    it('should handle workflow execution errors gracefully', async () => {
      // Mock failed webhook execution
      const mockResponse = {
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        headers: new Headers(),
        text: vi.fn().mockResolvedValue('Server error occurred')
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      const webhookUrl = workflowManager.getWebhookUrl(mockWorkflow, mockServer)
      const executionRequest: ExecutionRequest = {
        url: webhookUrl!,
        method: 'POST',
        server: mockServer,
        workflowId: mockWorkflow.id,
        workflowName: mockWorkflow.name
      }

      const result = await executionService.executeWebhook(executionRequest)

      expect(result.success).toBe(false)
      expect(result.status).toBe(500)
      expect(result.statusText).toBe('Internal Server Error')
      expect(result.body).toBe('Server error occurred')
    })

    it('should work with workflows that have no webhook node', () => {
      const workflowWithoutWebhook: N8nWorkflow = {
        ...mockWorkflow,
        nodes: [
          {
            name: 'Manual Trigger',
            type: 'n8n-nodes-base.manualTrigger',
            position: [0, 0]
          }
        ]
      }

      const webhookUrl = workflowManager.getWebhookUrl(workflowWithoutWebhook, mockServer)
      expect(webhookUrl).toBeNull()
    })
  })

  describe('Template Processing Integration', () => {
    it('should process complex templates with multiple variable types', () => {
      const template = JSON.stringify({
        user: '{{username}}',
        email: '{{email}}',
        timestamp: '{{timestamp}}',
        uuid: '{{uuid}}',
        metadata: {
          processed: true,
          count: 42
        }
      })

      const variables = {
        username: 'john.doe',
        email: 'john@example.com'
      }

      const result = templateService.processTemplate(template, variables)
      const parsed = JSON.parse(result)

      expect(parsed.user).toBe('john.doe')
      expect(parsed.email).toBe('john@example.com')
      expect(parsed.timestamp).toMatch(/^\d{13}$/)
      expect(parsed.uuid).toMatch(/^test-uuid-/)
      expect(parsed.metadata.processed).toBe(true)
      expect(parsed.metadata.count).toBe(42)
    })

    it('should extract all variable types from template', () => {
      const template = '{{name}} {{email}} {{count}} {{active}} {{timestamp}} {{data}}'
      const variables = templateService.extractVariables(template)

      expect(variables).toHaveLength(6)
      
      const variableNames = variables.map(v => v.name)
      expect(variableNames).toEqual(['name', 'email', 'count', 'active', 'timestamp', 'data'])
      
      // Check inferred types
      const typeMap = variables.reduce((acc, v) => ({ ...acc, [v.name]: v.type }), {})
      expect(typeMap).toEqual({
        name: 'string',
        email: 'string',  
        count: 'number',
        active: 'boolean',
        timestamp: 'date',
        data: 'json'
      })
    })
  })

  describe('Service Integration', () => {
    it('should work together for workflow discovery and execution', async () => {
      // Mock workflow fetching
      const mockWorkflows = [mockWorkflow]
      const mockResponse = {
        ok: true,
        status: 200,
        json: vi.fn().mockResolvedValue({ data: mockWorkflows })
      }
      vi.mocked(fetch).mockResolvedValue(mockResponse as any)

      // Fetch workflows
      const workflows = await workflowManager.fetchWorkflows(mockServer, { useCache: false })
      expect(workflows).toEqual(mockWorkflows)

      // Search workflows
      const searchResults = workflowManager.searchWorkflows(workflows, 'test')
      expect(searchResults).toHaveLength(1)
      expect(searchResults[0].name).toBe('Test Workflow')

      // Get webhook URL
      const webhookUrl = workflowManager.getWebhookUrl(searchResults[0], mockServer)
      expect(webhookUrl).toBeTruthy()

      // Workflow should be found and executable
      expect(workflows[0].active).toBe(true)
      expect(webhookUrl).toContain('/webhook/test-webhook')
    })
  })

  describe('Error Handling Integration', () => {
    it('should gracefully handle various error scenarios', async () => {
      // Test network error
      vi.mocked(fetch).mockRejectedValue(new Error('Network unavailable'))

      const webhookUrl = mockServer.baseUrl + '/webhook/test'
      const executionRequest: ExecutionRequest = {
        url: webhookUrl,
        method: 'POST',
        server: mockServer
      }

      const result = await executionService.executeWebhook(executionRequest)
      expect(result.success).toBe(false)
      expect(result.error).toBe('Network unavailable')
    })

    it('should validate template inputs', () => {
      // Empty template is actually valid in the current implementation
      const emptyValidation = templateService.validateTemplate('')
      expect(emptyValidation.isValid).toBe(true)

      // Valid template body
      const validValidation = templateService.validateTemplate('{"test": "value"}')
      expect(validValidation.isValid).toBe(true)
      expect(validValidation.errors).toHaveLength(0)

      // Invalid template with mismatched brackets
      const invalidValidation = templateService.validateTemplate('{"test": "{{unclosed"}')
      expect(invalidValidation.isValid).toBe(false)
      expect(invalidValidation.errors.length).toBeGreaterThan(0)
    })
  })
})