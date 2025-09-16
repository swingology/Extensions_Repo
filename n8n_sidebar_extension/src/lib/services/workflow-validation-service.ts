import { WorkflowArtifact } from './llm-service'
import { AuditService } from './audit-service'

export interface ValidationResult {
  valid: boolean
  errors: ValidationError[]
  warnings: ValidationWarning[]
  complexity: 'low' | 'medium' | 'high'
  estimatedExecutionTime?: number
}

export interface ValidationError {
  nodeId?: string
  field?: string
  message: string
  severity: 'error' | 'critical'
  code: string
}

export interface ValidationWarning {
  nodeId?: string
  field?: string
  message: string
  code: string
  suggestion?: string
}

export interface N8nWorkflowSchema {
  name: string
  nodes: N8nNode[]
  connections: Record<string, N8nConnection>
  settings?: {
    executionOrder?: 'v1' | 'v0'
    saveManualExecutions?: boolean
    saveExecutionProgress?: boolean
    saveDataErrorExecution?: 'all' | 'none'
    saveDataSuccessExecution?: 'all' | 'none'
    executionTimeout?: number
  }
  staticData?: Record<string, any>
  tags?: string[]
  triggerCount?: number
  active?: boolean
}

export interface N8nNode {
  id: string
  name: string
  type: string
  typeVersion: number
  position: [number, number]
  parameters: Record<string, any>
  credentials?: Record<string, string>
  webhookId?: string
  continueOnFail?: boolean
  alwaysOutputData?: boolean
  executeOnce?: boolean
  retryOnFail?: boolean
  maxTries?: number
  waitBetweenTries?: number
  notes?: string
  notesInFlow?: boolean
}

export interface N8nConnection {
  [outputIndex: string]: Array<{
    node: string
    type: string
    index: number
  }>
}

export class WorkflowValidationService {
  private static instance: WorkflowValidationService
  private auditService: AuditService
  
  // n8n node types and their requirements
  private nodeTypes = new Map<string, {
    requiredParams: string[]
    optionalParams: string[]
    maxConnections?: number
    requiresCredentials?: boolean
    category: 'trigger' | 'regular' | 'webhook'
  }>([
    ['n8n-nodes-base.webhook', {
      requiredParams: ['path'],
      optionalParams: ['httpMethod', 'responseMode', 'responseData'],
      category: 'webhook'
    }],
    ['n8n-nodes-base.httpRequest', {
      requiredParams: ['url', 'requestMethod'],
      optionalParams: ['headers', 'body', 'authentication'],
      category: 'regular'
    }],
    ['n8n-nodes-base.slack', {
      requiredParams: ['resource', 'operation'],
      optionalParams: ['channel', 'text', 'attachments'],
      requiresCredentials: true,
      category: 'regular'
    }],
    ['n8n-nodes-base.gmail', {
      requiredParams: ['resource', 'operation'],
      optionalParams: ['to', 'subject', 'body'],
      requiresCredentials: true,
      category: 'regular'
    }],
    ['n8n-nodes-base.emailSend', {
      requiredParams: ['fromEmail', 'toEmail', 'subject'],
      optionalParams: ['text', 'html', 'attachments'],
      category: 'regular'
    }],
    ['n8n-nodes-base.if', {
      requiredParams: ['conditions'],
      optionalParams: [],
      maxConnections: 2,
      category: 'regular'
    }],
    ['n8n-nodes-base.switch', {
      requiredParams: ['mode', 'rules'],
      optionalParams: [],
      category: 'regular'
    }],
    ['n8n-nodes-base.set', {
      requiredParams: ['values'],
      optionalParams: ['keepOnlySet'],
      category: 'regular'
    }],
    ['n8n-nodes-base.function', {
      requiredParams: ['functionCode'],
      optionalParams: [],
      category: 'regular'
    }],
    ['n8n-nodes-base.cron', {
      requiredParams: ['triggerTimes'],
      optionalParams: [],
      category: 'trigger'
    }],
    ['n8n-nodes-base.interval', {
      requiredParams: ['interval'],
      optionalParams: ['unit'],
      category: 'trigger'
    }]
  ])

  static getInstance(): WorkflowValidationService {
    if (!WorkflowValidationService.instance) {
      WorkflowValidationService.instance = new WorkflowValidationService()
    }
    return WorkflowValidationService.instance
  }

  constructor() {
    this.auditService = AuditService.getInstance()
  }

  async validateWorkflow(workflow: WorkflowArtifact): Promise<ValidationResult> {
    const errors: ValidationError[] = []
    const warnings: ValidationWarning[] = []

    try {
      // Convert to n8n schema format
      const n8nWorkflow = this.convertToN8nSchema(workflow)
      
      // Basic structure validation
      this.validateBasicStructure(n8nWorkflow, errors)
      
      // Node validation
      await this.validateNodes(n8nWorkflow, errors, warnings)
      
      // Connection validation  
      this.validateConnections(n8nWorkflow, errors, warnings)
      
      // Complexity analysis
      const complexity = this.analyzeComplexity(n8nWorkflow)
      
      // Performance warnings
      this.checkPerformanceIssues(n8nWorkflow, warnings)
      
      // Security validation
      this.validateSecurity(n8nWorkflow, warnings)

      const result: ValidationResult = {
        valid: errors.length === 0,
        errors,
        warnings,
        complexity,
        estimatedExecutionTime: this.estimateExecutionTime(n8nWorkflow)
      }

      // Audit log validation result
      await this.auditService.logDataEvent('workflow_validation', {
        workflowName: workflow.name,
        valid: result.valid,
        errorCount: errors.length,
        warningCount: warnings.length,
        complexity: complexity
      })

      return result

    } catch (error) {
      await this.auditService.logSecurityEvent('workflow_validation_error', {
        workflowName: workflow.name,
        error: error instanceof Error ? error.message : String(error)
      }, 'error')

      return {
        valid: false,
        errors: [{
          message: `Validation failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
          severity: 'critical',
          code: 'VALIDATION_FAILED'
        }],
        warnings: [],
        complexity: 'high'
      }
    }
  }

  private convertToN8nSchema(workflow: WorkflowArtifact): N8nWorkflowSchema {
    const n8nNodes: N8nNode[] = workflow.nodes.map((node, index) => ({
      id: node.id,
      name: node.name,
      type: node.nodeType || this.inferN8nNodeType(node.type),
      typeVersion: 1,
      position: node.position || [index * 200, index * 100],
      parameters: node.parameters || {}
    }))

    const n8nConnections: Record<string, N8nConnection> = {}
    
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
      name: workflow.name,
      nodes: n8nNodes,
      connections: n8nConnections,
      tags: workflow.tags || [],
      active: false
    }
  }

  private validateBasicStructure(workflow: N8nWorkflowSchema, errors: ValidationError[]): void {
    // Check required fields
    if (!workflow.name || workflow.name.trim().length === 0) {
      errors.push({
        message: 'Workflow name is required',
        severity: 'error',
        code: 'MISSING_NAME'
      })
    }

    if (!workflow.nodes || workflow.nodes.length === 0) {
      errors.push({
        message: 'Workflow must have at least one node',
        severity: 'error',
        code: 'NO_NODES'
      })
      return
    }

    // Check for trigger nodes
    const triggerNodes = workflow.nodes.filter(node => 
      this.nodeTypes.get(node.type)?.category === 'trigger' ||
      this.nodeTypes.get(node.type)?.category === 'webhook' ||
      node.type.includes('trigger')
    )

    if (triggerNodes.length === 0) {
      errors.push({
        message: 'Workflow must have at least one trigger node',
        severity: 'error',
        code: 'NO_TRIGGER'
      })
    }

    // Check node name uniqueness
    const nodeNames = new Set<string>()
    const nodeIds = new Set<string>()

    workflow.nodes.forEach(node => {
      if (nodeNames.has(node.name)) {
        errors.push({
          nodeId: node.id,
          message: `Duplicate node name: ${node.name}`,
          severity: 'error',
          code: 'DUPLICATE_NODE_NAME'
        })
      }
      nodeNames.add(node.name)

      if (nodeIds.has(node.id)) {
        errors.push({
          nodeId: node.id,
          message: `Duplicate node ID: ${node.id}`,
          severity: 'error',
          code: 'DUPLICATE_NODE_ID'
        })
      }
      nodeIds.add(node.id)
    })
  }

  private async validateNodes(
    workflow: N8nWorkflowSchema, 
    errors: ValidationError[], 
    warnings: ValidationWarning[]
  ): Promise<void> {
    for (const node of workflow.nodes) {
      const nodeSpec = this.nodeTypes.get(node.type)
      
      // Check if node type is known
      if (!nodeSpec) {
        warnings.push({
          nodeId: node.id,
          message: `Unknown node type: ${node.type}`,
          code: 'UNKNOWN_NODE_TYPE',
          suggestion: 'Verify this is a valid n8n node type'
        })
        continue
      }

      // Check required parameters
      for (const requiredParam of nodeSpec.requiredParams) {
        if (!node.parameters[requiredParam] || 
            (typeof node.parameters[requiredParam] === 'string' && 
             node.parameters[requiredParam].trim() === '')) {
          errors.push({
            nodeId: node.id,
            field: requiredParam,
            message: `Missing required parameter: ${requiredParam}`,
            severity: 'error',
            code: 'MISSING_REQUIRED_PARAM'
          })
        }
      }

      // Check credentials requirement
      if (nodeSpec.requiresCredentials && !node.credentials) {
        warnings.push({
          nodeId: node.id,
          message: 'Node may require credentials to function properly',
          code: 'CREDENTIALS_REQUIRED',
          suggestion: 'Configure credentials for this node type'
        })
      }

      // Validate HTTP Request URLs
      if (node.type === 'n8n-nodes-base.httpRequest' && node.parameters.url) {
        const url = node.parameters.url as string
        try {
          new URL(url)
          if (!url.startsWith('https://') && !url.startsWith('http://')) {
            warnings.push({
              nodeId: node.id,
              field: 'url',
              message: 'URL should use HTTP or HTTPS protocol',
              code: 'INVALID_PROTOCOL'
            })
          }
        } catch {
          errors.push({
            nodeId: node.id,
            field: 'url',
            message: 'Invalid URL format',
            severity: 'error',
            code: 'INVALID_URL'
          })
        }
      }

      // Check function node code
      if (node.type === 'n8n-nodes-base.function' && node.parameters.functionCode) {
        const code = node.parameters.functionCode as string
        this.validateFunctionCode(node.id, code, errors, warnings)
      }
    }
  }

  private validateConnections(
    workflow: N8nWorkflowSchema,
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    const nodeIds = new Set(workflow.nodes.map(n => n.id))
    
    // Check connection validity
    Object.entries(workflow.connections).forEach(([sourceId, outputs]) => {
      if (!nodeIds.has(sourceId)) {
        errors.push({
          message: `Connection source node not found: ${sourceId}`,
          severity: 'error',
          code: 'INVALID_CONNECTION_SOURCE'
        })
        return
      }

      Object.entries(outputs).forEach(([_outputIndex, connections]) => {
        connections.forEach((conn, _index) => {
          if (!nodeIds.has(conn.node)) {
            errors.push({
              message: `Connection target node not found: ${conn.node}`,
              severity: 'error',
              code: 'INVALID_CONNECTION_TARGET'
            })
          }
        })
      })
    })

    // Check for orphaned nodes (no incoming connections except triggers)
    const connectedNodes = new Set<string>()
    Object.values(workflow.connections).forEach(outputs => {
      Object.values(outputs).forEach(connections => {
        connections.forEach(conn => {
          connectedNodes.add(conn.node)
        })
      })
    })

    workflow.nodes.forEach(node => {
      const nodeSpec = this.nodeTypes.get(node.type)
      const isTrigger = nodeSpec?.category === 'trigger' || nodeSpec?.category === 'webhook'
      
      if (!isTrigger && !connectedNodes.has(node.id)) {
        warnings.push({
          nodeId: node.id,
          message: 'Node is not connected to the workflow',
          code: 'ORPHANED_NODE',
          suggestion: 'Connect this node to the workflow or remove it'
        })
      }
    })
  }

  private validateFunctionCode(
    nodeId: string,
    code: string,
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    // Check for dangerous patterns
    const dangerousPatterns = [
      { pattern: /eval\s*\(/, message: 'eval() function can be dangerous' },
      { pattern: /new\s+Function\s*\(/, message: 'Function constructor can be dangerous' },
      { pattern: /process\.env/, message: 'Direct access to process.env detected' },
      { pattern: /require\s*\(/, message: 'require() calls should be carefully reviewed' },
      { pattern: /import\s+.*\s+from/, message: 'Dynamic imports should be carefully reviewed' }
    ]

    dangerousPatterns.forEach(({ pattern, message }) => {
      if (pattern.test(code)) {
        warnings.push({
          nodeId,
          field: 'functionCode',
          message,
          code: 'SECURITY_WARNING',
          suggestion: 'Review code for security implications'
        })
      }
    })

    // Check for syntax errors (basic check)
    try {
      new Function(code)
    } catch (error) {
      errors.push({
        nodeId,
        field: 'functionCode',
        message: `Syntax error in function code: ${error instanceof Error ? error.message : 'Unknown error'}`,
        severity: 'error',
        code: 'SYNTAX_ERROR'
      })
    }
  }

  private analyzeComplexity(workflow: N8nWorkflowSchema): 'low' | 'medium' | 'high' {
    const nodeCount = workflow.nodes.length
    const connectionCount = Object.values(workflow.connections).reduce(
      (total, outputs) => total + Object.values(outputs).reduce(
        (outputTotal, conns) => outputTotal + conns.length, 0
      ), 0
    )
    
    const functionNodes = workflow.nodes.filter(n => n.type === 'n8n-nodes-base.function').length
    const conditionalNodes = workflow.nodes.filter(n => 
      n.type === 'n8n-nodes-base.if' || n.type === 'n8n-nodes-base.switch'
    ).length

    let complexityScore = 0
    complexityScore += nodeCount * 2
    complexityScore += connectionCount
    complexityScore += functionNodes * 5
    complexityScore += conditionalNodes * 3

    if (complexityScore < 10) return 'low'
    if (complexityScore < 30) return 'medium'
    return 'high'
  }

  private checkPerformanceIssues(workflow: N8nWorkflowSchema, warnings: ValidationWarning[]): void {
    // Check for potential performance issues
    const httpNodes = workflow.nodes.filter(n => n.type === 'n8n-nodes-base.httpRequest')
    
    if (httpNodes.length > 5) {
      warnings.push({
        message: 'Workflow has many HTTP request nodes, consider batching or rate limiting',
        code: 'PERFORMANCE_WARNING',
        suggestion: 'Consider using pagination or implementing delays between requests'
      })
    }

    // Check for loops without delay
    const hasLoops = this.detectPotentialLoops(workflow)
    if (hasLoops) {
      warnings.push({
        message: 'Potential infinite loop detected',
        code: 'LOOP_WARNING',
        suggestion: 'Ensure loops have exit conditions or add delays'
      })
    }
  }

  private validateSecurity(workflow: N8nWorkflowSchema, warnings: ValidationWarning[]): void {
    workflow.nodes.forEach(node => {
      // Check for hardcoded credentials or secrets
      const paramString = JSON.stringify(node.parameters).toLowerCase()
      const suspiciousPatterns = ['password', 'secret', 'key', 'token', 'credential']
      
      suspiciousPatterns.forEach(pattern => {
        if (paramString.includes(pattern)) {
          warnings.push({
            nodeId: node.id,
            message: `Potential hardcoded ${pattern} detected`,
            code: 'SECURITY_WARNING',
            suggestion: 'Use environment variables or credential store instead'
          })
        }
      })

      // Check HTTP nodes for HTTPS
      if (node.type === 'n8n-nodes-base.httpRequest' && node.parameters.url) {
        const url = node.parameters.url as string
        if (url.startsWith('http://')) {
          warnings.push({
            nodeId: node.id,
            field: 'url',
            message: 'HTTP URL detected, consider using HTTPS for security',
            code: 'INSECURE_CONNECTION',
            suggestion: 'Use HTTPS URLs when possible'
          })
        }
      }
    })
  }

  private detectPotentialLoops(workflow: N8nWorkflowSchema): boolean {
    // Simple cycle detection using DFS
    const visited = new Set<string>()
    const recursionStack = new Set<string>()

    const dfs = (nodeId: string): boolean => {
      if (recursionStack.has(nodeId)) return true // Cycle found
      if (visited.has(nodeId)) return false

      visited.add(nodeId)
      recursionStack.add(nodeId)

      const outputs = workflow.connections[nodeId] || {}
      for (const connections of Object.values(outputs) as Array<{node: string, type: string, index: number}[]>) {
        for (const conn of connections) {
          if (dfs(conn.node)) return true
        }
      }

      recursionStack.delete(nodeId)
      return false
    }

    return workflow.nodes.some(node => dfs(node.id))
  }

  private estimateExecutionTime(workflow: N8nWorkflowSchema): number {
    // Rough estimation in milliseconds
    let totalTime = 0

    workflow.nodes.forEach(node => {
      switch (node.type) {
        case 'n8n-nodes-base.httpRequest':
          totalTime += 2000 // Average HTTP request time
          break
        case 'n8n-nodes-base.function':
          totalTime += 100 // Function execution time
          break
        case 'n8n-nodes-base.if':
        case 'n8n-nodes-base.switch':
          totalTime += 50 // Conditional logic time
          break
        default:
          totalTime += 200 // Default node execution time
      }
    })

    return totalTime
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

  async validateN8nJson(json: string): Promise<ValidationResult> {
    try {
      const parsed = JSON.parse(json)
      
      // Convert parsed JSON to WorkflowArtifact format
      const artifact: WorkflowArtifact = {
        id: crypto.randomUUID(),
        name: parsed.name || 'Imported Workflow',
        description: parsed.meta?.description,
        nodes: parsed.nodes?.map((node: any) => ({
          id: node.id,
          name: node.name,
          type: this.inferNodeType(node.type),
          nodeType: node.type,
          position: node.position || [0, 0],
          parameters: node.parameters || {}
        })) || [],
        connections: this.convertN8nConnections(parsed.connections || {}),
        json: parsed,
        tags: parsed.tags || []
      }

      return await this.validateWorkflow(artifact)

    } catch (error) {
      return {
        valid: false,
        errors: [{
          message: `Invalid JSON: ${error instanceof Error ? error.message : 'Parse error'}`,
          severity: 'error',
          code: 'INVALID_JSON'
        }],
        warnings: [],
        complexity: 'low'
      }
    }
  }

  private convertN8nConnections(connections: Record<string, N8nConnection>): Array<{
    source: string
    sourceHandle: string
    target: string
    targetHandle: string
  }> {
    const result: Array<{
      source: string
      sourceHandle: string
      target: string
      targetHandle: string
    }> = []

    Object.entries(connections).forEach(([sourceId, outputs]) => {
      Object.entries(outputs).forEach(([outputIndex, conns]) => {
        conns.forEach(conn => {
          result.push({
            source: sourceId,
            sourceHandle: outputIndex,
            target: conn.node,
            targetHandle: 'main'
          })
        })
      })
    })

    return result
  }

  private inferNodeType(nodeType: string): 'trigger' | 'action' | 'condition' {
    if (nodeType.includes('trigger') || nodeType.includes('webhook') || nodeType.includes('cron')) {
      return 'trigger'
    }
    if (nodeType.includes('if') || nodeType.includes('switch')) {
      return 'condition'
    }
    return 'action'
  }
}