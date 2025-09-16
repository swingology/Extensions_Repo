import { EnhancedAsyncJob } from './async-job-queue-service'
import { StorageManager } from '@/lib/storage'
import { ExtensionSettings } from '@/types'

export interface StallThresholds {
  /** Default stall threshold in milliseconds */
  default: number
  /** Workflow-specific thresholds */
  workflowOverrides: Record<string, number>
  /** Server-specific thresholds */
  serverOverrides: Record<string, number>
  /** Multiplier for p95 response time calculation */
  p95Multiplier: number
}

export interface StallAlert {
  jobId: string
  workflowId?: string
  serverId: string
  stalledAt: number
  lastHeartbeat: number
  threshold: number
  severity: 'warning' | 'critical'
  message: string
  n8nExecutionUrl?: string
}

export interface StallStatistics {
  totalStalled: number
  currentStalled: number
  averageStallDuration: number
  stallsByServer: Record<string, number>
  stallsByWorkflow: Record<string, number>
  recoveryRate: number
}

export class StallDetectionService {
  private storage: StorageManager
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
  private thresholds: StallThresholds = {
    default: 30000,
    workflowOverrides: {},
    serverOverrides: {},
    p95Multiplier: 2
  }
  private alertCallbacks = new Set<(alert: StallAlert) => void>()
  private monitoringInterval?: number
  private p95Cache = new Map<string, { value: number, updatedAt: number }>()

  constructor() {
    this.storage = StorageManager.getInstance()
    this.initialize()
  }

  private async initialize(): Promise<void> {
    await this.loadSettings()
    await this.loadThresholds()
    this.startMonitoring()
  }

  private async loadSettings(): Promise<void> {
    this.settings = await this.storage.getSettings()
  }

  private async loadThresholds(): Promise<void> {
    const data = await chrome.storage.local.get('stallThresholds')
    this.thresholds = data.stallThresholds || {
      default: this.settings.stallThresholdMinutes * 60 * 1000,
      workflowOverrides: {},
      serverOverrides: {},
      p95Multiplier: 2.0
    }
  }

  private async saveThresholds(): Promise<void> {
    await chrome.storage.local.set({ stallThresholds: this.thresholds })
  }

  /**
   * Start monitoring jobs for stalls
   */
  private startMonitoring(): void {
    // Check every 30 seconds
    this.monitoringInterval = window.setInterval(() => {
      this.checkForStalls()
    }, 30000)

    // Also run immediate check
    this.checkForStalls()
  }

  /**
   * Stop monitoring
   */
  stopMonitoring(): void {
    if (this.monitoringInterval) {
      clearInterval(this.monitoringInterval)
      this.monitoringInterval = undefined
    }
  }

  /**
   * Check all running jobs for potential stalls
   */
  private async checkForStalls(): Promise<void> {
    try {
      const jobs = await this.storage.getAsyncJobs()
      const runningJobs = jobs.filter(job => job.state === 'running') as EnhancedAsyncJob[]
      
      const now = Date.now()
      const alerts: StallAlert[] = []

      for (const job of runningJobs) {
        const threshold = await this.getStallThreshold(job)
        const lastActivity = job.lastHeartbeat || job.lastUpdateAt
        const stalledDuration = now - lastActivity

        if (stalledDuration > threshold) {
          // Job is stalled
          const alert = await this.createStallAlert(job, threshold, stalledDuration)
          alerts.push(alert)
          
          // Update job state to stalled
          await this.storage.updateAsyncJob(job.id, {
            state: 'stalled',
            lastUpdateAt: now,
            progress: {
              ...job.progress,
              stage: 'stalled',
              message: `No response for ${Math.round(stalledDuration / 1000)}s`
            }
          })
        }
      }

      // Send alerts
      for (const alert of alerts) {
        this.sendAlert(alert)
      }
    } catch (error) {
      console.error('Stall detection check failed:', error)
    }
  }

  /**
   * Get appropriate stall threshold for a job
   */
  private async getStallThreshold(job: EnhancedAsyncJob): Promise<number> {
    // Check for job-specific threshold
    if (job.stallThreshold) {
      return job.stallThreshold
    }

    // Check workflow-specific override
    if (job.workflowRef?.id && this.thresholds.workflowOverrides[job.workflowRef.id]) {
      return this.thresholds.workflowOverrides[job.workflowRef.id]
    }

    // Check server-specific override
    if (this.thresholds.serverOverrides[job.serverId]) {
      return this.thresholds.serverOverrides[job.serverId]
    }

    // Try to use p95 calculation
    const p95Threshold = await this.calculateP95Threshold(job)
    if (p95Threshold) {
      return p95Threshold
    }

    // Fall back to default
    return this.thresholds.default
  }

  /**
   * Calculate p95-based threshold for similar jobs
   */
  private async calculateP95Threshold(job: EnhancedAsyncJob): Promise<number | null> {
    const cacheKey = `${job.serverId}:${job.workflowRef?.id || 'manual'}`
    const cached = this.p95Cache.get(cacheKey)
    
    // Use cached value if less than 1 hour old
    if (cached && (Date.now() - cached.updatedAt) < 3600000) {
      return cached.value * this.thresholds.p95Multiplier
    }

    try {
      // Get completed jobs for the same workflow/server
      const jobs = await this.storage.getAsyncJobs()
      const similarJobs = jobs.filter(j => 
        j.serverId === job.serverId &&
        j.workflowRef?.id === job.workflowRef?.id &&
        j.state === 'completed' &&
        j.outcome?.duration
      )

      if (similarJobs.length < 5) {
        // Not enough data for p95 calculation
        return null
      }

      // Calculate p95 duration
      const durations = similarJobs
        .map(j => j.outcome!.duration!)
        .sort((a, b) => a - b)
      
      const p95Index = Math.floor(durations.length * 0.95)
      const p95Duration = durations[p95Index]
      
      // Cache the result
      this.p95Cache.set(cacheKey, {
        value: p95Duration,
        updatedAt: Date.now()
      })

      return p95Duration * this.thresholds.p95Multiplier
    } catch (error) {
      console.error('P95 calculation failed:', error)
      return null
    }
  }

  /**
   * Create a stall alert
   */
  private async createStallAlert(
    job: EnhancedAsyncJob,
    threshold: number,
    stalledDuration: number
  ): Promise<StallAlert> {
    const servers = await this.storage.getServers()
    const server = servers.find(s => s.id === job.serverId)
    
    let n8nExecutionUrl: string | undefined
    if (job.executionId && server) {
      n8nExecutionUrl = `${server.baseUrl}/executions/${job.executionId}`
    }

    const severity: 'warning' | 'critical' = stalledDuration > (threshold * 2) ? 'critical' : 'warning'
    
    return {
      jobId: job.id,
      workflowId: job.workflowRef?.id,
      serverId: job.serverId,
      stalledAt: Date.now(),
      lastHeartbeat: job.lastHeartbeat || job.lastUpdateAt,
      threshold,
      severity,
      message: `Job stalled for ${Math.round(stalledDuration / 1000)}s (threshold: ${Math.round(threshold / 1000)}s)`,
      n8nExecutionUrl
    }
  }

  /**
   * Send stall alert to registered callbacks
   */
  private sendAlert(alert: StallAlert): void {
    this.alertCallbacks.forEach(callback => {
      try {
        callback(alert)
      } catch (error) {
        console.error('Stall alert callback failed:', error)
      }
    })
  }

  /**
   * Register callback for stall alerts
   */
  onStallAlert(callback: (alert: StallAlert) => void): void {
    this.alertCallbacks.add(callback)
  }

  /**
   * Unregister stall alert callback
   */
  offStallAlert(callback: (alert: StallAlert) => void): void {
    this.alertCallbacks.delete(callback)
  }

  /**
   * Set workflow-specific stall threshold
   */
  async setWorkflowStallThreshold(workflowId: string, thresholdMs: number): Promise<void> {
    this.thresholds.workflowOverrides[workflowId] = thresholdMs
    await this.saveThresholds()
  }

  /**
   * Set server-specific stall threshold
   */
  async setServerStallThreshold(serverId: string, thresholdMs: number): Promise<void> {
    this.thresholds.serverOverrides[serverId] = thresholdMs
    await this.saveThresholds()
  }

  /**
   * Set default stall threshold
   */
  async setDefaultStallThreshold(thresholdMs: number): Promise<void> {
    this.thresholds.default = thresholdMs
    await this.saveThresholds()
    
    // Also update settings
    await this.storage.updateSettings({
      stallThresholdMinutes: Math.round(thresholdMs / 60000)
    })
  }

  /**
   * Set p95 multiplier
   */
  async setP95Multiplier(multiplier: number): Promise<void> {
    this.thresholds.p95Multiplier = Math.max(1.0, multiplier)
    await this.saveThresholds()
  }

  /**
   * Get current stall thresholds
   */
  getThresholds(): StallThresholds {
    return { ...this.thresholds }
  }

  /**
   * Get stall statistics
   */
  async getStallStatistics(): Promise<StallStatistics> {
    const jobs = await this.storage.getAsyncJobs() as EnhancedAsyncJob[]
    const now = Date.now()
    const oneHourAgo = now - 3600000

    const stalledJobs = jobs.filter(j => j.state === 'stalled')
    const recentStalledJobs = jobs.filter(j => 
      j.state === 'stalled' && j.lastUpdateAt > oneHourAgo
    )

    // Calculate recovery rate
    const recoveredJobs = jobs.filter(j => 
      j.state === 'completed' &&
      j.progress?.stage === 'stalled' // Previously stalled but recovered
    )
    const totalStallEvents = stalledJobs.length + recoveredJobs.length
    const recoveryRate = totalStallEvents > 0 ? recoveredJobs.length / totalStallEvents : 0

    // Group by server and workflow
    const stallsByServer: Record<string, number> = {}
    const stallsByWorkflow: Record<string, number> = {}

    recentStalledJobs.forEach(job => {
      stallsByServer[job.serverId] = (stallsByServer[job.serverId] || 0) + 1
      if (job.workflowRef?.id) {
        stallsByWorkflow[job.workflowRef.id] = (stallsByWorkflow[job.workflowRef.id] || 0) + 1
      }
    })

    // Calculate average stall duration
    const stallDurations = recentStalledJobs
      .map(job => now - (job.lastHeartbeat || job.lastUpdateAt))
      .filter(duration => duration > 0)
    
    const averageStallDuration = stallDurations.length > 0
      ? stallDurations.reduce((sum, duration) => sum + duration, 0) / stallDurations.length
      : 0

    return {
      totalStalled: stalledJobs.length,
      currentStalled: recentStalledJobs.length,
      averageStallDuration,
      stallsByServer,
      stallsByWorkflow,
      recoveryRate
    }
  }

  /**
   * Attempt to recover stalled jobs
   */
  async attemptStallRecovery(jobId: string): Promise<boolean> {
    try {
      const jobs = await this.storage.getAsyncJobs()
      const job = jobs.find(j => j.id === jobId) as EnhancedAsyncJob | undefined
      
      if (!job || job.state !== 'stalled') {
        return false
      }

      // Reset job to queued state for retry
      await this.storage.updateAsyncJob(jobId, {
        state: 'queued',
        attempts: job.attempts || 0,
        lastUpdateAt: Date.now(),
        lastHeartbeat: Date.now(),
        progress: {
          stage: 'recovering',
          message: 'Attempting recovery from stalled state'
        }
      })

      return true
    } catch (error) {
      console.error('Stall recovery failed:', error)
      return false
    }
  }

  /**
   * Mark job as manually resolved
   */
  async resolveStall(jobId: string, resolution: 'completed' | 'failed'): Promise<void> {
    await this.storage.updateAsyncJob(jobId, {
      state: resolution,
      lastUpdateAt: Date.now(),
      progress: {
        stage: resolution,
        percentage: 100,
        message: `Manually resolved as ${resolution}`
      }
    })
  }

  /**
   * Clear p95 cache
   */
  clearP95Cache(): void {
    this.p95Cache.clear()
  }

  /**
   * Cleanup on destruction
   */
  destroy(): void {
    this.stopMonitoring()
    this.alertCallbacks.clear()
    this.p95Cache.clear()
  }
}