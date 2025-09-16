import { Server } from '@/types'
import { N8nWorkflow } from './workflow-manager'

export interface ExecutionRequest {
  url: string
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
  headers?: Record<string, string>
  body?: string
  timeout?: number
  server: Server
  workflowId?: string
  workflowName?: string
}

export interface ExecutionResult {
  success: boolean
  status: number
  statusText: string
  headers: Record<string, string>
  body: string
  duration: number
  timestamp: number
  executionId?: string
  error?: string
  extensionActions?: ExtensionActions
}

export interface ExtensionActions {
  notifications?: NotificationAction[]
  browserActions?: BrowserAction[]
}

export interface NotificationAction {
  type: 'success' | 'error' | 'info' | 'warning'
  title?: string
  message: string
  duration?: number
}

export interface BrowserAction {
  type: 'openTab' | 'closeTab' | 'notification' | 'badge' | 'bookmark'
  params: {
    url?: string
    title?: string
    text?: string
    tabId?: number
    badgeText?: string
    badgeColor?: string
  }
}

export interface ExecutionOptions {
  includeHeaders?: boolean
  followRedirects?: boolean
  validateSSL?: boolean
  retryCount?: number
  retryDelay?: number
  idempotencyKey?: string
}

export class ExecutionService {
  private activeExecutions = new Map<string, AbortController>()

  async executeWebhook(
    request: ExecutionRequest, 
    options: ExecutionOptions = {}
  ): Promise<ExecutionResult> {
    const executionId = crypto.randomUUID()
    const controller = new AbortController()
    
    // Store for potential cancellation
    this.activeExecutions.set(executionId, controller)

    const startTime = Date.now()

    try {
      const result = await this.performExecution(request, options, controller)
      
      // Try to extract n8n execution ID from response
      const n8nExecutionId = this.extractExecutionId(result.headers, result.body)
      
      return {
        ...result,
        duration: Date.now() - startTime,
        timestamp: startTime,
        executionId: n8nExecutionId,
        extensionActions: this.parseExtensionActions(result.body)
      }
    } catch (error) {
      const duration = Date.now() - startTime
      
      if (error instanceof Error && error.name === 'AbortError') {
        return {
          success: false,
          status: 0,
          statusText: 'Execution cancelled',
          headers: {},
          body: '',
          duration,
          timestamp: startTime,
          error: 'Execution was cancelled by user'
        }
      }

      return {
        success: false,
        status: 0,
        statusText: 'Network Error',
        headers: {},
        body: '',
        duration,
        timestamp: startTime,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    } finally {
      this.activeExecutions.delete(executionId)
    }
  }

  private async performExecution(
    request: ExecutionRequest,
    options: ExecutionOptions,
    controller: AbortController
  ): Promise<Omit<ExecutionResult, 'duration' | 'timestamp'>> {
    const headers = this.buildHeaders(request, options)
    const timeout = request.timeout || request.server.timeout || 30000

    // Set up timeout
    const timeoutId = setTimeout(() => controller.abort(), timeout)

    try {
      const response = await fetch(request.url, {
        method: request.method,
        headers,
        body: request.body,
        signal: controller.signal,
        redirect: options.followRedirects ? 'follow' : 'manual'
      })

      clearTimeout(timeoutId)

      // Get response body
      const responseBody = await response.text()

      // Convert headers to object
      const responseHeaders: Record<string, string> = {}
      response.headers.forEach((value, key) => {
        responseHeaders[key] = value
      })

      return {
        success: response.ok,
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
        body: responseBody,
        error: response.ok ? undefined : this.getErrorMessage(response.status, responseBody)
      }
    } catch (error) {
      clearTimeout(timeoutId)
      throw error
    }
  }

  private buildHeaders(request: ExecutionRequest, options: ExecutionOptions): Record<string, string> {
    const headers: Record<string, string> = {
      'User-Agent': 'n8n-sidebar-extension/0.1.0',
      'Accept': 'application/json, text/plain, */*'
    }

    // Add server-specific headers
    if (request.server.headers) {
      Object.assign(headers, request.server.headers)
    }

    // Add request-specific headers
    if (request.headers) {
      Object.assign(headers, request.headers)
    }

    // Add Content-Type for POST/PUT/PATCH requests with body
    if (['POST', 'PUT', 'PATCH'].includes(request.method) && request.body) {
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = 'application/json'
      }
    }

    // Add idempotency key if provided
    if (options.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey
    }

    // Add execution metadata
    if (request.workflowId) {
      headers['X-Workflow-Id'] = request.workflowId
    }
    if (request.workflowName) {
      headers['X-Workflow-Name'] = encodeURIComponent(request.workflowName)
    }

    return headers
  }

  private extractExecutionId(headers: Record<string, string>, body: string): string | undefined {
    // Try to get execution ID from response headers
    const executionId = headers['x-execution-id'] || 
                       headers['execution-id'] ||
                       headers['X-Execution-Id'] ||
                       headers['Execution-Id']

    if (executionId) {
      return executionId
    }

    // Try to extract from response body
    try {
      const data = JSON.parse(body)
      return data.executionId || data.execution?.id || data.id
    } catch {
      // Not JSON or doesn't contain execution ID
      return undefined
    }
  }

  private parseExtensionActions(body: string): ExtensionActions | undefined {
    try {
      const data = JSON.parse(body)
      
      // Check for extension actions in the response
      if (data.extensionActions && typeof data.extensionActions === 'object') {
        return this.validateExtensionActions(data.extensionActions)
      }

      // Also check for legacy format or direct action properties
      const actions: ExtensionActions = {}
      
      if (data.notifications && Array.isArray(data.notifications)) {
        actions.notifications = data.notifications.filter(this.isValidNotificationAction)
      }
      
      if (data.browserActions && Array.isArray(data.browserActions)) {
        actions.browserActions = data.browserActions.filter(this.isValidBrowserAction)
      }

      return Object.keys(actions).length > 0 ? actions : undefined
    } catch {
      // Not JSON or malformed
      return undefined
    }
  }

  private validateExtensionActions(actions: any): ExtensionActions {
    const validActions: ExtensionActions = {}

    if (actions.notifications && Array.isArray(actions.notifications)) {
      validActions.notifications = actions.notifications.filter(this.isValidNotificationAction)
    }

    if (actions.browserActions && Array.isArray(actions.browserActions)) {
      validActions.browserActions = actions.browserActions.filter(this.isValidBrowserAction)
    }

    return validActions
  }

  private isValidNotificationAction = (action: any): action is NotificationAction => {
    return (
      action &&
      typeof action === 'object' &&
      ['success', 'error', 'info', 'warning'].includes(action.type) &&
      typeof action.message === 'string' &&
      action.message.length > 0
    )
  }

  private isValidBrowserAction = (action: any): action is BrowserAction => {
    return (
      action &&
      typeof action === 'object' &&
      ['openTab', 'closeTab', 'notification', 'badge', 'bookmark'].includes(action.type) &&
      action.params &&
      typeof action.params === 'object'
    )
  }

  private getErrorMessage(status: number, body: string): string {
    // Try to get error message from response body
    try {
      const data = JSON.parse(body)
      if (data.message) return data.message
      if (data.error) return typeof data.error === 'string' ? data.error : data.error.message
    } catch {
      // Not JSON, fall back to status-based messages
    }

    // Provide meaningful error messages for common HTTP status codes
    switch (status) {
      case 400:
        return 'Bad Request - Invalid webhook payload or parameters'
      case 401:
        return 'Unauthorized - Check API token or authentication'
      case 403:
        return 'Forbidden - Insufficient permissions'
      case 404:
        return 'Not Found - Webhook URL not found'
      case 408:
        return 'Request Timeout - Webhook execution timed out'
      case 429:
        return 'Rate Limited - Too many requests, try again later'
      case 500:
        return 'Internal Server Error - Workflow execution failed'
      case 502:
        return 'Bad Gateway - n8n server is not responding'
      case 503:
        return 'Service Unavailable - n8n server is temporarily down'
      case 504:
        return 'Gateway Timeout - Workflow execution took too long'
      default:
        return `HTTP ${status} - ${body.slice(0, 100)}${body.length > 100 ? '...' : ''}`
    }
  }

  // Retry mechanism with exponential backoff
  async executeWithRetry(
    request: ExecutionRequest,
    options: ExecutionOptions = {}
  ): Promise<ExecutionResult> {
    const maxRetries = options.retryCount || 3
    const baseDelay = options.retryDelay || 1000
    let lastError: ExecutionResult | null = null

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const result = await this.executeWebhook(request, options)
        
        // If successful or client error (4xx), don't retry
        if (result.success || (result.status >= 400 && result.status < 500)) {
          return result
        }

        lastError = result
        
        // Don't delay after the last attempt
        if (attempt < maxRetries) {
          const delay = baseDelay * Math.pow(2, attempt) + Math.random() * 1000
          await new Promise(resolve => setTimeout(resolve, delay))
        }
      } catch (error) {
        // This shouldn't happen as executeWebhook catches all errors
        console.error('Unexpected error in executeWithRetry:', error)
        break
      }
    }

    return lastError || {
      success: false,
      status: 0,
      statusText: 'Failed to execute after retries',
      headers: {},
      body: '',
      duration: 0,
      timestamp: Date.now(),
      error: 'Maximum retry attempts exceeded'
    }
  }

  // Cancel execution
  cancelExecution(executionId: string): boolean {
    const controller = this.activeExecutions.get(executionId)
    if (controller) {
      controller.abort()
      this.activeExecutions.delete(executionId)
      return true
    }
    return false
  }

  // Get active executions count
  getActiveExecutionsCount(): number {
    return this.activeExecutions.size
  }

  // Cancel all executions
  cancelAllExecutions(): number {
    const count = this.activeExecutions.size
    for (const controller of this.activeExecutions.values()) {
      controller.abort()
    }
    this.activeExecutions.clear()
    return count
  }

  // Build webhook URL for n8n workflow
  buildWebhookUrl(workflow: N8nWorkflow, server: Server): string | null {
    if (!workflow.nodes) return null

    const webhookNode = workflow.nodes.find(node => 
      node.type === 'n8n-nodes-base.webhook' || 
      node.type === 'webhook'
    )

    if (!webhookNode?.parameters?.path) return null

    const path = webhookNode.parameters.path
    const baseUrl = server.baseUrl.endsWith('/') ? server.baseUrl.slice(0, -1) : server.baseUrl
    
    return `${baseUrl}/webhook/${path}`
  }

  // Get HTTP method from workflow webhook node
  getWebhookMethod(workflow: N8nWorkflow): string {
    if (!workflow.nodes) return 'POST'

    const webhookNode = workflow.nodes.find(node => 
      node.type === 'n8n-nodes-base.webhook' || 
      node.type === 'webhook'
    )

    return webhookNode?.parameters?.httpMethod || 'POST'
  }

  // Create execution request from workflow
  createExecutionRequest(
    workflow: N8nWorkflow, 
    server: Server, 
    body?: string,
    headers?: Record<string, string>
  ): ExecutionRequest | null {
    const url = this.buildWebhookUrl(workflow, server)
    if (!url) return null

    return {
      url,
      method: this.getWebhookMethod(workflow) as ExecutionRequest['method'],
      headers: headers || {},
      body,
      server,
      workflowId: workflow.id,
      workflowName: workflow.name
    }
  }
}