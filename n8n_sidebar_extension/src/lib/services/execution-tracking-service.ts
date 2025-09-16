import { Server } from '@/types'
import { StorageManager } from '@/lib/storage'
import { EnhancedAsyncJob } from './async-job-queue-service'

export interface N8nExecution {
  id: string
  workflowId: string
  status: 'new' | 'running' | 'success' | 'error' | 'crashed' | 'canceled' | 'waiting'
  mode: 'manual' | 'trigger' | 'webhook' | 'cli'
  createdAt: string
  startedAt?: string
  finishedAt?: string
  data?: any
  error?: {
    message: string
    stack?: string
  }
  waitTill?: string
  retryOf?: string
  retrySuccessId?: string
}

export interface ExecutionMatchResult {
  execution: N8nExecution
  confidence: number
  matchType: 'id' | 'time_workflow' | 'time_only'
  timeWindow: number
}

export interface ExecutionTrackingOptions {
  pollInterval?: number
  timeoutMs?: number
  maxRetries?: number
  matchTimeWindow?: number
}

export interface ExecutionSummary {
  totalExecutions: number
  successfulExecutions: number
  failedExecutions: number
  averageDuration: number
  successRate: number
  mostActiveWorkflow: string
  recentErrors: Array<{
    workflowId: string
    error: string
    timestamp: number
  }>
}

export class ExecutionTrackingService {
  private storage: StorageManager
  private activePolls = new Map<string, number>() // jobId -> intervalId
  private executionCache = new Map<string, { execution: N8nExecution, timestamp: number }>()
  
  // Default options
  private defaultOptions: Required<ExecutionTrackingOptions> = {
    pollInterval: 2000, // 2 seconds
    timeoutMs: 300000, // 5 minutes
    maxRetries: 3,
    matchTimeWindow: 30000 // 30 seconds
  }

  constructor() {
    this.storage = StorageManager.getInstance()
  }

  /**
   * Start tracking execution for a job
   */
  async startTracking(
    jobId: string, 
    serverId: string, 
    executionId?: string,
    options: ExecutionTrackingOptions = {}
  ): Promise<void> {
    const opts = { ...this.defaultOptions, ...options }
    const server = await this.getServer(serverId)
    
    if (!server || !server.apiToken) {
      console.warn('Cannot track execution: server not found or no API token')
      return
    }

    if (executionId) {
      // Direct tracking with known execution ID
      await this.trackByExecutionId(jobId, server, executionId, opts)
    } else {
      // Best-effort matching based on timing
      await this.trackByTimeMatch(jobId, server, opts)
    }
  }

  /**
   * Track execution by known execution ID
   */
  private async trackByExecutionId(
    jobId: string,
    server: Server,
    executionId: string,
    options: Required<ExecutionTrackingOptions>
  ): Promise<void> {
    let attempts = 0
    const startTime = Date.now()

    const poll = async (): Promise<void> => {
      try {
        attempts++
        const execution = await this.fetchExecution(server, executionId)
        
        if (execution) {
          // Update job with execution details
          await this.updateJobWithExecution(jobId, execution)
          
          // Check if execution is terminal
          if (this.isTerminalState(execution.status)) {
            this.stopPolling(jobId)
            return
          }
        }

        // Check timeout
        if (Date.now() - startTime > options.timeoutMs) {
          console.warn(`Execution tracking timeout for job ${jobId}`)
          this.stopPolling(jobId)
          return
        }

        // Check max retries for failed requests
        if (attempts > options.maxRetries && !execution) {
          console.warn(`Max retries reached for job ${jobId}`)
          this.stopPolling(jobId)
          return
        }

        // Schedule next poll
        const timeoutId = window.setTimeout(poll, options.pollInterval)
        this.activePolls.set(jobId, timeoutId)

      } catch (error) {
        console.error(`Execution polling error for job ${jobId}:`, error)
        
        if (attempts >= options.maxRetries) {
          this.stopPolling(jobId)
        } else {
          const timeoutId = window.setTimeout(poll, options.pollInterval * attempts)
          this.activePolls.set(jobId, timeoutId)
        }
      }
    }

    // Start polling
    await poll()
  }

  /**
   * Track execution by time-based matching
   */
  private async trackByTimeMatch(
    jobId: string,
    server: Server,
    options: Required<ExecutionTrackingOptions>
  ): Promise<void> {
    const job = await this.getJob(jobId)
    if (!job) return

    let attempts = 0
    const startTime = Date.now()
    const jobCreatedAt = job.createdAt

    const poll = async (): Promise<void> => {
      try {
        attempts++
        
        // Get recent executions from server
        const executions = await this.fetchRecentExecutions(server, {
          since: jobCreatedAt - options.matchTimeWindow,
          workflowId: job.workflowRef?.id
        })

        // Try to match execution to job
        const match = await this.findBestMatch(job, executions, options.matchTimeWindow)
        
        if (match) {
          console.log(`Found execution match for job ${jobId}:`, match)
          
          // Update job with matched execution
          await this.updateJobWithExecution(jobId, match.execution)
          await this.storage.updateAsyncJob(jobId, {
            executionId: match.execution.id
          })

          // Continue tracking with known execution ID
          await this.trackByExecutionId(jobId, server, match.execution.id, options)
          return
        }

        // Check timeout
        if (Date.now() - startTime > options.timeoutMs) {
          console.warn(`Time-based execution matching timeout for job ${jobId}`)
          this.stopPolling(jobId)
          return
        }

        // Schedule next poll
        const timeoutId = window.setTimeout(poll, options.pollInterval)
        this.activePolls.set(jobId, timeoutId)

      } catch (error) {
        console.error(`Time-based tracking error for job ${jobId}:`, error)
        
        if (attempts >= options.maxRetries) {
          this.stopPolling(jobId)
        } else {
          const timeoutId = window.setTimeout(poll, options.pollInterval * attempts)
          this.activePolls.set(jobId, timeoutId)
        }
      }
    }

    // Start polling after a short delay to allow n8n to create the execution
    const timeoutId = window.setTimeout(poll, 1000)
    this.activePolls.set(jobId, timeoutId)
  }

  /**
   * Find the best matching execution for a job
   */
  private async findBestMatch(
    job: EnhancedAsyncJob,
    executions: N8nExecution[],
    timeWindow: number
  ): Promise<ExecutionMatchResult | null> {
    const jobTime = job.createdAt
    let bestMatch: ExecutionMatchResult | null = null

    for (const execution of executions) {
      const executionTime = new Date(execution.createdAt).getTime()
      const timeDiff = Math.abs(executionTime - jobTime)

      // Skip if outside time window
      if (timeDiff > timeWindow) {
        continue
      }

      let confidence = 0
      let matchType: ExecutionMatchResult['matchType'] = 'time_only'

      // Perfect match: webhook mode and close time
      if (execution.mode === 'webhook' && timeDiff < 5000) {
        confidence = 0.95
        matchType = 'time_workflow'
      }
      // Good match: same workflow and close time
      else if (job.workflowRef?.id === execution.workflowId && timeDiff < 15000) {
        confidence = 0.85
        matchType = 'time_workflow'
      }
      // Decent match: webhook mode within time window
      else if (execution.mode === 'webhook' && timeDiff < timeWindow) {
        confidence = Math.max(0.6, 1 - (timeDiff / timeWindow))
        matchType = 'time_only'
      }
      // Weak match: just time-based
      else if (timeDiff < timeWindow / 2) {
        confidence = Math.max(0.3, 0.7 - (timeDiff / timeWindow))
        matchType = 'time_only'
      }

      // Update best match if this is better
      if (confidence > (bestMatch?.confidence || 0)) {
        bestMatch = {
          execution,
          confidence,
          matchType,
          timeWindow: timeDiff
        }
      }
    }

    // Only return matches with reasonable confidence
    return bestMatch && bestMatch.confidence > 0.5 ? bestMatch : null
  }

  /**
   * Update job with execution information
   */
  private async updateJobWithExecution(
    jobId: string,
    execution: N8nExecution
  ): Promise<void> {
    const job = await this.getJob(jobId)
    if (!job) return

    let jobState = job.state
    let progress = job.progress

    // Map n8n execution status to job state
    switch (execution.status) {
      case 'running':
        progress = {
          ...progress,
          stage: 'executing',
          message: 'Execution running in n8n'
        }
        break
      
      case 'success':
        if (job.state === 'running') {
          jobState = 'completed'
        }
        progress = {
          ...progress,
          stage: 'completed',
          percentage: 100,
          message: 'Execution completed successfully'
        }
        break
      
      case 'error':
      case 'crashed':
        if (job.state === 'running') {
          jobState = 'failed'
        }
        progress = {
          ...progress,
          stage: 'failed',
          percentage: 100,
          message: `n8n execution failed: ${execution.error?.message || execution.status}`
        }
        break
      
      case 'canceled':
        if (job.state === 'running') {
          jobState = 'cancelled'
        }
        progress = {
          ...progress,
          stage: 'cancelled',
          message: 'n8n execution was cancelled'
        }
        break
    }

    // Calculate execution duration if available
    let executionDuration: number | undefined
    if (execution.startedAt && execution.finishedAt) {
      executionDuration = new Date(execution.finishedAt).getTime() - 
                         new Date(execution.startedAt).getTime()
    }

    // Update job
    await this.storage.updateAsyncJob(jobId, {
      state: jobState,
      progress,
      lastUpdateAt: Date.now(),
      executionId: execution.id,
      outcome: {
        ...job.outcome,
        status: job.outcome?.status || 200,
        duration: executionDuration || job.outcome?.duration || 0,
        statusText: execution.status,
        // Store execution details in body
        body: JSON.stringify({
          n8nExecution: {
            id: execution.id,
            status: execution.status,
            mode: execution.mode,
            error: execution.error
          }
        })
      }
    })
  }

  /**
   * Fetch execution from n8n API
   */
  private async fetchExecution(
    server: Server,
    executionId: string
  ): Promise<N8nExecution | null> {
    try {
      const cacheKey = `${server.id}:${executionId}`
      const cached = this.executionCache.get(cacheKey)
      
      // Use cache for recently fetched executions
      if (cached && Date.now() - cached.timestamp < 10000) {
        return cached.execution
      }

      const response = await fetch(`${server.baseUrl}/api/v1/executions/${executionId}`, {
        headers: {
          ...(server.apiToken && { 'X-N8N-API-KEY': server.apiToken }),
          'Content-Type': 'application/json'
        }
      })

      if (response.ok) {
        const execution = await response.json()
        
        // Cache the result
        this.executionCache.set(cacheKey, {
          execution,
          timestamp: Date.now()
        })

        return execution
      } else if (response.status === 404) {
        // Execution not found (yet)
        return null
      } else {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }
    } catch (error) {
      console.error('Failed to fetch execution:', error)
      return null
    }
  }

  /**
   * Fetch recent executions from n8n API
   */
  private async fetchRecentExecutions(
    server: Server,
    options: {
      since: number
      workflowId?: string
      limit?: number
    }
  ): Promise<N8nExecution[]> {
    try {
      const params = new URLSearchParams()
      params.set('limit', (options.limit || 20).toString())
      
      // Convert timestamp to ISO string
      const sinceDate = new Date(options.since).toISOString()
      params.set('startedAfter', sinceDate)
      
      if (options.workflowId) {
        params.set('workflowId', options.workflowId)
      }

      const response = await fetch(`${server.baseUrl}/api/v1/executions?${params}`, {
        headers: {
          ...(server.apiToken && { 'X-N8N-API-KEY': server.apiToken }),
          'Content-Type': 'application/json'
        }
      })

      if (response.ok) {
        const data = await response.json()
        return data.data || []
      } else {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }
    } catch (error) {
      console.error('Failed to fetch recent executions:', error)
      return []
    }
  }

  /**
   * Stop polling for a job
   */
  stopPolling(jobId: string): void {
    const timeoutId = this.activePolls.get(jobId)
    if (timeoutId) {
      clearTimeout(timeoutId)
      this.activePolls.delete(jobId)
    }
  }

  /**
   * Stop all active polling
   */
  stopAllPolling(): void {
    this.activePolls.forEach(timeoutId => clearTimeout(timeoutId))
    this.activePolls.clear()
  }

  /**
   * Check if execution status is terminal
   */
  private isTerminalState(status: N8nExecution['status']): boolean {
    return ['success', 'error', 'crashed', 'canceled'].includes(status)
  }

  /**
   * Get execution summary for analytics
   */
  async getExecutionSummary(serverId: string, days = 7): Promise<ExecutionSummary> {
    const server = await this.getServer(serverId)
    if (!server || !server.apiToken) {
      return this.getEmptyExecutionSummary()
    }

    try {
      const since = Date.now() - (days * 24 * 60 * 60 * 1000)
      const executions = await this.fetchRecentExecutions(server, {
        since,
        limit: 100
      })

      const totalExecutions = executions.length
      const successfulExecutions = executions.filter(e => e.status === 'success').length
      const failedExecutions = executions.filter(e => 
        ['error', 'crashed'].includes(e.status)
      ).length

      // Calculate average duration
      const durationsMs = executions
        .filter(e => e.startedAt && e.finishedAt)
        .map(e => new Date(e.finishedAt!).getTime() - new Date(e.startedAt!).getTime())
      
      const averageDuration = durationsMs.length > 0
        ? durationsMs.reduce((sum, d) => sum + d, 0) / durationsMs.length
        : 0

      const successRate = totalExecutions > 0 ? successfulExecutions / totalExecutions : 0

      // Find most active workflow
      const workflowCounts: Record<string, number> = {}
      executions.forEach(e => {
        workflowCounts[e.workflowId] = (workflowCounts[e.workflowId] || 0) + 1
      })
      
      const mostActiveWorkflow = Object.entries(workflowCounts)
        .sort(([,a], [,b]) => b - a)[0]?.[0] || 'None'

      // Recent errors
      const recentErrors = executions
        .filter(e => e.error && ['error', 'crashed'].includes(e.status))
        .slice(0, 5)
        .map(e => ({
          workflowId: e.workflowId,
          error: e.error!.message,
          timestamp: new Date(e.createdAt).getTime()
        }))

      return {
        totalExecutions,
        successfulExecutions,
        failedExecutions,
        averageDuration,
        successRate,
        mostActiveWorkflow,
        recentErrors
      }
    } catch (error) {
      console.error('Failed to generate execution summary:', error)
      return this.getEmptyExecutionSummary()
    }
  }

  private getEmptyExecutionSummary(): ExecutionSummary {
    return {
      totalExecutions: 0,
      successfulExecutions: 0,
      failedExecutions: 0,
      averageDuration: 0,
      successRate: 0,
      mostActiveWorkflow: 'None',
      recentErrors: []
    }
  }

  /**
   * Get n8n execution URL
   */
  getExecutionUrl(serverId: string, executionId: string): string | null {
    const server = this.getServerSync(serverId)
    if (!server) return null
    
    return `${server.baseUrl}/executions/${executionId}`
  }

  /**
   * Clear execution cache
   */
  clearCache(): void {
    this.executionCache.clear()
  }

  // Helper methods
  private async getServer(serverId: string): Promise<Server | null> {
    const servers = await this.storage.getServers()
    return servers.find(s => s.id === serverId) || null
  }

  private getServerSync(_serverId: string): Server | null {
    // This would need to be cached or synchronous access
    // For now, return null - in practice, we'd maintain a server cache
    return null
  }

  private async getJob(jobId: string): Promise<EnhancedAsyncJob | null> {
    const jobs = await this.storage.getAsyncJobs()
    return (jobs.find(j => j.id === jobId) as EnhancedAsyncJob) || null
  }

  /**
   * Cleanup on destruction
   */
  destroy(): void {
    this.stopAllPolling()
    this.clearCache()
  }
}