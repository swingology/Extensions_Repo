import { StorageManager } from '@/lib/storage'
import { EnhancedAsyncJob, AsyncJobQueueService } from './async-job-queue-service'
import { StallDetectionService } from './stall-detection-service'
import { ExecutionTrackingService } from './execution-tracking-service'

export interface RecoveryStrategy {
  name: string
  description: string
  canRecover: (job: EnhancedAsyncJob) => boolean
  recover: (job: EnhancedAsyncJob, service: ResilienceRecoveryService) => Promise<boolean>
}

export interface RecoveryAttempt {
  jobId: string
  strategy: string
  attemptedAt: number
  successful: boolean
  error?: string
  duration: number
}

export interface HealthCheck {
  component: string
  status: 'healthy' | 'degraded' | 'unhealthy'
  message: string
  timestamp: number
  metrics?: Record<string, number>
}

export interface RecoveryStatistics {
  totalRecoveryAttempts: number
  successfulRecoveries: number
  failedRecoveries: number
  recoveryRate: number
  averageRecoveryTime: number
  commonFailurePatterns: Array<{
    pattern: string
    count: number
    lastSeen: number
  }>
  systemHealth: {
    jobQueue: HealthCheck
    stallDetection: HealthCheck
    executionTracking: HealthCheck
    storage: HealthCheck
    chromeApis: HealthCheck
  }
}

export class ResilienceRecoveryService {
  private storage: StorageManager
  private jobQueue: AsyncJobQueueService
  private stallDetection: StallDetectionService
  private executionTracking: ExecutionTrackingService
  
  private recoveryAttempts: RecoveryAttempt[] = []
  private recoveryStrategies: RecoveryStrategy[] = []
  private healthCheckInterval?: number
  private recoveryInterval?: number
  private lastHealthCheck?: RecoveryStatistics['systemHealth']

  // Service worker restart detection
  private readonly SW_START_TIME = Date.now()
  private isRecovering = false

  constructor(
    jobQueue: AsyncJobQueueService,
    stallDetection: StallDetectionService,
    executionTracking: ExecutionTrackingService
  ) {
    this.storage = StorageManager.getInstance()
    this.jobQueue = jobQueue
    this.stallDetection = stallDetection
    this.executionTracking = executionTracking
    
    this.initializeRecoveryStrategies()
    this.startHealthMonitoring()
    this.handleServiceWorkerRestart()
  }

  /**
   * Initialize built-in recovery strategies
   */
  private initializeRecoveryStrategies(): void {
    this.recoveryStrategies = [
      // Stalled job recovery
      {
        name: 'stall_recovery',
        description: 'Recover jobs that have stalled',
        canRecover: (job) => job.state === 'stalled',
        recover: async (job, _service) => {
          try {
            // Reset to queued state with incremented attempts
            await this.storage.updateAsyncJob(job.id, {
              state: 'queued',
              attempts: (job.attempts || 0) + 1,
              lastUpdateAt: Date.now(),
              lastHeartbeat: Date.now(),
              progress: {
                stage: 'recovering',
                message: 'Recovering from stalled state'
              }
            })
            return true
          } catch (error) {
            console.error('Stall recovery failed:', error)
            return false
          }
        }
      },

      // Network failure recovery
      {
        name: 'network_retry',
        description: 'Retry jobs that failed due to network issues',
        canRecover: (job) => {
          return job.state === 'failed' && 
                 job.error?.code === 'NETWORK_ERROR' &&
                 (job.attempts || 0) < 3
        },
        recover: async (job, _service) => {
          try {
            // Exponential backoff delay
            const delay = Math.min(1000 * Math.pow(2, job.attempts || 0), 30000)
            
            setTimeout(async () => {
              await this.storage.updateAsyncJob(job.id, {
                state: 'queued',
                attempts: (job.attempts || 0) + 1,
                lastUpdateAt: Date.now(),
                error: undefined,
                progress: {
                  stage: 'retrying',
                  message: `Retrying after network failure (attempt ${(job.attempts || 0) + 1})`
                }
              })
            }, delay)
            
            return true
          } catch (error) {
            console.error('Network retry recovery failed:', error)
            return false
          }
        }
      },

      // Chrome extension context recovery
      {
        name: 'context_recovery',
        description: 'Recover from Chrome extension context invalidation',
        canRecover: (job) => {
          return Boolean(job.state === 'failed' && 
                 job.error?.message?.includes('Extension context invalidated'))
        },
        recover: async (job, _service) => {
          try {
            // These jobs need to be handled after context restoration
            await this.storage.updateAsyncJob(job.id, {
              state: 'queued',
              attempts: 0, // Reset attempts for context issues
              lastUpdateAt: Date.now(),
              error: undefined,
              progress: {
                stage: 'context_recovery',
                message: 'Recovering from extension context invalidation'
              }
            })
            return true
          } catch (error) {
            console.error('Context recovery failed:', error)
            return false
          }
        }
      },

      // Execution ID recovery
      {
        name: 'execution_tracking_recovery',
        description: 'Attempt to find lost execution IDs',
        canRecover: (job) => {
          return Boolean(job.state === 'completed' && 
                 !job.executionId &&
                 job.workflowRef?.id)
        },
        recover: async (job, _service) => {
          try {
            // Try to find the execution by time matching
            await _service.executionTracking.startTracking(
              job.id, 
              job.serverId, 
              undefined,
              { matchTimeWindow: 60000 }
            )
            return true
          } catch (error) {
            console.error('Execution tracking recovery failed:', error)
            return false
          }
        }
      },

      // Timeout recovery
      {
        name: 'timeout_recovery',
        description: 'Handle jobs that timed out',
        canRecover: (job) => {
          return job.state === 'failed' && 
                 job.error?.code === 'TIMEOUT' &&
                 (job.attempts || 0) < 2
        },
        recover: async (job, _service) => {
          try {
            // Increase timeout for retry
            const newTimeout = (job.stallThreshold || 300000) * 1.5
            
            await this.storage.updateAsyncJob(job.id, {
              state: 'queued',
              attempts: (job.attempts || 0) + 1,
              stallThreshold: newTimeout,
              lastUpdateAt: Date.now(),
              error: undefined,
              progress: {
                stage: 'retrying',
                message: `Retrying with extended timeout (${Math.round(newTimeout / 1000)}s)`
              }
            })
            return true
          } catch (error) {
            console.error('Timeout recovery failed:', error)
            return false
          }
        }
      }
    ]
  }

  /**
   * Handle service worker restart detection and recovery
   */
  private async handleServiceWorkerRestart(): Promise<void> {
    try {
      // Check if we're recovering from a restart
      const lastShutdown = await this.getLastShutdownTime()
      const restartGap = this.SW_START_TIME - lastShutdown
      
      if (restartGap > 1000 && restartGap < 300000) { // 1s to 5min gap indicates restart
        console.log('Service worker restart detected, initiating recovery...')
        this.isRecovering = true
        await this.recoverFromRestart()
        this.isRecovering = false
      }

      // Record this startup time
      await this.recordStartupTime()
    } catch (error) {
      console.error('Service worker restart recovery failed:', error)
      this.isRecovering = false
    }
  }

  /**
   * Recover jobs after service worker restart
   */
  private async recoverFromRestart(): Promise<void> {
    try {
      const jobs = await this.storage.getAsyncJobs() as EnhancedAsyncJob[]
      
      // Find jobs that were running when SW restarted
      const activeJobs = jobs.filter(job => 
        ['dispatching', 'running'].includes(job.state) ||
        (job.state === 'queued' && Date.now() - job.lastUpdateAt > 60000)
      )

      console.log(`Recovering ${activeJobs.length} jobs after restart`)

      for (const job of activeJobs) {
        await this.attemptRecovery(job.id, 'service_worker_restart')
      }

      // Restart services
      await this.restartServices()
    } catch (error) {
      console.error('Job recovery after restart failed:', error)
    }
  }

  /**
   * Restart critical services after recovery
   */
  private async restartServices(): Promise<void> {
    try {
      // Restart stall detection
      this.stallDetection.stopMonitoring()
      // Note: StallDetectionService would need a start method
      
      // Clear execution tracking cache
      this.executionTracking.clearCache()
      
      // Clear any stale polling
      this.executionTracking.stopAllPolling()
      
      console.log('Services restarted after recovery')
    } catch (error) {
      console.error('Service restart failed:', error)
    }
  }

  /**
   * Start automated health monitoring and recovery
   */
  private startHealthMonitoring(): void {
    // Health checks every 2 minutes
    this.healthCheckInterval = window.setInterval(() => {
      this.performHealthCheck()
    }, 120000)

    // Recovery attempts every 30 seconds
    this.recoveryInterval = window.setInterval(() => {
      if (!this.isRecovering) {
        this.performAutomaticRecovery()
      }
    }, 30000)
  }

  /**
   * Perform comprehensive system health check
   */
  private async performHealthCheck(): Promise<void> {
    try {
      const health: RecoveryStatistics['systemHealth'] = {
        jobQueue: await this.checkJobQueueHealth(),
        stallDetection: await this.checkStallDetectionHealth(),
        executionTracking: await this.checkExecutionTrackingHealth(),
        storage: await this.checkStorageHealth(),
        chromeApis: await this.checkChromeApisHealth()
      }

      this.lastHealthCheck = health

      // Alert on unhealthy components
      const unhealthyComponents = Object.entries(health)
        .filter(([, check]) => check.status === 'unhealthy')
        .map(([name]) => name)

      if (unhealthyComponents.length > 0) {
        console.warn('Unhealthy components detected:', unhealthyComponents)
        await this.handleUnhealthyComponents(unhealthyComponents)
      }
    } catch (error) {
      console.error('Health check failed:', error)
    }
  }

  /**
   * Check job queue health
   */
  private async checkJobQueueHealth(): Promise<HealthCheck> {
    try {
      const activeJobs = await this.jobQueue.getActiveJobs()
      const stalledJobs = activeJobs.filter(job => job.state === 'stalled')
      const oldJobs = activeJobs.filter(job => 
        Date.now() - job.lastUpdateAt > 600000 // 10 minutes
      )

      const stalledRatio = activeJobs.length > 0 ? stalledJobs.length / activeJobs.length : 0
      
      let status: HealthCheck['status'] = 'healthy'
      let message = `${activeJobs.length} active jobs`

      if (stalledRatio > 0.5) {
        status = 'unhealthy'
        message = `High stall rate: ${stalledJobs.length}/${activeJobs.length} jobs stalled`
      } else if (oldJobs.length > 0 || stalledRatio > 0.2) {
        status = 'degraded'
        message = `${stalledJobs.length} stalled, ${oldJobs.length} old jobs`
      }

      return {
        component: 'jobQueue',
        status,
        message,
        timestamp: Date.now(),
        metrics: {
          activeJobs: activeJobs.length,
          stalledJobs: stalledJobs.length,
          oldJobs: oldJobs.length,
          stalledRatio
        }
      }
    } catch (error) {
      return {
        component: 'jobQueue',
        status: 'unhealthy',
        message: `Health check failed: ${error}`,
        timestamp: Date.now()
      }
    }
  }

  /**
   * Check stall detection health
   */
  private async checkStallDetectionHealth(): Promise<HealthCheck> {
    try {
      const stats = await this.stallDetection.getStallStatistics()
      
      let status: HealthCheck['status'] = 'healthy'
      let message = `${stats.currentStalled} currently stalled`

      if (stats.currentStalled > 5) {
        status = 'unhealthy'
        message = `Too many stalled jobs: ${stats.currentStalled}`
      } else if (stats.recoveryRate < 0.5 && stats.totalStalled > 0) {
        status = 'degraded'
        message = `Low recovery rate: ${Math.round(stats.recoveryRate * 100)}%`
      }

      return {
        component: 'stallDetection',
        status,
        message,
        timestamp: Date.now(),
        metrics: {
          currentStalled: stats.currentStalled,
          totalStalled: stats.totalStalled,
          recoveryRate: stats.recoveryRate,
          averageStallDuration: stats.averageStallDuration
        }
      }
    } catch (error) {
      return {
        component: 'stallDetection',
        status: 'unhealthy',
        message: `Health check failed: ${error}`,
        timestamp: Date.now()
      }
    }
  }

  /**
   * Check execution tracking health
   */
  private async checkExecutionTrackingHealth(): Promise<HealthCheck> {
    // This would check active polling, cache size, etc.
    return {
      component: 'executionTracking',
      status: 'healthy',
      message: 'Execution tracking operational',
      timestamp: Date.now()
    }
  }

  /**
   * Check storage health
   */
  private async checkStorageHealth(): Promise<HealthCheck> {
    try {
      // Test storage operations
      const testKey = 'health_check_test'
      await chrome.storage.local.set({ [testKey]: Date.now() })
      const result = await chrome.storage.local.get(testKey)
      await chrome.storage.local.remove(testKey)

      if (!result[testKey]) {
        throw new Error('Storage test failed')
      }

      return {
        component: 'storage',
        status: 'healthy',
        message: 'Storage operations working',
        timestamp: Date.now()
      }
    } catch (error) {
      return {
        component: 'storage',
        status: 'unhealthy',
        message: `Storage failed: ${error}`,
        timestamp: Date.now()
      }
    }
  }

  /**
   * Check Chrome APIs health
   */
  private async checkChromeApisHealth(): Promise<HealthCheck> {
    try {
      const issues: string[] = []

      // Check if Chrome APIs are available
      if (typeof chrome === 'undefined') {
        issues.push('Chrome APIs not available')
      }

      if (!chrome.storage) {
        issues.push('Storage API missing')
      }

      if (!chrome.alarms) {
        issues.push('Alarms API missing')
      }

      if (!chrome.runtime) {
        issues.push('Runtime API missing')
      }

      const status: HealthCheck['status'] = issues.length === 0 ? 'healthy' : 'unhealthy'
      const message = issues.length === 0 ? 'Chrome APIs available' : issues.join(', ')

      return {
        component: 'chromeApis',
        status,
        message,
        timestamp: Date.now()
      }
    } catch (error) {
      return {
        component: 'chromeApis',
        status: 'unhealthy',
        message: `API check failed: ${error}`,
        timestamp: Date.now()
      }
    }
  }

  /**
   * Handle unhealthy system components
   */
  private async handleUnhealthyComponents(components: string[]): Promise<void> {
    console.warn('Handling unhealthy components:', components)

    for (const component of components) {
      switch (component) {
        case 'jobQueue':
          await this.recoverJobQueue()
          break
        case 'stallDetection':
          await this.recoverStallDetection()
          break
        case 'storage':
          await this.recoverStorage()
          break
        case 'chromeApis':
          console.error('Chrome APIs are unhealthy - may require extension restart')
          break
      }
    }
  }

  /**
   * Perform automatic recovery for failed/stalled jobs
   */
  private async performAutomaticRecovery(): Promise<void> {
    try {
      const jobs = await this.storage.getAsyncJobs() as EnhancedAsyncJob[]
      
      const recoverableJobs = jobs.filter(job =>
        ['failed', 'stalled'].includes(job.state) &&
        this.canAttemptRecovery(job)
      )

      for (const job of recoverableJobs) {
        await this.attemptRecovery(job.id)
      }
    } catch (error) {
      console.error('Automatic recovery failed:', error)
    }
  }

  /**
   * Check if job can be recovered
   */
  private canAttemptRecovery(job: EnhancedAsyncJob): boolean {
    // Don't recover if too many attempts
    if ((job.attempts || 0) >= 5) return false

    // Don't recover if failed recently (avoid recovery loops)
    const recentlyFailed = Date.now() - job.lastUpdateAt < 60000 // 1 minute
    if (recentlyFailed) return false

    // Check if any strategy can handle this job
    return this.recoveryStrategies.some(strategy => strategy.canRecover(job))
  }

  /**
   * Attempt to recover a specific job
   */
  async attemptRecovery(jobId: string, _trigger = 'automatic'): Promise<boolean> {
    const startTime = Date.now()
    
    try {
      const jobs = await this.storage.getAsyncJobs() as EnhancedAsyncJob[]
      const job = jobs.find(j => j.id === jobId)
      
      if (!job) {
        console.warn(`Recovery attempted for non-existent job: ${jobId}`)
        return false
      }

      // Find applicable recovery strategy
      const strategy = this.recoveryStrategies.find(s => s.canRecover(job))
      if (!strategy) {
        console.log(`No recovery strategy available for job ${jobId}`)
        return false
      }

      console.log(`Attempting recovery for job ${jobId} using strategy: ${strategy.name}`)

      // Attempt recovery
      const success = await strategy.recover(job, this)
      const duration = Date.now() - startTime

      // Record attempt
      const attempt: RecoveryAttempt = {
        jobId,
        strategy: strategy.name,
        attemptedAt: startTime,
        successful: success,
        duration,
        error: success ? undefined : 'Recovery strategy returned false'
      }

      this.recoveryAttempts.push(attempt)

      // Cleanup old attempts (keep last 100)
      if (this.recoveryAttempts.length > 100) {
        this.recoveryAttempts = this.recoveryAttempts.slice(-100)
      }

      if (success) {
        console.log(`Recovery successful for job ${jobId} in ${duration}ms`)
      } else {
        console.warn(`Recovery failed for job ${jobId}`)
      }

      return success
    } catch (error) {
      const duration = Date.now() - startTime
      
      console.error(`Recovery attempt failed for job ${jobId}:`, error)
      
      this.recoveryAttempts.push({
        jobId,
        strategy: 'unknown',
        attemptedAt: startTime,
        successful: false,
        duration,
        error: error instanceof Error ? error.message : 'Unknown error'
      })

      return false
    }
  }

  /**
   * Add custom recovery strategy
   */
  addRecoveryStrategy(strategy: RecoveryStrategy): void {
    this.recoveryStrategies.push(strategy)
  }

  /**
   * Get recovery statistics
   */
  async getRecoveryStatistics(): Promise<RecoveryStatistics> {
    const totalAttempts = this.recoveryAttempts.length
    const successfulAttempts = this.recoveryAttempts.filter(a => a.successful).length
    const failedAttempts = totalAttempts - successfulAttempts
    const recoveryRate = totalAttempts > 0 ? successfulAttempts / totalAttempts : 0

    const durations = this.recoveryAttempts
      .filter(a => a.successful)
      .map(a => a.duration)
    const averageRecoveryTime = durations.length > 0
      ? durations.reduce((sum, d) => sum + d, 0) / durations.length
      : 0

    // Find common failure patterns
    const errorCounts: Record<string, number> = {}
    const errorTimestamps: Record<string, number> = {}

    this.recoveryAttempts
      .filter(a => !a.successful && a.error)
      .forEach(a => {
        const error = a.error!
        errorCounts[error] = (errorCounts[error] || 0) + 1
        errorTimestamps[error] = Math.max(errorTimestamps[error] || 0, a.attemptedAt)
      })

    const commonFailurePatterns = Object.entries(errorCounts)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 5)
      .map(([pattern, count]) => ({
        pattern,
        count,
        lastSeen: errorTimestamps[pattern]
      }))

    return {
      totalRecoveryAttempts: totalAttempts,
      successfulRecoveries: successfulAttempts,
      failedRecoveries: failedAttempts,
      recoveryRate,
      averageRecoveryTime,
      commonFailurePatterns,
      systemHealth: this.lastHealthCheck || {} as any
    }
  }

  // Component recovery methods
  private async recoverJobQueue(): Promise<void> {
    console.log('Recovering job queue...')
    // Restart job processing if needed
  }

  private async recoverStallDetection(): Promise<void> {
    console.log('Recovering stall detection...')
    // Restart stall monitoring
  }

  private async recoverStorage(): Promise<void> {
    console.log('Recovering storage...')
    // Attempt storage repair/retry
  }

  // Utility methods
  private async getLastShutdownTime(): Promise<number> {
    const data = await chrome.storage.local.get('lastShutdownTime')
    return data.lastShutdownTime || 0
  }

  private async recordStartupTime(): Promise<void> {
    await chrome.storage.local.set({ 
      lastStartupTime: this.SW_START_TIME,
      lastShutdownTime: Date.now() // Will be updated on actual shutdown
    })
  }

  /**
   * Graceful shutdown
   */
  async shutdown(): Promise<void> {
    // Record shutdown time
    await chrome.storage.local.set({ lastShutdownTime: Date.now() })
    
    // Stop monitoring
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval)
    }
    
    if (this.recoveryInterval) {
      clearInterval(this.recoveryInterval)
    }

    // Stop related services
    this.stallDetection.stopMonitoring()
    this.executionTracking.stopAllPolling()
  }

  /**
   * Get service uptime
   */
  getUptime(): number {
    return Date.now() - this.SW_START_TIME
  }

  /**
   * Cleanup on destruction
   */
  destroy(): void {
    this.shutdown()
  }
}