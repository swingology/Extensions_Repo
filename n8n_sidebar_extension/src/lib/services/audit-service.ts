import { PIIRedactionService } from './pii-redaction-service'

export interface AuditEvent {
  id: string
  timestamp: number
  event: string
  category: 'security' | 'data' | 'network' | 'user' | 'system'
  severity: 'info' | 'warning' | 'error' | 'critical'
  details: Record<string, any>
  userId?: string
  sessionId?: string
  userAgent?: string
  source: string
}

export interface AuditQuery {
  category?: string
  severity?: string
  startTime?: number
  endTime?: number
  limit?: number
  offset?: number
  search?: string
}

export class AuditService {
  private static instance: AuditService
  private piiRedactionService: PIIRedactionService
  private readonly maxLogSize = 10000
  private readonly retentionDays = 90

  static getInstance(): AuditService {
    if (!AuditService.instance) {
      AuditService.instance = new AuditService()
    }
    return AuditService.instance
  }

  constructor() {
    this.piiRedactionService = PIIRedactionService.getInstance()
  }

  async logEvent(
    event: string,
    category: AuditEvent['category'],
    severity: AuditEvent['severity'],
    details: Record<string, any> = {},
    source: string = 'extension'
  ): Promise<void> {
    try {
      const auditEvent: AuditEvent = {
        id: crypto.randomUUID(),
        timestamp: Date.now(),
        event,
        category,
        severity,
        details: this.sanitizeDetails(details),
        sessionId: await this.getSessionId(),
        userAgent: navigator.userAgent,
        source
      }

      await this.storeEvent(auditEvent)
      
      if (severity === 'error' || severity === 'critical') {
        console.error('[AUDIT]', auditEvent)
      } else {
        console.log('[AUDIT]', auditEvent)
      }

      await this.cleanupOldEvents()
    } catch (error) {
      console.error('Failed to log audit event:', error)
    }
  }

  async logSecurityEvent(
    event: string,
    details: Record<string, any> = {},
    severity: AuditEvent['severity'] = 'warning'
  ): Promise<void> {
    return this.logEvent(event, 'security', severity, details)
  }

  async logDataEvent(
    event: string,
    details: Record<string, any> = {},
    severity: AuditEvent['severity'] = 'info'
  ): Promise<void> {
    return this.logEvent(event, 'data', severity, details)
  }

  async logNetworkEvent(
    event: string,
    details: Record<string, any> = {},
    severity: AuditEvent['severity'] = 'info'
  ): Promise<void> {
    return this.logEvent(event, 'network', severity, details)
  }

  async logUserEvent(
    event: string,
    details: Record<string, any> = {},
    severity: AuditEvent['severity'] = 'info'
  ): Promise<void> {
    return this.logEvent(event, 'user', severity, details)
  }

  async queryEvents(query: AuditQuery = {}): Promise<{
    events: AuditEvent[]
    total: number
    hasMore: boolean
  }> {
    try {
      const { auditLog = [] } = await chrome.storage.local.get('auditLog')
      let filteredEvents = auditLog as AuditEvent[]

      if (query.category) {
        filteredEvents = filteredEvents.filter(e => e.category === query.category)
      }

      if (query.severity) {
        filteredEvents = filteredEvents.filter(e => e.severity === query.severity)
      }

      if (query.startTime) {
        filteredEvents = filteredEvents.filter(e => e.timestamp >= query.startTime!)
      }

      if (query.endTime) {
        filteredEvents = filteredEvents.filter(e => e.timestamp <= query.endTime!)
      }

      if (query.search) {
        const searchLower = query.search.toLowerCase()
        filteredEvents = filteredEvents.filter(e => 
          e.event.toLowerCase().includes(searchLower) ||
          JSON.stringify(e.details).toLowerCase().includes(searchLower)
        )
      }

      filteredEvents.sort((a, b) => b.timestamp - a.timestamp)

      const offset = query.offset || 0
      const limit = query.limit || 100
      const events = filteredEvents.slice(offset, offset + limit)

      return {
        events,
        total: filteredEvents.length,
        hasMore: offset + limit < filteredEvents.length
      }
    } catch (error) {
      console.error('Failed to query audit events:', error)
      return { events: [], total: 0, hasMore: false }
    }
  }

  async exportAuditLog(
    query: AuditQuery = {},
    format: 'json' | 'csv' = 'json'
  ): Promise<string> {
    const result = await this.queryEvents({ ...query, limit: undefined })
    
    if (format === 'csv') {
      return this.convertToCSV(result.events)
    }

    return JSON.stringify({
      exported_at: new Date().toISOString(),
      total_events: result.total,
      events: result.events
    }, null, 2)
  }

  async getAuditStatistics(days: number = 7): Promise<{
    totalEvents: number
    eventsByCategory: Record<string, number>
    eventsBySeverity: Record<string, number>
    recentActivity: Array<{ date: string; count: number }>
    topEvents: Array<{ event: string; count: number }>
  }> {
    try {
      const cutoffTime = Date.now() - (days * 24 * 60 * 60 * 1000)
      const result = await this.queryEvents({ 
        startTime: cutoffTime,
        limit: undefined 
      })

      const events = result.events
      const eventsByCategory: Record<string, number> = {}
      const eventsBySeverity: Record<string, number> = {}
      const eventCounts: Record<string, number> = {}
      const dailyActivity: Record<string, number> = {}

      for (const event of events) {
        eventsByCategory[event.category] = (eventsByCategory[event.category] || 0) + 1
        eventsBySeverity[event.severity] = (eventsBySeverity[event.severity] || 0) + 1
        eventCounts[event.event] = (eventCounts[event.event] || 0) + 1

        const dateKey = new Date(event.timestamp).toISOString().split('T')[0]
        dailyActivity[dateKey] = (dailyActivity[dateKey] || 0) + 1
      }

      const topEvents = Object.entries(eventCounts)
        .sort(([,a], [,b]) => b - a)
        .slice(0, 10)
        .map(([event, count]) => ({ event, count }))

      const recentActivity = Object.entries(dailyActivity)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, count]) => ({ date, count }))

      return {
        totalEvents: events.length,
        eventsByCategory,
        eventsBySeverity,
        recentActivity,
        topEvents
      }
    } catch (error) {
      console.error('Failed to get audit statistics:', error)
      return {
        totalEvents: 0,
        eventsByCategory: {},
        eventsBySeverity: {},
        recentActivity: [],
        topEvents: []
      }
    }
  }

  async clearAuditLog(olderThan?: number): Promise<number> {
    try {
      const { auditLog = [] } = await chrome.storage.local.get('auditLog')
      let filteredLog = auditLog as AuditEvent[]

      if (olderThan) {
        const originalCount = filteredLog.length
        filteredLog = filteredLog.filter(event => event.timestamp >= olderThan)
        const removedCount = originalCount - filteredLog.length

        await chrome.storage.local.set({ auditLog: filteredLog })
        
        await this.logEvent(
          'audit_log_cleanup', 
          'system', 
          'info', 
          { removed_events: removedCount, remaining_events: filteredLog.length }
        )

        return removedCount
      } else {
        const removedCount = filteredLog.length
        await chrome.storage.local.set({ auditLog: [] })
        
        await this.logEvent(
          'audit_log_cleared', 
          'system', 
          'warning', 
          { removed_events: removedCount }
        )

        return removedCount
      }
    } catch (error) {
      console.error('Failed to clear audit log:', error)
      return 0
    }
  }

  private async storeEvent(event: AuditEvent): Promise<void> {
    const { auditLog = [] } = await chrome.storage.local.get('auditLog')
    const log = auditLog as AuditEvent[]
    
    log.push(event)
    
    if (log.length > this.maxLogSize) {
      log.splice(0, log.length - this.maxLogSize)
    }

    await chrome.storage.local.set({ auditLog: log })
  }

  private sanitizeDetails(details: Record<string, any>): Record<string, any> {
    return this.piiRedactionService.redactObject(details, {
      deepRedact: true,
      preserveType: true
    })
  }

  private async getSessionId(): Promise<string> {
    const { sessionId } = await chrome.storage.session.get('sessionId')
    if (sessionId) {
      return sessionId
    }

    const newSessionId = crypto.randomUUID()
    await chrome.storage.session.set({ sessionId: newSessionId })
    return newSessionId
  }

  private async cleanupOldEvents(): Promise<void> {
    const cutoffTime = Date.now() - (this.retentionDays * 24 * 60 * 60 * 1000)
    const { auditLog = [] } = await chrome.storage.local.get('auditLog')
    
    const filteredLog = (auditLog as AuditEvent[]).filter(
      event => event.timestamp >= cutoffTime
    )

    if (filteredLog.length < auditLog.length) {
      await chrome.storage.local.set({ auditLog: filteredLog })
    }
  }

  private convertToCSV(events: AuditEvent[]): string {
    const headers = [
      'id', 'timestamp', 'event', 'category', 'severity', 
      'details', 'userId', 'sessionId', 'source'
    ]
    
    const csvRows = [
      headers.join(','),
      ...events.map(event => [
        event.id,
        new Date(event.timestamp).toISOString(),
        `"${event.event}"`,
        event.category,
        event.severity,
        `"${JSON.stringify(event.details).replace(/"/g, '""')}"`,
        event.userId || '',
        event.sessionId || '',
        event.source
      ].join(','))
    ]

    return csvRows.join('\n')
  }
}