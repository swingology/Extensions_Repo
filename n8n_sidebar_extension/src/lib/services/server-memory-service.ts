import { Server } from '@/types'
import { ConnectionTestResult } from './server-manager'

export interface ServerMemoryRecord {
  server: Server
  connectionHistory: ConnectionTestResult[]
  accessStats: {
    totalConnections: number
    successfulConnections: number
    failedConnections: number
    lastAccessedAt: number
    averageResponseTime: number
    uptimePercentage: number
  }
  metadata: {
    firstSeen: number
    lastUpdated: number
    version?: string
    notes?: string
    environment?: string
  }
}

export interface ServerMemoryData {
  version: string
  lastUpdated: number
  servers: Record<string, ServerMemoryRecord>
  stats: {
    totalServersTracked: number
    totalConnectionTests: number
    averageUptimeAcrossServers: number
  }
}

export class ServerMemoryService {
  private static instance: ServerMemoryService
  private memoryFile: string = 'server_memory.json'
  
  static getInstance(): ServerMemoryService {
    if (!ServerMemoryService.instance) {
      ServerMemoryService.instance = new ServerMemoryService()
    }
    return ServerMemoryService.instance
  }

  private constructor() {}

  async saveServerDetails(server: Server, connectionResult?: ConnectionTestResult): Promise<void> {
    try {
      const memoryData = await this.loadMemoryData()
      const serverId = server.id

      const existingRecord = memoryData.servers[serverId]
      const now = Date.now()

      // Update connection history if provided
      let connectionHistory = existingRecord?.connectionHistory || []
      let accessStats = existingRecord?.accessStats || {
        totalConnections: 0,
        successfulConnections: 0,
        failedConnections: 0,
        lastAccessedAt: now,
        averageResponseTime: 0,
        uptimePercentage: 0
      }

      if (connectionResult) {
        // Add to connection history (keep last 100 records)
        connectionHistory.push({
          ...connectionResult,
          timestamp: now
        } as ConnectionTestResult & { timestamp: number })
        
        if (connectionHistory.length > 100) {
          connectionHistory = connectionHistory.slice(-100)
        }

        // Update access stats
        accessStats.totalConnections++
        if (connectionResult.success) {
          accessStats.successfulConnections++
        } else {
          accessStats.failedConnections++
        }
        accessStats.lastAccessedAt = now

        // Calculate average response time
        const responseTimes = connectionHistory
          .filter(h => h.responseTime)
          .map(h => h.responseTime!)
        if (responseTimes.length > 0) {
          accessStats.averageResponseTime = responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
        }

        // Calculate uptime percentage
        accessStats.uptimePercentage = (accessStats.successfulConnections / accessStats.totalConnections) * 100
      }

      // Create/update server memory record
      const memoryRecord: ServerMemoryRecord = {
        server: {
          ...server,
          // Redact sensitive information for memory storage
          apiToken: server.apiToken ? '[STORED_SECURELY]' : undefined
        },
        connectionHistory,
        accessStats,
        metadata: {
          firstSeen: existingRecord?.metadata.firstSeen || now,
          lastUpdated: now,
          version: connectionResult?.n8nVersion,
          environment: server.environment,
          notes: existingRecord?.metadata.notes
        }
      }

      memoryData.servers[serverId] = memoryRecord
      
      // Update global stats
      memoryData.stats.totalServersTracked = Object.keys(memoryData.servers).length
      memoryData.stats.totalConnectionTests = Object.values(memoryData.servers)
        .reduce((total, record) => total + record.accessStats.totalConnections, 0)
      
      const uptimePercentages = Object.values(memoryData.servers)
        .map(record => record.accessStats.uptimePercentage)
        .filter(uptime => uptime > 0)
      
      if (uptimePercentages.length > 0) {
        memoryData.stats.averageUptimeAcrossServers = 
          uptimePercentages.reduce((a, b) => a + b, 0) / uptimePercentages.length
      }

      memoryData.lastUpdated = now

      await this.saveMemoryData(memoryData)
    } catch (error) {
      console.error('Failed to save server details to memory:', error)
    }
  }

  async getServerMemory(serverId: string): Promise<ServerMemoryRecord | null> {
    try {
      const memoryData = await this.loadMemoryData()
      return memoryData.servers[serverId] || null
    } catch (error) {
      console.error('Failed to get server memory:', error)
      return null
    }
  }

  async getAllServerMemories(): Promise<ServerMemoryRecord[]> {
    try {
      const memoryData = await this.loadMemoryData()
      return Object.values(memoryData.servers)
    } catch (error) {
      console.error('Failed to get all server memories:', error)
      return []
    }
  }

  async removeServerMemory(serverId: string): Promise<void> {
    try {
      const memoryData = await this.loadMemoryData()
      delete memoryData.servers[serverId]
      
      // Update stats
      memoryData.stats.totalServersTracked = Object.keys(memoryData.servers).length
      memoryData.lastUpdated = Date.now()
      
      await this.saveMemoryData(memoryData)
    } catch (error) {
      console.error('Failed to remove server memory:', error)
    }
  }

  async getMemoryStats(): Promise<ServerMemoryData['stats']> {
    try {
      const memoryData = await this.loadMemoryData()
      return memoryData.stats
    } catch (error) {
      console.error('Failed to get memory stats:', error)
      return {
        totalServersTracked: 0,
        totalConnectionTests: 0,
        averageUptimeAcrossServers: 0
      }
    }
  }

  async exportMemoryData(): Promise<string> {
    try {
      const memoryData = await this.loadMemoryData()
      return JSON.stringify({
        ...memoryData,
        exportedAt: new Date().toISOString(),
        note: 'Server memory export from n8n Sidebar Extension'
      }, null, 2)
    } catch (error) {
      console.error('Failed to export memory data:', error)
      throw error
    }
  }

  async addServerNote(serverId: string, note: string): Promise<void> {
    try {
      const memoryData = await this.loadMemoryData()
      if (memoryData.servers[serverId]) {
        memoryData.servers[serverId].metadata.notes = note
        memoryData.servers[serverId].metadata.lastUpdated = Date.now()
        memoryData.lastUpdated = Date.now()
        await this.saveMemoryData(memoryData)
      }
    } catch (error) {
      console.error('Failed to add server note:', error)
    }
  }

  private async loadMemoryData(): Promise<ServerMemoryData> {
    try {
      const result = await chrome.storage.local.get(this.memoryFile)
      
      if (result[this.memoryFile]) {
        return JSON.parse(result[this.memoryFile])
      }
      
      // Return default structure if no data exists
      return this.createDefaultMemoryData()
    } catch (error) {
      console.error('Failed to load memory data:', error)
      return this.createDefaultMemoryData()
    }
  }

  private async saveMemoryData(data: ServerMemoryData): Promise<void> {
    try {
      await chrome.storage.local.set({
        [this.memoryFile]: JSON.stringify(data, null, 2)
      })
    } catch (error) {
      console.error('Failed to save memory data:', error)
      throw error
    }
  }

  private createDefaultMemoryData(): ServerMemoryData {
    return {
      version: '1.0.0',
      lastUpdated: Date.now(),
      servers: {},
      stats: {
        totalServersTracked: 0,
        totalConnectionTests: 0,
        averageUptimeAcrossServers: 0
      }
    }
  }
}