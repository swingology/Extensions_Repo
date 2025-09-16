import { ExecutionResult, ExecutionRequest } from './execution-service'

export interface ExecutionLog {
  id: string
  timestamp: number
  request: {
    url: string
    method: string
    headers?: Record<string, string>
    body?: string
    workflowId?: string
    workflowName?: string
    serverId: string
    serverName: string
  }
  response: {
    success: boolean
    status: number
    statusText: string
    headers: Record<string, string>
    body: string
    duration: number
    executionId?: string
  }
  error?: string
  retryCount?: number
}

export interface LogFilter {
  serverId?: string
  workflowId?: string
  status?: 'success' | 'error' | 'all'
  dateFrom?: Date
  dateTo?: Date
  limit?: number
}

export class ExecutionLogger {
  private logs = new Map<string, ExecutionLog>()
  private readonly maxLogs = 1000
  private readonly storageKey = 'execution-logs'

  constructor() {
    this.loadLogs()
  }

  // Log execution
  async logExecution(
    request: ExecutionRequest, 
    result: ExecutionResult,
    retryCount = 0
  ): Promise<string> {
    const logId = crypto.randomUUID()
    
    const log: ExecutionLog = {
      id: logId,
      timestamp: result.timestamp,
      request: {
        url: this.sanitizeUrl(request.url),
        method: request.method,
        headers: this.sanitizeHeaders(request.headers),
        body: this.sanitizeBody(request.body),
        workflowId: request.workflowId,
        workflowName: request.workflowName,
        serverId: request.server.id,
        serverName: request.server.name
      },
      response: {
        success: result.success,
        status: result.status,
        statusText: result.statusText,
        headers: result.headers,
        body: this.truncateBody(result.body),
        duration: result.duration,
        executionId: result.executionId
      },
      error: result.error,
      retryCount
    }

    this.logs.set(logId, log)

    // Remove old logs if we exceed the limit
    if (this.logs.size > this.maxLogs) {
      this.pruneOldLogs()
    }

    await this.persistLogs()
    return logId
  }

  // Get logs with filtering
  getLogs(filter: LogFilter = {}): ExecutionLog[] {
    let logs = Array.from(this.logs.values())

    // Apply filters
    if (filter.serverId) {
      logs = logs.filter(log => log.request.serverId === filter.serverId)
    }

    if (filter.workflowId) {
      logs = logs.filter(log => log.request.workflowId === filter.workflowId)
    }

    if (filter.status && filter.status !== 'all') {
      logs = logs.filter(log => 
        filter.status === 'success' ? log.response.success : !log.response.success
      )
    }

    if (filter.dateFrom) {
      logs = logs.filter(log => log.timestamp >= filter.dateFrom!.getTime())
    }

    if (filter.dateTo) {
      logs = logs.filter(log => log.timestamp <= filter.dateTo!.getTime())
    }

    // Sort by timestamp (newest first)
    logs.sort((a, b) => b.timestamp - a.timestamp)

    // Apply limit
    if (filter.limit && filter.limit > 0) {
      logs = logs.slice(0, filter.limit)
    }

    return logs
  }

  // Get single log
  getLog(logId: string): ExecutionLog | null {
    return this.logs.get(logId) || null
  }

  // Get execution statistics
  getStats(filter: Omit<LogFilter, 'limit'> = {}): {
    total: number
    successful: number
    failed: number
    avgDuration: number
    totalDuration: number
    statusCodes: Record<number, number>
    recentActivity: Array<{ date: string, count: number }>
  } {
    const logs = this.getLogs(filter)
    
    const stats = {
      total: logs.length,
      successful: 0,
      failed: 0,
      totalDuration: 0,
      statusCodes: {} as Record<number, number>,
      recentActivity: [] as Array<{ date: string, count: number }>
    }

    // Calculate basic stats
    for (const log of logs) {
      if (log.response.success) {
        stats.successful++
      } else {
        stats.failed++
      }
      
      stats.totalDuration += log.response.duration
      
      // Count status codes
      const status = log.response.status
      stats.statusCodes[status] = (stats.statusCodes[status] || 0) + 1
    }

    // Calculate recent activity (last 7 days)
    const last7Days = []
    for (let i = 6; i >= 0; i--) {
      const date = new Date()
      date.setDate(date.getDate() - i)
      const dateStr = date.toISOString().split('T')[0]
      
      const count = logs.filter(log => {
        const logDate = new Date(log.timestamp).toISOString().split('T')[0]
        return logDate === dateStr
      }).length
      
      last7Days.push({ date: dateStr, count })
    }
    
    stats.recentActivity = last7Days

    return {
      ...stats,
      avgDuration: stats.total > 0 ? Math.round(stats.totalDuration / stats.total) : 0
    }
  }

  // Clear logs
  async clearLogs(filter: Omit<LogFilter, 'limit'> = {}): Promise<number> {
    let clearedCount = 0

    if (Object.keys(filter).length === 0) {
      // Clear all logs
      clearedCount = this.logs.size
      this.logs.clear()
    } else {
      // Clear filtered logs
      const logsToDelete = this.getLogs(filter)
      for (const log of logsToDelete) {
        if (this.logs.delete(log.id)) {
          clearedCount++
        }
      }
    }

    await this.persistLogs()
    return clearedCount
  }

  // Export logs
  exportLogs(filter: LogFilter = {}): string {
    const logs = this.getLogs(filter)
    const exportData = {
      version: 1,
      exportedAt: new Date().toISOString(),
      filter,
      logs
    }
    return JSON.stringify(exportData, null, 2)
  }

  // Private helper methods
  private sanitizeUrl(url: string): string {
    try {
      const urlObj = new URL(url)
      // Remove sensitive query parameters
      const sensitiveParams = ['token', 'key', 'secret', 'password', 'auth']
      for (const param of sensitiveParams) {
        if (urlObj.searchParams.has(param)) {
          urlObj.searchParams.set(param, '[REDACTED]')
        }
      }
      return urlObj.toString()
    } catch {
      return url
    }
  }

  private sanitizeHeaders(headers?: Record<string, string>): Record<string, string> | undefined {
    if (!headers) return undefined

    const sanitized = { ...headers }
    const sensitiveHeaders = ['authorization', 'x-api-key', 'x-auth-token', 'cookie']
    
    for (const key of Object.keys(sanitized)) {
      if (sensitiveHeaders.some(sensitive => key.toLowerCase().includes(sensitive))) {
        sanitized[key] = '[REDACTED]'
      }
    }

    return sanitized
  }

  private sanitizeBody(body?: string): string | undefined {
    if (!body) return undefined

    try {
      const data = JSON.parse(body)
      const sanitized = this.recursiveSanitize(data)
      return JSON.stringify(sanitized)
    } catch {
      // Not JSON, truncate if too long
      return body.length > 1000 ? body.substring(0, 1000) + '...' : body
    }
  }

  private recursiveSanitize(obj: any): any {
    if (typeof obj !== 'object' || obj === null) {
      return obj
    }

    const sanitized: any = Array.isArray(obj) ? [] : {}
    const sensitiveKeys = ['password', 'token', 'key', 'secret', 'auth', 'credential']

    for (const [key, value] of Object.entries(obj)) {
      const keyLower = key.toLowerCase()
      const isSensitive = sensitiveKeys.some(sensitive => keyLower.includes(sensitive))
      
      if (isSensitive) {
        sanitized[key] = '[REDACTED]'
      } else if (typeof value === 'object' && value !== null) {
        sanitized[key] = this.recursiveSanitize(value)
      } else {
        sanitized[key] = value
      }
    }

    return sanitized
  }

  private truncateBody(body: string): string {
    const maxLength = 2000
    if (body.length <= maxLength) {
      return body
    }

    // Try to truncate at a reasonable JSON boundary
    if (body.startsWith('{') || body.startsWith('[')) {
      const truncated = body.substring(0, maxLength)
      return truncated + '...[TRUNCATED]'
    }

    return body.substring(0, maxLength) + '...'
  }

  private pruneOldLogs(): void {
    const logs = Array.from(this.logs.entries())
    logs.sort((a, b) => b[1].timestamp - a[1].timestamp)
    
    // Keep only the most recent maxLogs entries
    const toKeep = logs.slice(0, this.maxLogs)
    this.logs.clear()
    
    for (const [id, log] of toKeep) {
      this.logs.set(id, log)
    }
  }

  // Storage methods
  private async loadLogs(): Promise<void> {
    try {
      const data = await chrome.storage.local.get(this.storageKey)
      const stored = data[this.storageKey]
      
      if (stored && Array.isArray(stored)) {
        for (const log of stored) {
          this.logs.set(log.id, log)
        }
      }
    } catch (error) {
      console.error('Failed to load execution logs:', error)
    }
  }

  private async persistLogs(): Promise<void> {
    try {
      const logs = Array.from(this.logs.values())
      await chrome.storage.local.set({ [this.storageKey]: logs })
    } catch (error) {
      console.error('Failed to persist execution logs:', error)
    }
  }
}