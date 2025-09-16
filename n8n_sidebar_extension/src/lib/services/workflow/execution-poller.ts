import { Server } from '@/types'
import { N8nExecution } from './workflow-manager'

export interface PollingJob {
  id: string
  executionId: string
  server: Server
  workflowId: string
  workflowName: string
  startTime: number
  lastPollTime: number
  pollCount: number
  maxPolls: number
  intervalMs: number
  status: 'polling' | 'completed' | 'failed' | 'timeout' | 'cancelled'
  onUpdate?: (execution: N8nExecution) => void
  onComplete?: (execution: N8nExecution) => void
  onError?: (error: string) => void
}

export class ExecutionPoller {
  private jobs = new Map<string, PollingJob>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly DEFAULT_INTERVAL = 2000 // 2 seconds
  private readonly DEFAULT_MAX_POLLS = 150 // 5 minutes at 2s intervals
  private readonly MAX_CONCURRENT_POLLS = 10

  constructor() {
    // Cleanup on unload
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', () => {
        this.stopAllPolling()
      })
    }
  }

  // Start polling for execution status
  startPolling(
    executionId: string,
    server: Server,
    workflowId: string,
    workflowName: string,
    options: {
      intervalMs?: number
      maxPolls?: number
      onUpdate?: (execution: N8nExecution) => void
      onComplete?: (execution: N8nExecution) => void
      onError?: (error: string) => void
    } = {}
  ): string {
    // Check concurrent polling limit
    if (this.jobs.size >= this.MAX_CONCURRENT_POLLS) {
      throw new Error('Maximum concurrent polling limit reached')
    }

    const jobId = crypto.randomUUID()
    const job: PollingJob = {
      id: jobId,
      executionId,
      server,
      workflowId,
      workflowName,
      startTime: Date.now(),
      lastPollTime: 0,
      pollCount: 0,
      maxPolls: options.maxPolls || this.DEFAULT_MAX_POLLS,
      intervalMs: options.intervalMs || this.DEFAULT_INTERVAL,
      status: 'polling',
      onUpdate: options.onUpdate,
      onComplete: options.onComplete,
      onError: options.onError
    }

    this.jobs.set(jobId, job)
    this.scheduleNextPoll(job)
    return jobId
  }

  // Stop polling for specific job
  stopPolling(jobId: string): boolean {
    const job = this.jobs.get(jobId)
    if (!job) return false

    // Clear timer
    const timer = this.timers.get(jobId)
    if (timer) {
      clearTimeout(timer)
      this.timers.delete(jobId)
    }

    // Update job status
    job.status = 'cancelled'
    this.jobs.delete(jobId)
    return true
  }

  // Stop all polling
  stopAllPolling(): number {
    const count = this.jobs.size
    
    // Clear all timers
    for (const timer of this.timers.values()) {
      clearTimeout(timer)
    }
    this.timers.clear()

    // Mark all jobs as cancelled
    for (const job of this.jobs.values()) {
      job.status = 'cancelled'
    }
    this.jobs.clear()

    return count
  }

  // Get polling job status
  getJob(jobId: string): PollingJob | null {
    return this.jobs.get(jobId) || null
  }

  // Get all active polling jobs
  getActiveJobs(): PollingJob[] {
    return Array.from(this.jobs.values()).filter(job => job.status === 'polling')
  }

  // Get polling statistics
  getStats(): {
    active: number
    total: number
    avgPollCount: number
    maxPollCount: number
    oldestJobAge: number
  } {
    const jobs = Array.from(this.jobs.values())
    const activeJobs = jobs.filter(job => job.status === 'polling')
    
    let maxPollCount = 0
    let totalPollCount = 0
    let oldestJobAge = 0
    const now = Date.now()

    for (const job of jobs) {
      maxPollCount = Math.max(maxPollCount, job.pollCount)
      totalPollCount += job.pollCount
      oldestJobAge = Math.max(oldestJobAge, now - job.startTime)
    }

    return {
      active: activeJobs.length,
      total: jobs.length,
      avgPollCount: jobs.length > 0 ? Math.round(totalPollCount / jobs.length) : 0,
      maxPollCount,
      oldestJobAge
    }
  }

  // Private methods
  private scheduleNextPoll(job: PollingJob): void {
    const timer = setTimeout(() => {
      this.performPoll(job)
    }, job.intervalMs)

    this.timers.set(job.id, timer)
  }

  private async performPoll(job: PollingJob): Promise<void> {
    try {
      job.lastPollTime = Date.now()
      job.pollCount++

      const execution = await this.fetchExecution(job.server, job.executionId)
      
      // Call update callback
      if (job.onUpdate) {
        job.onUpdate(execution)
      }

      // Check if execution is complete
      const isComplete = this.isExecutionComplete(execution)
      
      if (isComplete) {
        job.status = execution.status === 'success' ? 'completed' : 'failed'
        
        if (job.onComplete) {
          job.onComplete(execution)
        }

        this.cleanupJob(job.id)
        return
      }

      // Check if we've exceeded max polls
      if (job.pollCount >= job.maxPolls) {
        job.status = 'timeout'
        
        if (job.onError) {
          job.onError(`Polling timeout after ${job.maxPolls} attempts`)
        }

        this.cleanupJob(job.id)
        return
      }

      // Schedule next poll with adaptive interval
      job.intervalMs = this.calculateNextInterval(job)
      this.scheduleNextPoll(job)

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      
      // Retry on network errors, fail on auth errors
      if (this.isRetryableError(errorMessage) && job.pollCount < job.maxPolls) {
        // Exponential backoff on errors
        job.intervalMs = Math.min(job.intervalMs * 2, 30000)
        this.scheduleNextPoll(job)
      } else {
        job.status = 'failed'
        
        if (job.onError) {
          job.onError(errorMessage)
        }

        this.cleanupJob(job.id)
      }
    }
  }

  private async fetchExecution(server: Server, executionId: string): Promise<N8nExecution> {
    if (!server.apiToken) {
      throw new Error('API token required for execution polling')
    }

    const url = new URL(`/api/v1/executions/${executionId}`, server.baseUrl)
    
    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        ...(server.apiToken && { 'X-N8N-API-KEY': server.apiToken }),
        'Content-Type': 'application/json',
        'User-Agent': 'n8n-sidebar-extension/0.1.0'
      },
      signal: AbortSignal.timeout(server.timeout || 10000)
    })

    if (!response.ok) {
      if (response.status === 404) {
        throw new Error('Execution not found - may have been deleted')
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error('Authentication failed - check API token')
      }
      throw new Error(`Failed to fetch execution: ${response.status} ${response.statusText}`)
    }

    return response.json()
  }

  private isExecutionComplete(execution: N8nExecution): boolean {
    const terminalStatuses = ['success', 'error', 'canceled', 'crashed', 'failed']
    return terminalStatuses.includes(execution.status)
  }

  private calculateNextInterval(job: PollingJob): number {
    const elapsedMs = Date.now() - job.startTime
    
    // Adaptive polling: start fast, slow down over time
    if (elapsedMs < 10000) return 1000      // First 10s: 1s interval
    if (elapsedMs < 30000) return 2000      // Next 20s: 2s interval
    if (elapsedMs < 120000) return 5000     // Next 90s: 5s interval
    return 10000                            // After 2min: 10s interval
  }

  private isRetryableError(errorMessage: string): boolean {
    const retryableErrors = [
      'network error',
      'timeout',
      'connection refused',
      'service unavailable',
      'bad gateway',
      'gateway timeout'
    ]

    const message = errorMessage.toLowerCase()
    return retryableErrors.some(error => message.includes(error))
  }

  private cleanupJob(jobId: string): void {
    // Clear timer
    const timer = this.timers.get(jobId)
    if (timer) {
      clearTimeout(timer)
      this.timers.delete(jobId)
    }

    // Remove job after a delay to allow status checking
    setTimeout(() => {
      this.jobs.delete(jobId)
    }, 5000)
  }

  // Utility methods for execution management
  static createPollingJob(
    executionId: string,
    server: Server,
    workflowId: string,
    workflowName: string
  ): Pick<PollingJob, 'executionId' | 'server' | 'workflowId' | 'workflowName'> {
    return {
      executionId,
      server,
      workflowId,
      workflowName
    }
  }

  static isExecutionPollingSupported(server: Server): boolean {
    return !!server.apiToken
  }

  static estimatePollingDuration(maxPolls: number, _intervalMs: number): number {
    // Estimate based on adaptive polling intervals
    const phase1 = Math.min(10, maxPolls) * 1000        // 10 polls at 1s
    const phase2 = Math.min(10, Math.max(0, maxPolls - 10)) * 2000   // 10 polls at 2s
    const phase3 = Math.min(18, Math.max(0, maxPolls - 20)) * 5000   // 18 polls at 5s
    const phase4 = Math.max(0, maxPolls - 38) * 10000    // Remaining at 10s
    
    return phase1 + phase2 + phase3 + phase4
  }
}