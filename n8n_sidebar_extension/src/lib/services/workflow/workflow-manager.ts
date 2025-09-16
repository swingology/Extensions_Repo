import { Server } from '@/types'
import { StorageManager } from '@/lib/storage'
import { MessageType } from '@/types/messages'

export interface N8nWorkflow {
  id: string
  name: string
  active: boolean
  tags?: string[]
  createdAt: string
  updatedAt: string
  settings?: {
    executionOrder: string
    saveManualExecutions: boolean
    saveExecutionProgress: boolean
    saveDataErrorExecution: 'all' | 'none'
    saveDataSuccessExecution: 'all' | 'none'
  }
  nodes?: Array<{
    name: string
    type: string
    position: [number, number]
    parameters?: Record<string, any>
  }>
  connections?: Record<string, any>
}

export interface N8nExecution {
  id: string
  workflowId: string
  status: 'success' | 'error' | 'running' | 'waiting' | 'canceled'
  mode: 'manual' | 'trigger' | 'webhook'
  startedAt: string
  stoppedAt?: string
  executionTime?: number
  data?: {
    resultData: {
      runData: Record<string, any>
      error?: any
    }
  }
}

export interface WorkflowCacheEntry {
  workflows: N8nWorkflow[]
  timestamp: number
  serverId: string
  expiresAt: number
}

export class WorkflowManager {
  private cache = new Map<string, WorkflowCacheEntry>()
  private storage: StorageManager
  private readonly CACHE_TTL = 5 * 60 * 1000 // 5 minutes

  constructor() {
    this.storage = StorageManager.getInstance()
  }

  // Workflow Discovery
  async fetchWorkflows(server: Server, options: { useCache?: boolean } = {}): Promise<N8nWorkflow[]> {
    console.log('WM: fetchWorkflows called with server:', server.id, 'options:', options)
    const { useCache = true } = options
    const forceRefresh = !useCache
    const cacheKey = server.id
    const cached = this.cache.get(cacheKey)

    // Return cached data if valid and not forcing refresh
    if (!forceRefresh && cached && Date.now() < cached.expiresAt) {
      console.log('WM: Returning cached workflows:', cached.workflows.length)
      return cached.workflows
    }

    if (!server.apiToken) {
      console.log('WM: No API token found for server')
      throw new Error('API token required for workflow discovery')
    }

    try {
      console.log('WM: Calling fetchWorkflowsFromAPI...')
      const workflows = await this.fetchWorkflowsFromAPI(server)
      console.log('WM: fetchWorkflowsFromAPI returned:', workflows.length, 'workflows')
      
      // Cache the results
      this.cache.set(cacheKey, {
        workflows,
        timestamp: Date.now(),
        serverId: server.id,
        expiresAt: Date.now() + this.CACHE_TTL
      })

      return workflows
    } catch (error) {
      console.error('WM: fetchWorkflowsFromAPI failed:', error)
      // If we have cached data, return it as fallback
      if (cached) {
        console.warn('Failed to fetch fresh workflows, using cached data:', error)
        return cached.workflows
      }
      throw error
    }
  }

  private async fetchWorkflowsFromAPI(server: Server): Promise<N8nWorkflow[]> {
    // Use service worker to avoid CORS issues
    console.log('WM: Sending message to service worker:', MessageType.GET_WORKFLOWS, server.id);
    const response = await chrome.runtime.sendMessage({
      type: MessageType.GET_WORKFLOWS,
      payload: { serverId: server.id }
    })

    console.log('WM: Received response from service worker:', response);

    if (!response) {
      throw new Error('No response from service worker')
    }

    if (!response.success) {
      throw new Error(response.error || 'Failed to fetch workflows')
    }

    const workflows = response.data || []
    console.log('WM: Raw workflows data from service worker:', workflows)
    console.log('WM: Raw workflows count:', workflows.length)
    console.log('WM: First workflow sample:', workflows[0])
    
    // Transform workflows to match our interface if needed
    const transformedWorkflows = workflows.map((workflow: any, index: number) => {
      console.log(`WM: Processing workflow ${index}:`, {
        id: workflow.id,
        name: workflow.name, 
        active: workflow.active,
        hasNodes: !!workflow.nodes,
        tagsCount: workflow.tags?.length || 0
      })
      
      const transformed = {
        id: workflow.id || `workflow-${index}`,
        name: workflow.name || 'Unnamed Workflow',
        active: Boolean(workflow.active),
        tags: Array.isArray(workflow.tags) ? workflow.tags : [],
        createdAt: workflow.createdAt || new Date().toISOString(),
        updatedAt: workflow.updatedAt || new Date().toISOString(),
        settings: workflow.settings || {},
        nodes: workflow.nodes || [],
        connections: workflow.connections || {}
      }
      
      return transformed
    })
    
    console.log('WM: Transformed workflows count:', transformedWorkflows.length)
    console.log('WM: First transformed workflow:', transformedWorkflows[0])
    return transformedWorkflows
  }

  // Manual webhook management
  async addManualWebhook(serverId: string, webhook: {
    name: string
    url: string
    method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
    defaultBody?: string
    headers?: Record<string, string>
  }): Promise<void> {
    const servers = await this.storage.getServers()
    const server = servers.find(s => s.id === serverId)
    
    if (!server) {
      throw new Error('Server not found')
    }

    const manualWebhook = {
      id: crypto.randomUUID(),
      ...webhook
    }

    const updatedWebhooks = [...(server.manualWebhooks || []), manualWebhook]
    await this.storage.updateServer(serverId, { manualWebhooks: updatedWebhooks })
  }

  async removeManualWebhook(serverId: string, webhookId: string): Promise<void> {
    const servers = await this.storage.getServers()
    const server = servers.find(s => s.id === serverId)
    
    if (!server) {
      throw new Error('Server not found')
    }

    const updatedWebhooks = (server.manualWebhooks || []).filter(w => w.id !== webhookId)
    await this.storage.updateServer(serverId, { manualWebhooks: updatedWebhooks })
  }

  // Workflow search and filtering
  searchWorkflows(workflows: N8nWorkflow[], query: string): N8nWorkflow[] {
    if (!query.trim()) {
      return workflows
    }

    const searchTerm = query.toLowerCase()
    return workflows.filter(workflow => 
      workflow.name.toLowerCase().includes(searchTerm) ||
      workflow.tags?.some(tag => tag.toLowerCase().includes(searchTerm)) ||
      workflow.id.toLowerCase().includes(searchTerm)
    )
  }

  filterWorkflows(workflows: N8nWorkflow[], filters: {
    active?: boolean
    tags?: string[]
    hasWebhook?: boolean
  }): N8nWorkflow[] {
    return workflows.filter(workflow => {
      // Filter by active status
      if (filters.active !== undefined && workflow.active !== filters.active) {
        return false
      }

      // Filter by tags
      if (filters.tags && filters.tags.length > 0) {
        const workflowTags = workflow.tags || []
        const hasMatchingTag = filters.tags.some(tag => 
          workflowTags.some(workflowTag => 
            workflowTag.toLowerCase().includes(tag.toLowerCase())
          )
        )
        if (!hasMatchingTag) {
          return false
        }
      }

      // Filter by webhook presence
      if (filters.hasWebhook !== undefined) {
        const hasWebhookTrigger = workflow.nodes?.some(node => 
          node.type === 'n8n-nodes-base.webhook' || 
          node.type === 'webhook'
        )
        if (hasWebhookTrigger !== filters.hasWebhook) {
          return false
        }
      }

      return true
    })
  }

  // Run History
  async fetchExecutionHistory(server: Server, options: {
    limit?: number
    workflowId?: string
    status?: string
    includeData?: boolean
  } = {}): Promise<N8nExecution[]> {
    if (!server.apiToken) {
      throw new Error('API token required for execution history')
    }

    // Use service worker to avoid CORS issues
    const response = await chrome.runtime.sendMessage({
      type: MessageType.GET_EXECUTIONS,
      payload: { 
        serverId: server.id,
        options
      }
    })

    if (!response) {
      throw new Error('No response from service worker')
    }

    if (!response.success) {
      throw new Error(response.error || 'Failed to fetch execution history')
    }

    return response.data || []
  }

  async fetchExecution(server: Server, executionId: string): Promise<N8nExecution> {
    if (!server.apiToken) {
      throw new Error('API token required for execution details')
    }

    // Use service worker to avoid CORS issues
    const response = await chrome.runtime.sendMessage({
      type: MessageType.GET_EXECUTION,
      payload: { 
        serverId: server.id,
        executionId
      }
    })

    if (!response) {
      throw new Error('No response from service worker')
    }

    if (!response.success) {
      throw new Error(response.error || 'Failed to fetch execution')
    }

    return response.data
  }

  // Get webhook URL from workflow
  getWebhookUrl(workflow: N8nWorkflow, server: Server): string | null {
    if (!workflow.nodes) {
      return null
    }

    const webhookNode = workflow.nodes.find(node => 
      node.type === 'n8n-nodes-base.webhook' || node.type === 'webhook'
    )

    if (!webhookNode || !webhookNode.parameters?.path) {
      return null
    }

    const path = webhookNode.parameters.path
    
    try {
      const baseUrl = server.baseUrl.endsWith('/') ? server.baseUrl.slice(0, -1) : server.baseUrl
      return `${baseUrl}/webhook/${path}`
    } catch {
      return null
    }
  }

  // Clear cache
  clearCache(serverId?: string): void {
    if (serverId) {
      this.cache.delete(serverId)
    } else {
      this.cache.clear()
    }
  }

  // Get cache stats
  getCacheStats(): { total: number, expired: number, fresh: number } {
    const now = Date.now()
    let expired = 0
    let fresh = 0

    for (const entry of this.cache.values()) {
      if (now >= entry.expiresAt) {
        expired++
      } else {
        fresh++
      }
    }

    return {
      total: this.cache.size,
      expired,
      fresh
    }
  }
}