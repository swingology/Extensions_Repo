import { AsyncJob, Server, ExtensionSettings } from '@/types'
import { StorageManager } from '@/lib/storage'

export type JobState = 'queued' | 'dispatching' | 'running' | 'completed' | 'failed' | 'stalled' | 'cancelled'

export interface EnhancedAsyncJob extends Omit<AsyncJob, 'state'> {
  state: JobState
  executionMode: 'foreground' | 'background'
  priority: number
  stallThreshold?: number
  lastHeartbeat?: number
  retryDelay?: number
  error?: {
    message: string
    code?: string
    recoverable: boolean
  }
  progress?: {
    stage: string
    percentage?: number
    message?: string
  }
}

export interface JobExecutionOptions {
  timeout?: number
  retryCount?: number
  priority?: number
  executionMode?: 'foreground' | 'background'
  stallThreshold?: number
}

export interface JobEventData {
  jobId: string
  state: JobState
  job: EnhancedAsyncJob
  error?: Error
}

export type JobEventListener = (event: JobEventData) => void

export class AsyncJobQueueService {
  private storage: StorageManager
  private runningJobs = new Map<string, Promise<any>>()
  private maxConcurrency = 2
  private settings: ExtensionSettings = {
    theme: 'system',
    telemetryEnabled: false,
    asyncExecutionMode: 'background',
    stallThresholdMinutes: 5,
    maxConcurrentJobs: 2,
    secretsStorageMode: 'session',
    networkTimeoutMs: 30000,
    enforceTlsOnly: true,
    enableRateLimiting: true,
    maxApiRequestsPerMinute: 60,
    enableDataDeletion: true,
    piiRedactionEnabled: true
  }
  private eventListeners = new Map<string, Set<JobEventListener>>()
  private stallCheckInterval?: number
  private heartbeatInterval = new Map<string, number>()
  
  // Recovery and resilience
  private isRecovering = false

  constructor() {
    this.storage = StorageManager.getInstance()
    this.initialize()
  }

  private async initialize(): Promise<void> {
    await this.loadSettings()
    await this.recoverJobs()
    this.startStallDetection()
    this.startJobCleanup()
  }

  private async loadSettings(): Promise<void> {
    this.settings = await this.storage.getSettings()
    this.maxConcurrency = this.settings.maxConcurrentJobs || 2
  }

  // Event system for real-time updates
  addEventListener(event: string, listener: JobEventListener): void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set())
    }
    this.eventListeners.get(event)!.add(listener)
  }

  removeEventListener(event: string, listener: JobEventListener): void {
    this.eventListeners.get(event)?.delete(listener)
  }

  private emitEvent(event: string, data: JobEventData): void {
    this.eventListeners.get(event)?.forEach(listener => {
      try {
        listener(data)
      } catch (error) {
        console.error('Job event listener error:', error)
      }
    })
  }

  // Enhanced job enqueueing with options
  async enqueue(
    request: {
      type: 'webhook'
      serverId: string
      workflowId?: string
      url: string
      method: string
      headers: Record<string, string>
      body?: string
    },
    options: JobExecutionOptions = {}
  ): Promise<string> {
    const job: EnhancedAsyncJob = {
      id: crypto.randomUUID(),
      serverId: request.serverId,
      workflowRef: { 
        id: request.workflowId,
        webhookUrl: request.url 
      },
      request: {
        url: request.url,
        method: request.method,
        headers: request.headers,
        body: request.body
      },
      state: 'queued',
      executionMode: options.executionMode || this.settings.asyncExecutionMode || 'background',
      priority: options.priority || 0,
      attempts: 0,
      createdAt: Date.now(),
      lastUpdateAt: Date.now(),
      stallThreshold: options.stallThreshold || (this.settings.stallThresholdMinutes * 60 * 1000),
      lastHeartbeat: Date.now()
    }

    await this.saveJob(job)
    this.emitEvent('job:created', { jobId: job.id, state: job.state, job })
    
    // Start processing if in background mode
    if (job.executionMode === 'background') {
      this.processQueue()
    }
    
    return job.id
  }

  // Enhanced job processing with state machine
  private async processQueue(): Promise<void> {
    if (this.runningJobs.size >= this.maxConcurrency || this.isRecovering) {
      return
    }

    const jobs = await this.getJobs()
    const queuedJobs = jobs
      .filter(job => job.state === 'queued' && job.executionMode === 'background')
      .sort((a, b) => {
        // Sort by priority (higher first), then by creation time (FIFO)
        if (a.priority !== b.priority) {
          return b.priority - a.priority
        }
        return a.createdAt - b.createdAt
      })

    for (const job of queuedJobs) {
      if (this.runningJobs.size >= this.maxConcurrency) {
        break
      }

      if (!this.runningJobs.has(job.id)) {
        const execution = this.executeJob(job)
        this.runningJobs.set(job.id, execution)
        
        execution.finally(() => {
          this.runningJobs.delete(job.id)
          this.stopHeartbeat(job.id)
          this.processQueue()
        })
      }
    }
  }

  // Enhanced job execution with better state tracking
  private async executeJob(job: EnhancedAsyncJob): Promise<void> {
    try {
      // Transition: QUEUED → DISPATCHING
      await this.updateJobState(job.id, 'dispatching', {
        progress: { stage: 'preparing', message: 'Preparing job execution...' }
      })

      // Get server information
      const servers = await this.storage.getServers()
      const server = servers.find(s => s.id === job.serverId)
      
      if (!server) {
        throw new Error('Server not found')
      }

      // Transition: DISPATCHING → RUNNING
      await this.updateJobState(job.id, 'running', {
        progress: { stage: 'executing', message: 'Sending request...' }
      })

      // Start heartbeat for stall detection
      this.startHeartbeat(job.id)

      const controller = new AbortController()
      const timeout = setTimeout(() => {
        controller.abort()
      }, job.stallThreshold || 300000) // 5 minutes default

      const startTime = Date.now()
      const response = await fetch(job.request.url, {
        method: job.request.method,
        headers: {
          ...job.request.headers,
          'X-Job-ID': job.id // For tracking
        },
        body: job.request.body,
        signal: controller.signal
      })

      clearTimeout(timeout)
      const duration = Date.now() - startTime
      const responseBody = await response.text().catch(() => '')

      // Extract execution ID for n8n tracking
      const executionId = this.extractExecutionId(response, responseBody)

      // Transition to completed
      await this.updateJobState(job.id, 'completed', {
        outcome: {
          status: response.status,
          statusText: response.statusText,
          body: responseBody,
          duration
        },
        executionId: executionId || undefined,
        progress: { 
          stage: 'completed', 
          percentage: 100, 
          message: `Completed in ${duration}ms` 
        }
      })

      // Start execution polling if we have an execution ID
      if (executionId && server.apiToken) {
        this.startExecutionPolling(job.id, server, executionId)
      }

      this.emitEvent('job:completed', { 
        jobId: job.id, 
        state: 'completed', 
        job: job 
      })

    } catch (error) {
      await this.handleJobError(job.id, error as Error)
    }
  }

  // Enhanced error handling with retry logic
  private async handleJobError(jobId: string, error: Error): Promise<void> {
    const job = await this.getJob(jobId)
    if (!job) return

    const maxRetries = 3
    const isRetryable = this.isRetryableError(error)
    
    if (job.attempts < maxRetries && isRetryable) {
      // Calculate exponential backoff delay
      const baseDelay = 1000
      const delay = Math.min(baseDelay * Math.pow(2, job.attempts), 30000)
      
      await this.updateJobState(jobId, 'queued', {
        attempts: job.attempts + 1,
        retryDelay: delay,
        error: {
          message: error.message,
          code: this.getErrorCode(error),
          recoverable: true
        },
        progress: { 
          stage: 'retrying', 
          message: `Retrying in ${Math.round(delay / 1000)}s...` 
        }
      })

      // Schedule retry
      setTimeout(() => {
        this.processQueue()
      }, delay)

      const updatedJob = await this.getJob(jobId)
      if (updatedJob) {
        this.emitEvent('job:retry', { jobId, state: 'queued', job: updatedJob })
      }
      
    } else {
      // Mark as failed
      await this.updateJobState(jobId, 'failed', {
        attempts: job.attempts + 1,
        error: {
          message: error.message,
          code: this.getErrorCode(error),
          recoverable: false
        },
        outcome: {
          status: 0,
          statusText: error.message,
          duration: 0
        },
        progress: { stage: 'failed', message: error.message }
      })

      const failedJob = await this.getJob(jobId)
      if (failedJob) {
        this.emitEvent('job:failed', { 
          jobId, 
          state: 'failed', 
          job: failedJob,
          error 
        })
      }
    }
  }

  // Stall detection system
  private startStallDetection(): void {
    this.stallCheckInterval = window.setInterval(() => {
      this.checkForStalledJobs()
    }, 60000) // Check every minute
  }

  private async checkForStalledJobs(): Promise<void> {
    const jobs = await this.getJobs()
    const runningJobs = jobs.filter(job => job.state === 'running')
    const now = Date.now()

    for (const job of runningJobs) {
      const timeSinceHeartbeat = now - (job.lastHeartbeat || job.lastUpdateAt)
      const stallThreshold = job.stallThreshold || (this.settings.stallThresholdMinutes * 60 * 1000)

      if (timeSinceHeartbeat > stallThreshold) {
        await this.updateJobState(job.id, 'stalled', {
          progress: {
            stage: 'stalled',
            message: `No response for ${Math.round(timeSinceHeartbeat / 1000)}s`
          }
        })

        const stalledJob = await this.getJob(job.id)
        if (stalledJob) {
          this.emitEvent('job:stalled', { 
            jobId: job.id, 
            state: 'stalled', 
            job: stalledJob 
          })
        }
      }
    }
  }

  // Heartbeat system for active job monitoring
  private startHeartbeat(jobId: string): void {
    const intervalId = window.setInterval(async () => {
      await this.updateHeartbeat(jobId)
    }, 5000) // Every 5 seconds

    this.heartbeatInterval.set(jobId, intervalId)
  }

  private stopHeartbeat(jobId: string): void {
    const intervalId = this.heartbeatInterval.get(jobId)
    if (intervalId) {
      clearInterval(intervalId)
      this.heartbeatInterval.delete(jobId)
    }
  }

  private async updateHeartbeat(jobId: string): Promise<void> {
    await this.updateJobState(jobId, undefined, {
      lastHeartbeat: Date.now()
    })
  }

  // Job state management
  private async updateJobState(
    jobId: string, 
    state?: JobState, 
    updates: Partial<EnhancedAsyncJob> = {}
  ): Promise<void> {
    const updateData: Partial<EnhancedAsyncJob> = {
      ...updates,
      lastUpdateAt: Date.now()
    }
    
    if (state) {
      updateData.state = state
    }

    await this.storage.updateAsyncJob(jobId, updateData)
    
    if (state) {
      const job = await this.getJob(jobId)
      if (job) {
        this.emitEvent('job:state_change', { jobId, state, job })
      }
    }
  }

  // Job recovery after service worker restart
  private async recoverJobs(): Promise<void> {
    this.isRecovering = true
    
    try {
      const jobs = await this.getJobs()
      const activeJobs = jobs.filter(job => 
        ['dispatching', 'running'].includes(job.state)
      )

      for (const job of activeJobs) {
        // Reset jobs that were running when SW restarted
        await this.updateJobState(job.id, 'queued', {
          progress: { stage: 'recovering', message: 'Recovering after restart...' }
        })
      }

      // Resume processing
      setTimeout(() => {
        this.isRecovering = false
        this.processQueue()
      }, 1000)

    } catch (error) {
      console.error('Job recovery failed:', error)
      this.isRecovering = false
    }
  }

  // Job management methods
  async cancelJob(jobId: string): Promise<void> {
    const job = await this.getJob(jobId)
    if (!job) return

    await this.updateJobState(jobId, 'cancelled', {
      progress: { stage: 'cancelled', message: 'Cancelled by user' }
    })

    this.runningJobs.delete(jobId)
    this.stopHeartbeat(jobId)
    
    this.emitEvent('job:cancelled', { jobId, state: 'cancelled', job })
  }

  async retryJob(jobId: string): Promise<void> {
    const job = await this.getJob(jobId)
    if (!job || !['failed', 'stalled', 'cancelled'].includes(job.state)) {
      throw new Error('Job cannot be retried')
    }

    await this.updateJobState(jobId, 'queued', {
      attempts: 0,
      error: undefined,
      progress: { stage: 'queued', message: 'Queued for retry' }
    })

    this.processQueue()
    const retriedJob = await this.getJob(jobId)
    if (retriedJob) {
      this.emitEvent('job:retry', { jobId, state: 'queued', job: retriedJob })
    }
  }

  async getActiveJobs(): Promise<EnhancedAsyncJob[]> {
    const jobs = await this.getJobs()
    return jobs.filter(job => 
      ['queued', 'dispatching', 'running'].includes(job.state)
    )
  }

  async getJobHistory(limit = 50): Promise<EnhancedAsyncJob[]> {
    const jobs = await this.getJobs()
    return jobs
      .filter(job => ['completed', 'failed', 'cancelled'].includes(job.state))
      .sort((a, b) => b.lastUpdateAt - a.lastUpdateAt)
      .slice(0, limit)
  }

  // Job cleanup
  private startJobCleanup(): void {
    // Clean up old jobs every hour
    setInterval(() => {
      this.cleanupOldJobs()
    }, 3600000)
  }

  private async cleanupOldJobs(): Promise<void> {
    const jobs = await this.getJobs()
    const maxAge = 7 * 24 * 60 * 60 * 1000 // 7 days
    const now = Date.now()

    const jobsToDelete = jobs.filter(job => 
      ['completed', 'failed', 'cancelled'].includes(job.state) &&
      (now - job.lastUpdateAt) > maxAge
    )

    for (const job of jobsToDelete) {
      await this.storage.deleteAsyncJob(job.id)
    }
  }

  // Execution polling for n8n integration
  private async startExecutionPolling(jobId: string, server: Server, executionId: string): Promise<void> {
    const maxPolls = 60 // 2 minutes with 2s intervals
    let polls = 0

    const poll = async (): Promise<void> => {
      try {
        polls++
        const response = await fetch(`${server.baseUrl}/api/v1/executions/${executionId}`, {
          headers: {
            ...(server.apiToken && { 'X-N8N-API-KEY': server.apiToken }),
            'Content-Type': 'application/json'
          }
        })

        if (response.ok) {
          const execution = await response.json()
          const isTerminal = ['success', 'error', 'crashed', 'canceled'].includes(execution.status)
          
          await this.updateJobState(jobId, undefined, {
            progress: {
              stage: 'polling',
              message: `n8n execution: ${execution.status}`
            }
          })

          if (isTerminal || polls >= maxPolls) {
            // Update job with final execution status
            const job = await this.getJob(jobId)
            if (job) {
              await this.updateJobState(jobId, job.state, {
                outcome: {
                  ...job.outcome,
                  status: execution.status === 'success' ? 200 : 500,
                  statusText: execution.status,
                  duration: job.outcome?.duration || 0
                },
                progress: {
                  stage: 'completed',
                  percentage: 100,
                  message: `n8n execution: ${execution.status}`
                }
              })
            }
            return
          }

          // Continue polling
          setTimeout(poll, 2000)
        } else if (polls < maxPolls) {
          setTimeout(poll, 2000)
        }
      } catch (error) {
        console.warn('Execution polling failed:', error)
        if (polls < maxPolls) {
          setTimeout(poll, 2000)
        }
      }
    }

    // Start polling
    setTimeout(poll, 1000)
  }

  // Utility methods
  private isRetryableError(error: Error): boolean {
    const retryablePatterns = [
      'network',
      'timeout',
      'abort',
      'ENOTFOUND',
      'ECONNREFUSED',
      'ETIMEDOUT'
    ]
    
    const message = error.message.toLowerCase()
    return retryablePatterns.some(pattern => message.includes(pattern))
  }

  private getErrorCode(error: Error): string {
    if (error.name === 'AbortError') return 'TIMEOUT'
    if (error.message.includes('network')) return 'NETWORK_ERROR'
    if (error.message.includes('fetch')) return 'FETCH_ERROR'
    return 'UNKNOWN_ERROR'
  }

  private extractExecutionId(response: Response, body: string): string | null {
    // Try response headers first
    const fromHeaders = response.headers.get('x-execution-id') || 
                       response.headers.get('execution-id')
    if (fromHeaders) return fromHeaders

    // Try response body
    try {
      const data = JSON.parse(body)
      return data.executionId || data.id || data.executionId || null
    } catch {
      return null
    }
  }

  // Storage helpers
  private async saveJob(job: EnhancedAsyncJob): Promise<void> {
    await this.storage.saveAsyncJob(job as any)
  }

  private async getJob(jobId: string): Promise<EnhancedAsyncJob | null> {
    const jobs = await this.getJobs()
    return jobs.find(j => j.id === jobId) || null
  }

  private async getJobs(): Promise<EnhancedAsyncJob[]> {
    const jobs = await this.storage.getAsyncJobs()
    return jobs as EnhancedAsyncJob[]
  }

  // Cleanup on destruction
  destroy(): void {
    if (this.stallCheckInterval) {
      clearInterval(this.stallCheckInterval)
    }
    
    this.heartbeatInterval.forEach(intervalId => {
      clearInterval(intervalId)
    })
    
    this.heartbeatInterval.clear()
    this.eventListeners.clear()
  }
}