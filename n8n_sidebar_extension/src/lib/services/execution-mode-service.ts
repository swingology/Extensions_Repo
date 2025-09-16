import { StorageManager } from '@/lib/storage'
import { ExtensionSettings } from '@/types'

export type ExecutionMode = 'foreground' | 'background'

export interface ExecutionModeSettings {
  globalMode: ExecutionMode
  workflowOverrides: Record<string, ExecutionMode>
}

export interface ExecutionContext {
  workflowId?: string
  serverId: string
  userPreference?: ExecutionMode
}

export class ExecutionModeService {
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

  constructor() {
    this.storage = StorageManager.getInstance()
    this.loadSettings()
  }

  private async loadSettings(): Promise<void> {
    this.settings = await this.storage.getSettings()
  }

  /**
   * Get the effective execution mode for a given context
   */
  async getExecutionMode(context: ExecutionContext): Promise<ExecutionMode> {
    await this.loadSettings()
    
    // Priority order:
    // 1. User preference (from run dialog)
    // 2. Workflow-specific override
    // 3. Global setting
    // 4. Default fallback

    if (context.userPreference) {
      return context.userPreference
    }

    if (context.workflowId) {
      const overrides = await this.getWorkflowOverrides()
      if (overrides[context.workflowId]) {
        return overrides[context.workflowId]
      }
    }

    return this.settings.asyncExecutionMode || 'background'
  }

  /**
   * Set global execution mode
   */
  async setGlobalExecutionMode(mode: ExecutionMode): Promise<void> {
    await this.storage.updateSettings({
      asyncExecutionMode: mode
    })
    await this.loadSettings()
  }

  /**
   * Set workflow-specific execution mode override
   */
  async setWorkflowExecutionMode(workflowId: string, mode: ExecutionMode | null): Promise<void> {
    const overrides = await this.getWorkflowOverrides()
    
    if (mode === null) {
      delete overrides[workflowId]
    } else {
      overrides[workflowId] = mode
    }

    await this.saveWorkflowOverrides(overrides)
  }

  /**
   * Get all workflow-specific overrides
   */
  async getWorkflowOverrides(): Promise<Record<string, ExecutionMode>> {
    const data = await chrome.storage.local.get('workflowExecutionModes')
    return data.workflowExecutionModes || {}
  }

  /**
   * Save workflow overrides
   */
  private async saveWorkflowOverrides(overrides: Record<string, ExecutionMode>): Promise<void> {
    await chrome.storage.local.set({
      workflowExecutionModes: overrides
    })
  }

  /**
   * Get current global execution mode
   */
  async getGlobalExecutionMode(): Promise<ExecutionMode> {
    await this.loadSettings()
    return this.settings.asyncExecutionMode || 'background'
  }

  /**
   * Get execution mode display information
   */
  getExecutionModeInfo(mode: ExecutionMode): {
    label: string
    description: string
    icon: string
    badge?: string
  } {
    switch (mode) {
      case 'foreground':
        return {
          label: 'Foreground',
          description: 'Panel waits for completion. Immediate feedback but blocks UI.',
          icon: 'monitor',
          badge: 'Wait'
        }
      case 'background':
        return {
          label: 'Background',
          description: 'Runs in service worker. Non-blocking but requires progress tracking.',
          icon: 'cloud',
          badge: 'Async'
        }
      default:
        return {
          label: 'Unknown',
          description: 'Unknown execution mode',
          icon: 'help-circle'
        }
    }
  }

  /**
   * Check if foreground execution is appropriate
   */
  shouldRecommendForeground(context: {
    estimatedDuration?: number
    complexity?: 'simple' | 'complex'
    userPreference?: ExecutionMode
  }): boolean {
    // Recommend foreground for simple, quick operations
    if (context.userPreference) {
      return context.userPreference === 'foreground'
    }

    if (context.complexity === 'simple') {
      return true
    }

    if (context.estimatedDuration && context.estimatedDuration < 10000) {
      return true
    }

    return false
  }

  /**
   * Get execution statistics for mode optimization
   */
  async getExecutionStats(): Promise<{
    foregroundCount: number
    backgroundCount: number
    averageForegroundDuration: number
    averageBackgroundDuration: number
  }> {
    const jobs = await this.storage.getAsyncJobs()
    
    const foregroundJobs = jobs.filter(j => 
      (j as any).executionMode === 'foreground' && 
      j.state === 'completed'
    )
    
    const backgroundJobs = jobs.filter(j => 
      (j as any).executionMode === 'background' && 
      j.state === 'completed'
    )

    const avgDuration = (jobs: any[]) => {
      if (jobs.length === 0) return 0
      const total = jobs.reduce((sum, job) => sum + (job.outcome?.duration || 0), 0)
      return Math.round(total / jobs.length)
    }

    return {
      foregroundCount: foregroundJobs.length,
      backgroundCount: backgroundJobs.length,
      averageForegroundDuration: avgDuration(foregroundJobs),
      averageBackgroundDuration: avgDuration(backgroundJobs)
    }
  }

  /**
   * Handle mode switching during execution
   */
  async switchExecutionMode(
    jobId: string, 
    newMode: ExecutionMode
  ): Promise<boolean> {
    // This is complex - we can only switch modes for queued jobs
    const jobs = await this.storage.getAsyncJobs()
    const job = jobs.find(j => j.id === jobId)
    
    if (!job || job.state !== 'queued') {
      return false
    }

    await this.storage.updateAsyncJob(jobId, {
      executionMode: newMode
    } as any)

    return true
  }

  /**
   * Get recommended mode based on historical data
   */
  async getRecommendedMode(context: ExecutionContext): Promise<{
    mode: ExecutionMode
    confidence: number
    reason: string
  }> {
    const stats = await this.getExecutionStats()
    const currentMode = await this.getExecutionMode(context)

    // Simple heuristics for now
    if (stats.averageForegroundDuration < 5000) {
      return {
        mode: 'foreground',
        confidence: 0.8,
        reason: 'Fast average execution time suggests foreground mode'
      }
    }

    if (stats.backgroundCount > stats.foregroundCount * 2) {
      return {
        mode: 'background',
        confidence: 0.7,
        reason: 'Most executions use background mode successfully'
      }
    }

    return {
      mode: currentMode,
      confidence: 0.5,
      reason: 'Using current default mode'
    }
  }
}