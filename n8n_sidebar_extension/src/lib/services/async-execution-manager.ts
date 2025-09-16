import { AsyncJobQueueService, EnhancedAsyncJob } from './async-job-queue-service'
import { ExecutionModeService } from './execution-mode-service'
import { StallDetectionService } from './stall-detection-service'
import { ExecutionTrackingService } from './execution-tracking-service'
import { ResilienceRecoveryService } from './resilience-recovery-service'
import { StorageManager } from '@/lib/storage'

export interface AsyncExecutionRequest {
  serverId: string
  workflowId?: string
  workflowRef?: {
    id?: string
    webhookUrl?: string
  }
  url: string
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
  headers?: Record<string, string>
  body?: string
  executionMode?: 'foreground' | 'background'
  priority?: number
  timeout?: number
}

export interface ExecutionResult {
  jobId: string
  success: boolean
  executionMode: 'foreground' | 'background'
  duration: number
  status?: number
  body?: string
  executionId?: string
  error?: string
}

export interface AsyncExecutionStats {
  jobQueue: {
    active: number
    completed: number
    failed: number
    stalled: number
  }
  executionModes: {
    foregroundCount: number
    backgroundCount: number
    averageForegroundTime: number
    averageBackgroundTime: number
  }
  recovery: {
    totalAttempts: number
    successRate: number
    avgRecoveryTime: number
  }
  stalls: {
    current: number
    total: number
    avgDuration: number
    recoveryRate: number
  }
}

/**
 * Main service that orchestrates all async execution and progress management
 */
export class AsyncExecutionManager {
  private storage: StorageManager
  private jobQueue: AsyncJobQueueService
  private executionMode: ExecutionModeService
  private stallDetection: StallDetectionService
  private executionTracking: ExecutionTrackingService
  private resilience: ResilienceRecoveryService

  private initialized = false

  constructor() {
    this.storage = StorageManager.getInstance()
    this.jobQueue = new AsyncJobQueueService()
    this.executionMode = new ExecutionModeService()
    this.stallDetection = new StallDetectionService()
    this.executionTracking = new ExecutionTrackingService()
    this.resilience = new ResilienceRecoveryService(
      this.jobQueue,
      this.stallDetection,
      this.executionTracking
    )
  }

  /**
   * Initialize the async execution system
   */
  async initialize(): Promise<void> {
    if (this.initialized) return

    try {
      console.log('Initializing async execution manager...')

      // Initialize storage
      await this.storage.initializeStorage()

      // Set up service integrations
      this.setupServiceIntegrations()

      // Register event listeners
      this.registerEventListeners()

      this.initialized = true
      console.log('Async execution manager initialized successfully')
    } catch (error) {
      console.error('Failed to initialize async execution manager:', error)
      throw error
    }
  }

  /**
   * Set up integrations between services
   */
  private setupServiceIntegrations(): void {
    // Stall detection alerts for recovery
    this.stallDetection.onStallAlert(async (alert) => {
      console.log('Stall detected for job:', alert.jobId)
      
      // Attempt automatic recovery
      const recovered = await this.resilience.attemptRecovery(alert.jobId, 'stall_detection')
      
      if (!recovered) {
        console.warn('Failed to recover stalled job:', alert.jobId)
      }
    })

    // Job completion tracking
    this.jobQueue.addEventListener('job:completed', (event) => {
      if (event.job.executionId && event.job.serverId) {
        // Continue tracking for final status
        this.executionTracking.startTracking(
          event.jobId,
          event.job.serverId,
          event.job.executionId
        )
      }
    })

    // Job failure recovery
    this.jobQueue.addEventListener('job:failed', async (event) => {
      // Attempt recovery for recoverable failures
      setTimeout(async () => {
        await this.resilience.attemptRecovery(event.jobId, 'job_failure')
      }, 5000) // Wait 5 seconds before recovery attempt
    })
  }

  /**
   * Register global event listeners
   */
  private registerEventListeners(): void {
    // Handle Chrome extension lifecycle
    if (typeof chrome !== 'undefined' && chrome.runtime) {
      chrome.runtime.onSuspend?.addListener(() => {
        this.handleSuspend()
      })

      chrome.runtime.onStartup?.addListener(() => {
        this.handleStartup()
      })
    }

    // Handle page unload (for cleanup)
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', () => {
        this.handleShutdown()
      })
    }
  }

  /**
   * Execute a workflow/webhook with full async management
   */
  async executeAsync(request: AsyncExecutionRequest): Promise<ExecutionResult> {
    await this.ensureInitialized()

    const startTime = Date.now()
    let executionMode = request.executionMode

    try {
      // Determine execution mode if not specified
      if (!executionMode) {
        executionMode = await this.executionMode.getExecutionMode({
          workflowId: request.workflowId,
          serverId: request.serverId
        })
      }

      // Handle foreground execution
      if (executionMode === 'foreground') {
        return await this.executeForeground(request, startTime)
      }
      
      // Handle background execution
      return await this.executeBackground(request, startTime)

    } catch (error) {
      return {
        jobId: 'immediate-failure',
        success: false,
        executionMode: executionMode || 'background',
        duration: Date.now() - startTime,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  /**
   * Execute in foreground mode (blocking)
   */
  private async executeForeground(
    request: AsyncExecutionRequest,
    startTime: number
  ): Promise<ExecutionResult> {
    try {
      // Direct HTTP request
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), request.timeout || 30000)

      const response = await fetch(request.url, {
        method: request.method,
        headers: request.headers || {},
        body: request.body,
        signal: controller.signal
      })

      clearTimeout(timeout)
      const duration = Date.now() - startTime
      const body = await response.text().catch(() => '')

      // Try to extract execution ID
      const executionId = this.extractExecutionId(response, body)

      // Start tracking if we have execution ID
      if (executionId) {
        this.executionTracking.startTracking(
          'foreground-' + Date.now(),
          request.serverId,
          executionId
        )
      }

      return {
        jobId: 'foreground-' + Date.now(),
        success: response.ok,
        executionMode: 'foreground',
        duration,
        status: response.status,
        body,
        executionId: executionId || undefined,
        error: response.ok ? undefined : `HTTP ${response.status}: ${response.statusText}`
      }
    } catch (error) {
      return {
        jobId: 'foreground-error',
        success: false,
        executionMode: 'foreground',
        duration: Date.now() - startTime,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  /**
   * Execute in background mode (non-blocking)
   */
  private async executeBackground(
    request: AsyncExecutionRequest,
    startTime: number
  ): Promise<ExecutionResult> {
    try {
      // Enqueue job
      const jobId = await this.jobQueue.enqueue({
        type: 'webhook',
        serverId: request.serverId,
        workflowId: request.workflowId,
        url: request.url,
        method: request.method,
        headers: request.headers || {},
        body: request.body
      }, {
        executionMode: 'background',
        priority: request.priority,
        stallThreshold: request.timeout
      })

      return {
        jobId,
        success: true, // Job successfully queued
        executionMode: 'background',
        duration: Date.now() - startTime,
        status: 202, // Accepted
        body: JSON.stringify({ jobId, status: 'queued' })
      }
    } catch (error) {
      return {
        jobId: 'background-error',
        success: false,
        executionMode: 'background',
        duration: Date.now() - startTime,
        error: error instanceof Error ? error.message : 'Failed to queue job'
      }
    }
  }

  /**
   * Get comprehensive execution statistics
   */
  async getExecutionStats(): Promise<AsyncExecutionStats> {
    await this.ensureInitialized()

    const [
      activeJobs,
      completedJobs,
      modeStats,
      recoveryStats,
      stallStats
    ] = await Promise.all([
      this.jobQueue.getActiveJobs(),
      this.jobQueue.getJobHistory(100),
      this.executionMode.getExecutionStats(),
      this.resilience.getRecoveryStatistics(),
      this.stallDetection.getStallStatistics()
    ])

    return {
      jobQueue: {
        active: activeJobs.length,
        completed: completedJobs.filter(j => j.state === 'completed').length,
        failed: completedJobs.filter(j => j.state === 'failed').length,
        stalled: activeJobs.filter(j => j.state === 'stalled').length
      },
      executionModes: {
        foregroundCount: modeStats.foregroundCount,
        backgroundCount: modeStats.backgroundCount,
        averageForegroundTime: modeStats.averageForegroundDuration,
        averageBackgroundTime: modeStats.averageBackgroundDuration
      },
      recovery: {
        totalAttempts: recoveryStats.totalRecoveryAttempts,
        successRate: recoveryStats.recoveryRate,
        avgRecoveryTime: recoveryStats.averageRecoveryTime
      },
      stalls: {
        current: stallStats.currentStalled,
        total: stallStats.totalStalled,
        avgDuration: stallStats.averageStallDuration,
        recoveryRate: stallStats.recoveryRate
      }
    }
  }

  /**
   * Get job details by ID
   */
  async getJob(jobId: string): Promise<EnhancedAsyncJob | null> {
    const jobs = await this.storage.getAsyncJobs()
    return (jobs.find(j => j.id === jobId) as EnhancedAsyncJob) || null
  }

  /**
   * Cancel a job
   */
  async cancelJob(jobId: string): Promise<boolean> {
    try {
      await this.jobQueue.cancelJob(jobId)
      return true
    } catch (error) {
      console.error('Failed to cancel job:', error)
      return false
    }
  }

  /**
   * Retry a failed job
   */
  async retryJob(jobId: string): Promise<boolean> {
    try {
      await this.jobQueue.retryJob(jobId)
      return true
    } catch (error) {
      console.error('Failed to retry job:', error)
      return false
    }
  }

  /**
   * Get all active jobs
   */
  async getActiveJobs(): Promise<EnhancedAsyncJob[]> {
    return this.jobQueue.getActiveJobs()
  }

  /**
   * Get job history
   */
  async getJobHistory(limit = 50): Promise<EnhancedAsyncJob[]> {
    return this.jobQueue.getJobHistory(limit)
  }

  /**
   * Configure global execution mode
   */
  async setGlobalExecutionMode(mode: 'foreground' | 'background'): Promise<void> {
    await this.executionMode.setGlobalExecutionMode(mode)
  }

  /**
   * Configure workflow-specific execution mode
   */
  async setWorkflowExecutionMode(workflowId: string, mode: 'foreground' | 'background' | null): Promise<void> {
    await this.executionMode.setWorkflowExecutionMode(workflowId, mode)
  }

  /**
   * Configure stall thresholds
   */
  async setStallThreshold(thresholdMs: number, workflowId?: string, serverId?: string): Promise<void> {
    if (workflowId) {
      await this.stallDetection.setWorkflowStallThreshold(workflowId, thresholdMs)
    } else if (serverId) {
      await this.stallDetection.setServerStallThreshold(serverId, thresholdMs)
    } else {
      await this.stallDetection.setDefaultStallThreshold(thresholdMs)
    }
  }

  // Event listener management
  addEventListener(event: string, listener: any): void {
    this.jobQueue.addEventListener(event, listener)
  }

  removeEventListener(event: string, listener: any): void {
    this.jobQueue.removeEventListener(event, listener)
  }

  // Utility methods
  private extractExecutionId(response: Response, body: string): string | null {
    // Try response headers
    const fromHeaders = response.headers.get('x-execution-id') || 
                       response.headers.get('execution-id')
    if (fromHeaders) return fromHeaders

    // Try response body
    try {
      const data = JSON.parse(body)
      return data.executionId || data.id || null
    } catch {
      return null
    }
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize()
    }
  }

  // Lifecycle handlers
  private async handleStartup(): Promise<void> {
    console.log('Async execution manager starting up...')
    await this.initialize()
  }

  private async handleSuspend(): Promise<void> {
    console.log('Async execution manager suspending...')
    await this.resilience.shutdown()
  }

  private async handleShutdown(): Promise<void> {
    console.log('Async execution manager shutting down...')
    await this.resilience.shutdown()
  }

  /**
   * Graceful shutdown
   */
  async shutdown(): Promise<void> {
    await this.handleShutdown()
    this.initialized = false
  }

  /**
   * Cleanup all resources
   */
  destroy(): void {
    this.jobQueue.destroy()
    this.stallDetection.destroy()
    this.executionTracking.destroy()
    this.resilience.destroy()
    this.initialized = false
  }
}