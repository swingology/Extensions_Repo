import { Server } from '@/types'
import { StorageManager } from '@/lib/storage'
import { ServerMemoryService } from './server-memory-service'

export interface ConnectionTestResult {
  success: boolean
  status: 'online' | 'offline' | 'error' | 'unauthorized'
  statusCode?: number
  responseTime?: number
  errorMessage?: string
  n8nVersion?: string
}

export interface ServerValidationError {
  field: string
  message: string
}

export class ServerManager {
  private storage: StorageManager
  private memoryService: ServerMemoryService

  constructor() {
    this.storage = StorageManager.getInstance()
    this.memoryService = ServerMemoryService.getInstance()
  }

  // Server CRUD Operations
  async createServer(serverData: Omit<Server, 'id' | 'createdAt' | 'updatedAt'>): Promise<Server> {
    const validationErrors = this.validateServerData(serverData)
    if (validationErrors.length > 0) {
      throw new Error(`Validation failed: ${validationErrors.map(e => e.message).join(', ')}`)
    }

    // Request host permissions before saving
    if (serverData.baseUrl) {
      const permissionGranted = await this.requestHostPermission(serverData.baseUrl)
      if (!permissionGranted) {
        throw new Error('Host permission required to access this server')
      }
    }

    const server = await this.storage.saveServer(serverData)
    
    // Test connection after creation
    const connectionResult = await this.testConnection(server)
    await this.storage.updateServer(server.id, { 
      lastConnectionTest: Date.now(),
      connectionStatus: connectionResult.status
    })

    // Save to long-term memory
    await this.memoryService.saveServerDetails(server, connectionResult)

    return server
  }

  async updateServer(serverId: string, updates: Partial<Server>): Promise<void> {
    const servers = await this.storage.getServers()
    const server = servers.find(s => s.id === serverId)
    if (!server) {
      throw new Error('Server not found')
    }

    // If URL changed, request new permissions
    if (updates.baseUrl && updates.baseUrl !== server.baseUrl) {
      const permissionGranted = await this.requestHostPermission(updates.baseUrl)
      if (!permissionGranted) {
        throw new Error('Host permission required for new URL')
      }
    }

    await this.storage.updateServer(serverId, updates)
    
    // Update memory with new server details
    const updatedServer = await this.getServer(serverId)
    if (updatedServer) {
      await this.memoryService.saveServerDetails(updatedServer)
    }
  }

  async deleteServer(serverId: string): Promise<void> {
    await this.storage.deleteServer(serverId)
    
    // Remove from memory
    await this.memoryService.removeServerMemory(serverId)
  }

  async getServers(): Promise<Server[]> {
    return this.storage.getServers()
  }

  async getServer(serverId: string): Promise<Server | null> {
    const servers = await this.getServers()
    return servers.find(s => s.id === serverId) || null
  }

  // Connection Testing
  async testConnection(server: Server): Promise<ConnectionTestResult> {
    const startTime = Date.now()
    
    try {
      // Check and request CORS permissions before testing
      console.log('Checking CORS permissions...')
      const corsResult = await this.ensureCorsPermissions(server.baseUrl)
      console.log('CORS result:', corsResult)
      if (!corsResult.success) {
        const result: ConnectionTestResult = {
          success: false,
          status: 'error',
          responseTime: Date.now() - startTime,
          errorMessage: `CORS Error: ${corsResult.errorMessage}`
        }
        
        // Save connection test result to memory
        await this.memoryService.saveServerDetails(server, result)
        
        return result
      }
      console.log('CORS permissions OK, proceeding with connection test...')

      const url = new URL('/api/v1/workflows', server.baseUrl)
      const headers = this.buildHeaders(server)

      // Debug logging
      console.log('Testing connection to:', url.toString())
      console.log('Using headers:', headers)
      console.log('API Token present:', !!server.apiToken)
      console.log('API Token length:', server.apiToken?.length || 0)
      if (server.apiToken) {
        console.log('API Token starts with:', server.apiToken.substring(0, 50) + '...')
      }

      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), server.timeout || 10000)

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers,
        signal: controller.signal
      })

      console.log('Response status:', response.status)
      console.log('Response headers:', Object.fromEntries(response.headers.entries()))

      // Test with exact curl replica for debugging
      console.log('--- TESTING WITH EXACT CURL REPLICA ---')
      try {
        const testResponse = await fetch('https://n8n-3gxu.onrender.com/api/v1/workflows', {
          method: 'GET',
          headers: {
            'accept': 'application/json',
            'X-N8N-API-KEY': server.apiToken || ''
          }
        })
        console.log('Test Response status:', testResponse.status)
        if (testResponse.ok) {
          const testData = await testResponse.json()
          console.log('Test Response data:', testData)
        }
      } catch (testError) {
        console.log('Test fetch error:', testError)
      }
      console.log('--- END TEST ---')

      clearTimeout(timeoutId)
      const responseTime = Date.now() - startTime

      if (response.status === 401 || response.status === 403) {
        const result: ConnectionTestResult = {
          success: false,
          status: 'unauthorized',
          statusCode: response.status,
          responseTime,
          errorMessage: 'Authentication failed'
        }
        
        // Save connection test result to memory
        await this.memoryService.saveServerDetails(server, result)
        
        return result
      }

      if (!response.ok) {
        const result: ConnectionTestResult = {
          success: false,
          status: 'error',
          statusCode: response.status,
          responseTime,
          errorMessage: response.statusText
        }
        
        // Save connection test result to memory
        await this.memoryService.saveServerDetails(server, result)
        
        return result
      }

      // Try to extract n8n version from response
      let n8nVersion: string | undefined
      try {
        const data = await response.json()
        n8nVersion = data.version || response.headers.get('x-n8n-version') || undefined
      } catch {
        // Ignore JSON parsing errors
      }

      const result: ConnectionTestResult = {
        success: true,
        status: 'online',
        statusCode: response.status,
        responseTime,
        n8nVersion
      }

      // Save connection test result to memory
      await this.memoryService.saveServerDetails(server, result)

      return result

    } catch (error) {
      const responseTime = Date.now() - startTime
      
      if (error instanceof Error && error.name === 'AbortError') {
        const result: ConnectionTestResult = {
          success: false,
          status: 'error',
          responseTime,
          errorMessage: 'Connection timeout'
        }
        
        // Save connection test result to memory
        await this.memoryService.saveServerDetails(server, result)
        
        return result
      }

      const result: ConnectionTestResult = {
        success: false,
        status: 'offline',
        responseTime,
        errorMessage: error instanceof Error ? error.message : 'Unknown error'
      }

      // Save connection test result to memory
      await this.memoryService.saveServerDetails(server, result)

      return result
    }
  }

  async testAllConnections(): Promise<Map<string, ConnectionTestResult>> {
    const servers = await this.getServers()
    const results = new Map<string, ConnectionTestResult>()

    // Test connections in parallel with limited concurrency
    const concurrency = 3
    for (let i = 0; i < servers.length; i += concurrency) {
      const batch = servers.slice(i, i + concurrency)
      const promises = batch.map(async server => {
        const result = await this.testConnection(server)
        return { serverId: server.id, result }
      })

      const batchResults = await Promise.allSettled(promises)
      batchResults.forEach(result => {
        if (result.status === 'fulfilled') {
          results.set(result.value.serverId, result.value.result)
        }
      })
    }

    return results
  }

  // Authentication Handling
  private buildHeaders(server: Server): Record<string, string> {
    const headers: Record<string, string> = {
      'accept': 'application/json',
      'User-Agent': 'n8n-sidebar-extension/0.1.0'
    }

    // Add custom headers
    if (server.headers) {
      Object.assign(headers, server.headers)
    }

    // Add n8n API authentication header
    if (server.apiToken) {
      headers['X-N8N-API-KEY'] = server.apiToken
    }

    return headers
  }

  // Validation
  private validateServerData(server: Omit<Server, 'id' | 'createdAt' | 'updatedAt'>): ServerValidationError[] {
    const errors: ServerValidationError[] = []

    if (!server.name?.trim()) {
      errors.push({ field: 'name', message: 'Server name is required' })
    }

    if (!server.baseUrl?.trim()) {
      errors.push({ field: 'baseUrl', message: 'Base URL is required' })
    } else {
      try {
        const url = new URL(server.baseUrl)
        if (!['http:', 'https:'].includes(url.protocol)) {
          errors.push({ field: 'baseUrl', message: 'URL must use HTTP or HTTPS protocol' })
        }
      } catch {
        errors.push({ field: 'baseUrl', message: 'Invalid URL format' })
      }
    }

    if (server.timeout && (server.timeout < 1000 || server.timeout > 60000)) {
      errors.push({ field: 'timeout', message: 'Timeout must be between 1-60 seconds' })
    }

    return errors
  }

  // CORS Permission Management
  async ensureCorsPermissions(url: string): Promise<{ success: boolean; errorMessage?: string }> {
    try {
      // First, check if we already have permission
      const hasPermission = await this.checkHostPermission(url)
      if (hasPermission) {
        return { success: true }
      }

      // Request permission from user
      console.log(`Requesting CORS permission for: ${url}`)
      const granted = await this.requestHostPermission(url)
      
      if (!granted) {
        return {
          success: false,
          errorMessage: 'CORS permission denied by user. Please grant access in Chrome extension settings to connect to this server.'
        }
      }

      // Verify permission was actually granted
      const verified = await this.checkHostPermission(url)
      if (!verified) {
        return {
          success: false,
          errorMessage: 'Failed to verify CORS permission. Please check Chrome extension settings.'
        }
      }

      return { success: true }
    } catch (error) {
      console.error('CORS permission error:', error)
      return {
        success: false,
        errorMessage: `CORS permission error: ${error instanceof Error ? error.message : 'Unknown error'}`
      }
    }
  }

  // Progressive Permissions
  private async requestHostPermission(url: string): Promise<boolean> {
    try {
      const urlObj = new URL(url)
      const origin = `${urlObj.protocol}//${urlObj.host}`
      
      return await chrome.permissions.request({
        origins: [`${origin}/*`]
      })
    } catch (error) {
      console.error('Failed to request host permission:', error)
      return false
    }
  }

  async checkHostPermission(url: string): Promise<boolean> {
    try {
      const urlObj = new URL(url)
      const origin = `${urlObj.protocol}//${urlObj.host}`
      
      return await chrome.permissions.contains({
        origins: [`${origin}/*`]
      })
    } catch (error) {
      console.error('Failed to check host permission:', error)
      return false
    }
  }

  async removeHostPermission(url: string): Promise<boolean> {
    try {
      const urlObj = new URL(url)
      const origin = `${urlObj.protocol}//${urlObj.host}`
      
      return await chrome.permissions.remove({
        origins: [`${origin}/*`]
      })
    } catch (error) {
      console.error('Failed to remove host permission:', error)
      return false
    }
  }

  // Import/Export
  async exportServers(): Promise<string> {
    const servers = await this.getServers()
    const exportData = {
      version: 1,
      exportedAt: new Date().toISOString(),
      servers: servers.map(server => ({
        ...server,
        // Redact sensitive information
        apiToken: server.apiToken ? '[REDACTED]' : undefined
      }))
    }

    return JSON.stringify(exportData, null, 2)
  }

  async importServers(jsonData: string, replaceExisting: boolean = false): Promise<{ imported: number, errors: string[] }> {
    const errors: string[] = []
    let imported = 0

    try {
      const importData = JSON.parse(jsonData)
      
      if (!importData.servers || !Array.isArray(importData.servers)) {
        throw new Error('Invalid import format: missing servers array')
      }

      if (replaceExisting) {
        const existingServers = await this.getServers()
        for (const server of existingServers) {
          await this.deleteServer(server.id)
        }
      }

      for (const serverData of importData.servers) {
        try {
          // Remove ID and timestamps to create new server
          const { id, createdAt, updatedAt, ...cleanServerData } = serverData
          
          await this.createServer(cleanServerData)
          imported++
        } catch (error) {
          errors.push(`Failed to import server "${serverData.name}": ${error instanceof Error ? error.message : 'Unknown error'}`)
        }
      }

    } catch (error) {
      errors.push(`Failed to parse import data: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }

    return { imported, errors }
  }

  // Memory Management Methods
  async getServerMemory(serverId: string) {
    return this.memoryService.getServerMemory(serverId)
  }

  async getAllServerMemories() {
    return this.memoryService.getAllServerMemories()
  }

  async getMemoryStats() {
    return this.memoryService.getMemoryStats()
  }

  async exportMemoryData() {
    return this.memoryService.exportMemoryData()
  }

  async addServerNote(serverId: string, note: string) {
    return this.memoryService.addServerNote(serverId, note)
  }
}