import { Server, WorkflowArtifact } from '@/types'
import { NetworkSecurityService } from './network-security-service'
import { AuditService } from './audit-service'
import { TelemetryService } from './telemetry-service'
import { WorkflowValidationService } from './workflow-validation-service'

export interface UploadResult {
  success: boolean
  workflowId?: string
  url?: string
  error?: string
  warnings?: string[]
  uploadTime: number
}

export interface UploadConflictResolution {
  action: 'replace' | 'rename' | 'cancel'
  newName?: string
}

export interface UploadProgress {
  stage: 'validating' | 'uploading' | 'completing' | 'error' | 'success'
  progress: number // 0-100
  message: string
  details?: string
}

export class WorkflowUploadService {
  private static instance: WorkflowUploadService
  private networkService: NetworkSecurityService
  private auditService: AuditService
  private telemetryService: TelemetryService
  private validationService: WorkflowValidationService
  
  static getInstance(): WorkflowUploadService {
    if (!WorkflowUploadService.instance) {
      WorkflowUploadService.instance = new WorkflowUploadService()
    }
    return WorkflowUploadService.instance
  }

  constructor() {
    this.networkService = NetworkSecurityService.getInstance()
    this.auditService = AuditService.getInstance()
    this.telemetryService = TelemetryService.getInstance()
    this.validationService = WorkflowValidationService.getInstance()
  }

  async uploadWorkflow(
    workflow: WorkflowArtifact,
    server: Server,
    options: {
      validate?: boolean
      conflictResolution?: UploadConflictResolution
      onProgress?: (progress: UploadProgress) => void
    } = {}
  ): Promise<UploadResult> {
    const startTime = Date.now()
    const { validate = true, conflictResolution, onProgress } = options

    try {
      // Stage 1: Validation
      if (validate) {
        onProgress?.({
          stage: 'validating',
          progress: 10,
          message: 'Validating workflow...'
        })

        const validation = await this.validationService.validateWorkflow(workflow)
        
        if (!validation.valid) {
          const error = `Workflow validation failed: ${validation.errors.map(e => e.message).join(', ')}`
          
          await this.auditService.logSecurityEvent('workflow_upload_validation_failed', {
            workflowId: workflow.id.substring(0, 8) + '...',
            serverId: server.id.substring(0, 8) + '...',
            errorCount: validation.errors.length
          }, 'warning')

          return {
            success: false,
            error,
            warnings: validation.warnings.map(w => w.message),
            uploadTime: Date.now() - startTime
          }
        }

        if (validation.warnings.length > 0) {
          onProgress?.({
            stage: 'validating',
            progress: 20,
            message: `Validation complete with ${validation.warnings.length} warnings`,
            details: validation.warnings.map(w => w.message).join('; ')
          })
        }
      }

      // Stage 2: Check for conflicts
      onProgress?.({
        stage: 'uploading',
        progress: 30,
        message: 'Checking for existing workflows...'
      })

      const existingWorkflow = await this.checkWorkflowExists(workflow.name, server)
      
      if (existingWorkflow && !conflictResolution) {
        return {
          success: false,
          error: 'Workflow with this name already exists. Please provide conflict resolution.',
          uploadTime: Date.now() - startTime
        }
      }

      // Handle conflicts
      let finalWorkflowName = workflow.name
      if (existingWorkflow && conflictResolution) {
        if (conflictResolution.action === 'cancel') {
          return {
            success: false,
            error: 'Upload cancelled by user',
            uploadTime: Date.now() - startTime
          }
        } else if (conflictResolution.action === 'rename') {
          finalWorkflowName = conflictResolution.newName || `${workflow.name}_copy`
        }
        // For 'replace', we keep the original name and will overwrite
      }

      // Stage 3: Upload workflow
      onProgress?.({
        stage: 'uploading',
        progress: 50,
        message: 'Uploading workflow to server...'
      })

      const uploadResult = await this.performUpload(workflow, server, finalWorkflowName, existingWorkflow)

      // Stage 4: Complete
      onProgress?.({
        stage: 'completing',
        progress: 90,
        message: 'Finalizing upload...'
      })

      const totalTime = Date.now() - startTime

      // Log successful upload
      await this.auditService.logDataEvent('workflow_uploaded', {
        workflowId: workflow.id.substring(0, 8) + '...',
        workflowName: finalWorkflowName,
        serverId: server.id.substring(0, 8) + '...',
        serverName: server.name,
        uploadTime: totalTime,
        nodeCount: workflow.nodes.length,
        connectionCount: workflow.connections.length
      })

      // Track telemetry
      await this.telemetryService.trackWorkflowUploaded(
        workflow.id,
        server.id,
        uploadResult.success,
        totalTime
      )

      onProgress?.({
        stage: 'success',
        progress: 100,
        message: 'Workflow uploaded successfully!'
      })

      return {
        ...uploadResult,
        uploadTime: totalTime
      }

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error)
      
      await this.auditService.logSecurityEvent('workflow_upload_error', {
        workflowId: workflow.id.substring(0, 8) + '...',
        serverId: server.id.substring(0, 8) + '...',
        error: errorMessage
      }, 'error')

      await this.telemetryService.trackError('workflow_upload_error', errorMessage, {
        workflowId: workflow.id,
        serverId: server.id
      })

      onProgress?.({
        stage: 'error',
        progress: 0,
        message: 'Upload failed',
        details: errorMessage
      })

      return {
        success: false,
        error: errorMessage,
        uploadTime: Date.now() - startTime
      }
    }
  }

  private async checkWorkflowExists(
    workflowName: string,
    server: Server
  ): Promise<{ id: string; name: string } | null> {
    try {
      const response = await this.networkService.secureRequest({
        url: `${server.baseUrl}/api/v1/workflows`,
        method: 'GET',
        headers: {
          ...(server.apiToken && { 'X-N8N-API-KEY': server.apiToken }),
          'Content-Type': 'application/json',
          ...server.headers
        }
      }, {
        theme: 'system',
        telemetryEnabled: false,
        asyncExecutionMode: 'background',
        stallThresholdMinutes: 5,
        maxConcurrentJobs: 2,
        secretsStorageMode: 'session',
        enforceTlsOnly: true,
        networkTimeoutMs: server.timeout || 30000,
        enableRateLimiting: true,
        maxApiRequestsPerMinute: 60,
        enableDataDeletion: true,
        piiRedactionEnabled: true
      })

      if (!response.ok) {
        throw new Error(`Failed to fetch workflows: ${response.status} ${response.statusText}`)
      }

      const workflows = await response.json()
      
      // n8n API returns workflows in data array
      const existingWorkflow = workflows.data?.find((w: any) => w.name === workflowName)
      
      return existingWorkflow ? { id: existingWorkflow.id, name: existingWorkflow.name } : null

    } catch (error) {
      // If we can't check for existing workflows, continue with upload
      console.warn('Could not check for existing workflows:', error)
      return null
    }
  }

  private async performUpload(
    workflow: WorkflowArtifact,
    server: Server,
    finalName: string,
    existingWorkflow?: { id: string; name: string } | null
  ): Promise<UploadResult> {
    // Convert workflow artifact to n8n format
    const n8nWorkflow = this.convertToN8nFormat(workflow, finalName)
    
    const url = existingWorkflow 
      ? `${server.baseUrl}/api/v1/workflows/${existingWorkflow.id}`
      : `${server.baseUrl}/api/v1/workflows`
    
    const method = existingWorkflow ? 'PUT' : 'POST'

    const response = await this.networkService.secureRequest({
      url,
      method,
      headers: {
        ...(server.apiToken && { 'X-N8N-API-KEY': server.apiToken }),
        'Content-Type': 'application/json',
        ...server.headers
      },
      body: JSON.stringify(n8nWorkflow)
    }, {
      theme: 'system',
      telemetryEnabled: false,
      asyncExecutionMode: 'background',
      stallThresholdMinutes: 5,
      maxConcurrentJobs: 2,
      secretsStorageMode: 'session',
      enforceTlsOnly: true,
      networkTimeoutMs: server.timeout || 30000,
      enableRateLimiting: true,
      maxApiRequestsPerMinute: 60,
      enableDataDeletion: true,
      piiRedactionEnabled: true
    })

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`Upload failed: ${response.status} ${response.statusText}. ${errorText}`)
    }

    const result = await response.json()
    
    return {
      success: true,
      workflowId: result.id || result.data?.id,
      url: `${server.baseUrl}/workflow/${result.id || result.data?.id}`,
      uploadTime: 0 // Will be set by caller
    }
  }

  private convertToN8nFormat(workflow: WorkflowArtifact, name: string): any {
    // Convert our workflow artifact format to n8n's expected format
    const n8nNodes = workflow.nodes.map((node, index) => ({
      id: node.id,
      name: node.name,
      type: node.nodeType || this.inferN8nNodeType(node.type),
      typeVersion: 1,
      position: node.position || [index * 200, index * 100],
      parameters: node.parameters || {}
    }))

    const n8nConnections: any = {}
    
    // Group connections by source node
    workflow.connections.forEach(conn => {
      if (!n8nConnections[conn.source]) {
        n8nConnections[conn.source] = {}
      }
      
      const outputIndex = conn.sourceHandle || 'main'
      if (!n8nConnections[conn.source][outputIndex]) {
        n8nConnections[conn.source][outputIndex] = []
      }
      
      n8nConnections[conn.source][outputIndex].push({
        node: conn.target,
        type: 'main',
        index: 0
      })
    })

    return {
      name,
      nodes: n8nNodes,
      connections: n8nConnections,
      active: false,
      settings: {
        executionOrder: 'v1'
      },
      tags: workflow.tags || [],
      meta: {
        description: workflow.description || `Generated workflow: ${name}`,
        generatedBy: 'n8n-sidebar-extension'
      }
    }
  }

  private inferN8nNodeType(type: 'trigger' | 'action' | 'condition'): string {
    switch (type) {
      case 'trigger':
        return 'n8n-nodes-base.webhook'
      case 'condition':
        return 'n8n-nodes-base.if'
      case 'action':
      default:
        return 'n8n-nodes-base.httpRequest'
    }
  }

  async downloadWorkflowJson(workflow: WorkflowArtifact): Promise<string> {
    const n8nFormat = this.convertToN8nFormat(workflow, workflow.name)
    
    await this.auditService.logDataEvent('workflow_downloaded', {
      workflowId: workflow.id.substring(0, 8) + '...',
      workflowName: workflow.name,
      nodeCount: workflow.nodes.length
    })

    return JSON.stringify(n8nFormat, null, 2)
  }

  async copyWorkflowJson(workflow: WorkflowArtifact): Promise<void> {
    const jsonString = await this.downloadWorkflowJson(workflow)
    
    // Use the Clipboard API if available
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(jsonString)
    } else {
      // Fallback for older browsers
      const textArea = document.createElement('textarea')
      textArea.value = jsonString
      document.body.appendChild(textArea)
      textArea.focus()
      textArea.select()
      document.execCommand('copy')
      document.body.removeChild(textArea)
    }

    await this.auditService.logDataEvent('workflow_copied', {
      workflowId: workflow.id.substring(0, 8) + '...',
      workflowName: workflow.name
    })

    await this.telemetryService.trackFeatureUsage('workflow_builder', 'copy_json', {
      workflowId: workflow.id,
      nodeCount: workflow.nodes.length
    })
  }

  async validateServerConnection(server: Server): Promise<boolean> {
    try {
      const response = await this.networkService.secureRequest({
        url: `${server.baseUrl}/api/v1/workflows`,
        method: 'HEAD', // Just check if endpoint exists
        headers: {
          ...(server.apiToken && { 'X-N8N-API-KEY': server.apiToken }),
          ...server.headers
        }
      }, {
        theme: 'system',
        telemetryEnabled: false,
        asyncExecutionMode: 'background',
        stallThresholdMinutes: 5,
        maxConcurrentJobs: 2,
        secretsStorageMode: 'session',
        enforceTlsOnly: true,
        networkTimeoutMs: server.timeout || 10000,
        enableRateLimiting: false, // Don't rate limit connection tests
        maxApiRequestsPerMinute: 60,
        enableDataDeletion: true,
        piiRedactionEnabled: true
      })

      return response.ok || response.status === 405 // 405 means endpoint exists but HEAD not allowed

    } catch (error) {
      return false
    }
  }

  async getUploadCapabilities(server: Server): Promise<{
    canUpload: boolean
    canUpdate: boolean
    supportedFeatures: string[]
    apiVersion?: string
  }> {
    try {
      // Check server capabilities by examining available endpoints
      const response = await this.networkService.secureRequest({
        url: `${server.baseUrl}/api/v1`,
        method: 'GET',
        headers: {
          ...(server.apiToken && { 'X-N8N-API-KEY': server.apiToken }),
          ...server.headers
        }
      }, {
        theme: 'system',
        telemetryEnabled: false,
        asyncExecutionMode: 'background',
        stallThresholdMinutes: 5,
        maxConcurrentJobs: 2,
        secretsStorageMode: 'session',
        enforceTlsOnly: true,
        networkTimeoutMs: server.timeout || 10000,
        enableRateLimiting: false,
        maxApiRequestsPerMinute: 60,
        enableDataDeletion: true,
        piiRedactionEnabled: true
      })

      if (!response.ok) {
        return {
          canUpload: false,
          canUpdate: false,
          supportedFeatures: []
        }
      }

      const info = await response.json()
      
      return {
        canUpload: true,
        canUpdate: true,
        supportedFeatures: ['workflows', 'credentials', 'executions'],
        apiVersion: info.version || 'unknown'
      }

    } catch (error) {
      return {
        canUpload: false,
        canUpdate: false,
        supportedFeatures: []
      }
    }
  }

  async rollbackWorkflow(
    workflowId: string,
    server: Server,
    previousVersion?: any
  ): Promise<UploadResult> {
    if (!previousVersion) {
      return {
        success: false,
        error: 'No previous version available for rollback',
        uploadTime: 0
      }
    }

    const startTime = Date.now()

    try {
      const response = await this.networkService.secureRequest({
        url: `${server.baseUrl}/api/v1/workflows/${workflowId}`,
        method: 'PUT',
        headers: {
          ...(server.apiToken && { 'X-N8N-API-KEY': server.apiToken }),
          'Content-Type': 'application/json',
          ...server.headers
        },
        body: JSON.stringify(previousVersion)
      }, {
        theme: 'system',
        telemetryEnabled: false,
        asyncExecutionMode: 'background',
        stallThresholdMinutes: 5,
        maxConcurrentJobs: 2,
        secretsStorageMode: 'session',
        enforceTlsOnly: true,
        networkTimeoutMs: server.timeout || 30000,
        enableRateLimiting: true,
        maxApiRequestsPerMinute: 60,
        enableDataDeletion: true,
        piiRedactionEnabled: true
      })

      if (!response.ok) {
        throw new Error(`Rollback failed: ${response.status} ${response.statusText}`)
      }

      const uploadTime = Date.now() - startTime

      await this.auditService.logDataEvent('workflow_rollback', {
        workflowId: workflowId.substring(0, 8) + '...',
        serverId: server.id.substring(0, 8) + '...',
        rollbackTime: uploadTime
      })

      return {
        success: true,
        workflowId,
        uploadTime
      }

    } catch (error) {
      await this.auditService.logSecurityEvent('workflow_rollback_failed', {
        workflowId: workflowId.substring(0, 8) + '...',
        serverId: server.id.substring(0, 8) + '...',
        error: error instanceof Error ? error.message : String(error)
      }, 'error')

      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        uploadTime: Date.now() - startTime
      }
    }
  }
}