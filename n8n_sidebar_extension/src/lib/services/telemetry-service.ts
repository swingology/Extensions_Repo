import { TelemetryEvent, TelemetryConfig, ExtensionSettings } from '@/types'
import { PIIRedactionService } from './pii-redaction-service'
import { AuditService } from './audit-service'

export class TelemetryService {
  private static instance: TelemetryService
  private piiService: PIIRedactionService
  private auditService: AuditService
  private eventQueue: TelemetryEvent[] = []
  private sessionId: string
  private flushInterval: number | null = null
  
  static getInstance(): TelemetryService {
    if (!TelemetryService.instance) {
      TelemetryService.instance = new TelemetryService()
    }
    return TelemetryService.instance
  }

  constructor() {
    this.piiService = PIIRedactionService.getInstance()
    this.auditService = AuditService.getInstance()
    this.sessionId = crypto.randomUUID()
    
    this.startFlushInterval()
  }

  private async getConfig(): Promise<TelemetryConfig> {
    const { settings }: { settings?: ExtensionSettings } = await chrome.storage.local.get('settings')
    
    return {
      enabled: settings?.telemetryEnabled ?? false,
      batchSize: 50,
      flushInterval: 30000 // 30 seconds
    }
  }

  async trackEvent(event: string, data: Record<string, any> = {}): Promise<void> {
    const config = await this.getConfig()
    if (!config.enabled) return

    // Redact PII from event data
    const sanitizedData = this.piiService.redactObject(data, {
      deepRedact: true,
      preserveType: true
    })

    const telemetryEvent: TelemetryEvent = {
      event,
      timestamp: Date.now(),
      data: sanitizedData,
      sessionId: this.sessionId
    }

    this.eventQueue.push(telemetryEvent)

    // Auto-flush if queue is full
    if (this.eventQueue.length >= config.batchSize) {
      await this.flush()
    }

    // Audit log for telemetry events
    await this.auditService.logDataEvent('telemetry_tracked', {
      event,
      sanitized: true,
      queueSize: this.eventQueue.length
    })
  }

  // Core extension events
  async trackServerAdded(serverId: string, serverType: string): Promise<void> {
    await this.trackEvent('server_added', {
      serverId: serverId.substring(0, 8) + '...',
      serverType,
      timestamp: Date.now()
    })
  }

  async trackWorkflowLoaded(workflowId: string, serverId: string): Promise<void> {
    await this.trackEvent('workflow_loaded', {
      workflowId: workflowId.substring(0, 8) + '...',
      serverId: serverId.substring(0, 8) + '...',
      timestamp: Date.now()
    })
  }

  async trackWebhookExecute(
    workflowId: string, 
    serverId: string, 
    success: boolean, 
    latencyMs: number
  ): Promise<void> {
    await this.trackEvent('webhook_execute', {
      workflowId: workflowId.substring(0, 8) + '...',
      serverId: serverId.substring(0, 8) + '...',
      success,
      latencyMs: Math.round(latencyMs),
      timestamp: Date.now()
    })
  }

  async trackWebhookFail(
    workflowId: string,
    serverId: string,
    statusCode: number,
    errorType: string
  ): Promise<void> {
    await this.trackEvent('webhook_fail', {
      workflowId: workflowId.substring(0, 8) + '...',
      serverId: serverId.substring(0, 8) + '...',
      statusCode,
      errorType,
      timestamp: Date.now()
    })
  }

  async trackJobStateChange(
    jobId: string,
    fromState: string,
    toState: string,
    duration?: number
  ): Promise<void> {
    await this.trackEvent('job_state_change', {
      jobId: jobId.substring(0, 8) + '...',
      fromState,
      toState,
      duration: duration ? Math.round(duration) : undefined,
      timestamp: Date.now()
    })
  }

  async trackStalledJob(
    jobId: string,
    serverId: string,
    stalledDurationMs: number
  ): Promise<void> {
    await this.trackEvent('stalled_job', {
      jobId: jobId.substring(0, 8) + '...',
      serverId: serverId.substring(0, 8) + '...',
      stalledDurationMs: Math.round(stalledDurationMs),
      timestamp: Date.now()
    })
  }

  // Chat builder specific events
  async trackChatMessage(
    conversationId: string,
    provider: 'openai' | 'anthropic',
    model: string,
    messageLength: number,
    responseTime: number
  ): Promise<void> {
    await this.trackEvent('chat_message', {
      conversationId: conversationId.substring(0, 8) + '...',
      provider,
      model,
      messageLength,
      responseTime: Math.round(responseTime),
      timestamp: Date.now()
    })
  }

  async trackWorkflowGenerated(
    conversationId: string,
    nodeCount: number,
    complexity: 'low' | 'medium' | 'high',
    generationTime: number
  ): Promise<void> {
    await this.trackEvent('workflow_generated', {
      conversationId: conversationId.substring(0, 8) + '...',
      nodeCount,
      complexity,
      generationTime: Math.round(generationTime),
      timestamp: Date.now()
    })
  }

  async trackWorkflowValidated(
    workflowId: string,
    valid: boolean,
    errorCount: number,
    warningCount: number
  ): Promise<void> {
    await this.trackEvent('workflow_validated', {
      workflowId: workflowId.substring(0, 8) + '...',
      valid,
      errorCount,
      warningCount,
      timestamp: Date.now()
    })
  }

  async trackWorkflowUploaded(
    workflowId: string,
    serverId: string,
    success: boolean,
    uploadTime: number
  ): Promise<void> {
    await this.trackEvent('workflow_uploaded', {
      workflowId: workflowId.substring(0, 8) + '...',
      serverId: serverId.substring(0, 8) + '...',
      success,
      uploadTime: Math.round(uploadTime),
      timestamp: Date.now()
    })
  }

  // Performance and error tracking
  async trackPerformanceMetric(
    operation: string,
    duration: number,
    metadata?: Record<string, any>
  ): Promise<void> {
    await this.trackEvent('performance_metric', {
      operation,
      duration: Math.round(duration),
      metadata: metadata ? this.piiService.redactObject(metadata) : undefined,
      timestamp: Date.now()
    })
  }

  async trackError(
    errorType: string,
    errorMessage: string,
    context?: Record<string, any>
  ): Promise<void> {
    const sanitizedMessage = this.piiService.redactText(errorMessage).redactedText
    const sanitizedContext = context ? this.piiService.redactObject(context) : undefined

    await this.trackEvent('error_occurred', {
      errorType,
      errorMessage: sanitizedMessage,
      context: sanitizedContext,
      timestamp: Date.now()
    })
  }

  // Feature usage tracking
  async trackFeatureUsage(
    feature: string,
    action: string,
    metadata?: Record<string, any>
  ): Promise<void> {
    await this.trackEvent('feature_usage', {
      feature,
      action,
      metadata: metadata ? this.piiService.redactObject(metadata) : undefined,
      timestamp: Date.now()
    })
  }

  private startFlushInterval(): void {
    this.flushInterval = setInterval(async () => {
      await this.flush()
    }, 30000) // Flush every 30 seconds
  }

  private stopFlushInterval(): void {
    if (this.flushInterval) {
      clearInterval(this.flushInterval)
      this.flushInterval = null
    }
  }

  async flush(): Promise<void> {
    if (this.eventQueue.length === 0) return

    const config = await this.getConfig()
    if (!config.enabled) {
      this.eventQueue = [] // Clear queue if disabled
      return
    }

    const eventsToSend = [...this.eventQueue]
    this.eventQueue = []

    try {
      // Store locally for now (could be sent to analytics endpoint in the future)
      await this.storeEvents(eventsToSend)
      
      await this.auditService.logDataEvent('telemetry_flushed', {
        eventCount: eventsToSend.length,
        timestamp: Date.now()
      })

    } catch (error) {
      // If flush fails, add events back to queue
      this.eventQueue.unshift(...eventsToSend)
      
      await this.auditService.logSecurityEvent('telemetry_flush_failed', {
        error: error instanceof Error ? error.message : String(error),
        eventCount: eventsToSend.length
      }, 'warning')
    }
  }

  private async storeEvents(events: TelemetryEvent[]): Promise<void> {
    const { telemetryData = [] } = await chrome.storage.local.get('telemetryData')
    
    // Keep only recent events (last 1000)
    const updatedData = [...telemetryData, ...events].slice(-1000)
    
    await chrome.storage.local.set({ telemetryData: updatedData })
  }

  async getStoredEvents(
    startTime?: number,
    endTime?: number,
    eventType?: string
  ): Promise<TelemetryEvent[]> {
    const { telemetryData = [] } = await chrome.storage.local.get('telemetryData')
    
    let filteredEvents = telemetryData as TelemetryEvent[]
    
    if (startTime) {
      filteredEvents = filteredEvents.filter(e => e.timestamp >= startTime)
    }
    
    if (endTime) {
      filteredEvents = filteredEvents.filter(e => e.timestamp <= endTime)
    }
    
    if (eventType) {
      filteredEvents = filteredEvents.filter(e => e.event === eventType)
    }
    
    return filteredEvents
  }

  async getAnalytics(timeRange: 'hour' | 'day' | 'week' | 'month' = 'day'): Promise<{
    totalEvents: number
    eventsByType: Record<string, number>
    timeSeriesData: Array<{ timestamp: number; count: number }>
    topEvents: Array<{ event: string; count: number }>
  }> {
    const now = Date.now()
    const timeRanges = {
      hour: 60 * 60 * 1000,
      day: 24 * 60 * 60 * 1000,
      week: 7 * 24 * 60 * 60 * 1000,
      month: 30 * 24 * 60 * 60 * 1000
    }
    
    const startTime = now - timeRanges[timeRange]
    const events = await this.getStoredEvents(startTime)
    
    const eventsByType: Record<string, number> = {}
    events.forEach(event => {
      eventsByType[event.event] = (eventsByType[event.event] || 0) + 1
    })
    
    // Create time series data (hourly buckets)
    const bucketSize = Math.max(timeRanges[timeRange] / 24, 60 * 60 * 1000) // At least 1 hour buckets
    const timeSeriesData: Array<{ timestamp: number; count: number }> = []
    
    for (let time = startTime; time < now; time += bucketSize) {
      const bucketEvents = events.filter(e => 
        e.timestamp >= time && e.timestamp < time + bucketSize
      )
      timeSeriesData.push({
        timestamp: time,
        count: bucketEvents.length
      })
    }
    
    const topEvents = Object.entries(eventsByType)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([event, count]) => ({ event, count }))
    
    return {
      totalEvents: events.length,
      eventsByType,
      timeSeriesData,
      topEvents
    }
  }

  async clearStoredEvents(): Promise<void> {
    await chrome.storage.local.remove('telemetryData')
    
    await this.auditService.logDataEvent('telemetry_cleared', {
      timestamp: Date.now()
    })
  }

  async exportTelemetryData(): Promise<string> {
    const events = await this.getStoredEvents()
    const analytics = await this.getAnalytics('month')
    
    const exportData = {
      metadata: {
        exportTime: Date.now(),
        sessionId: this.sessionId,
        eventCount: events.length
      },
      analytics,
      events: events.slice(-500) // Export last 500 events
    }
    
    return JSON.stringify(exportData, null, 2)
  }

  // Enable/disable telemetry
  async setTelemetryEnabled(enabled: boolean): Promise<void> {
    const { settings = {} } = await chrome.storage.local.get('settings')
    settings.telemetryEnabled = enabled
    
    await chrome.storage.local.set({ settings })
    
    if (!enabled) {
      // Clear queue if disabled
      this.eventQueue = []
      await this.auditService.logDataEvent('telemetry_disabled', { timestamp: Date.now() })
    } else {
      await this.auditService.logDataEvent('telemetry_enabled', { timestamp: Date.now() })
    }
  }

  async isTelemetryEnabled(): Promise<boolean> {
    const config = await this.getConfig()
    return config.enabled
  }

  destroy(): void {
    this.stopFlushInterval()
    this.flush() // Final flush
  }
}