import { ExportData, ImportValidationError } from '@/types'
import { StorageManager } from '@/lib/storage'
import { SecretsService } from './secrets-service'
import { EncryptionService } from './encryption-service'

export class ExportImportService {
  private static instance: ExportImportService
  private storageManager: StorageManager
  private secretsService: SecretsService
  private encryptionService: EncryptionService

  static getInstance(): ExportImportService {
    if (!ExportImportService.instance) {
      ExportImportService.instance = new ExportImportService()
    }
    return ExportImportService.instance
  }

  constructor() {
    this.storageManager = StorageManager.getInstance()
    this.secretsService = SecretsService.getInstance()
    this.encryptionService = EncryptionService.getInstance()
  }

  async exportData(includeSecrets: boolean = false, passphrase?: string): Promise<string> {
    try {
      const data = await this.storageManager.exportData()
      
      const exportData: ExportData = {
        version: 1,
        timestamp: Date.now(),
        data: {
          servers: data.servers || [],
          schedules: data.schedules || [],
          quickSlots: data.quickSlots || [],
          settings: data.settings || {}
        },
        includeSecrets: includeSecrets && !!passphrase
      }

      if (includeSecrets && passphrase) {
        try {
          const secrets = await this.secretsService.listSecrets()
          const secretsWithValues = await Promise.all(
            secrets.map(async (secret) => {
              const value = await this.secretsService.getSecret(secret.key)
              return { ...secret, value: value || '' }
            })
          )

          const secretsData = JSON.stringify(secretsWithValues)
          exportData.encryptedSecrets = await this.encryptionService.encrypt(secretsData, passphrase)
        } catch (error) {
          console.warn('Failed to export secrets:', error)
        }
      }

      this.logAuditEvent('export', {
        includeSecrets,
        timestamp: exportData.timestamp
      })

      return JSON.stringify(exportData, null, 2)
    } catch (error) {
      throw new Error(`Export failed: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  async validateImportData(jsonData: string): Promise<{
    valid: boolean
    errors: ImportValidationError[]
    warnings: ImportValidationError[]
    data?: ExportData
  }> {
    const errors: ImportValidationError[] = []
    const warnings: ImportValidationError[] = []

    try {
      const data = JSON.parse(jsonData) as ExportData
      
      if (!data.version || typeof data.version !== 'number') {
        errors.push({
          field: 'version',
          message: 'Missing or invalid version field',
          severity: 'error'
        })
      }

      if (data.version > 1) {
        warnings.push({
          field: 'version',
          message: 'Data from newer version - some features may not import correctly',
          severity: 'warning'
        })
      }

      if (!data.timestamp || typeof data.timestamp !== 'number') {
        errors.push({
          field: 'timestamp',
          message: 'Missing or invalid timestamp',
          severity: 'error'
        })
      }

      if (!data.data || typeof data.data !== 'object') {
        errors.push({
          field: 'data',
          message: 'Missing or invalid data object',
          severity: 'error'
        })
      } else {
        if (data.data.servers && !Array.isArray(data.data.servers)) {
          errors.push({
            field: 'data.servers',
            message: 'Servers data must be an array',
            severity: 'error'
          })
        }

        if (data.data.schedules && !Array.isArray(data.data.schedules)) {
          errors.push({
            field: 'data.schedules',
            message: 'Schedules data must be an array',
            severity: 'error'
          })
        }

        if (data.data.quickSlots && !Array.isArray(data.data.quickSlots)) {
          errors.push({
            field: 'data.quickSlots',
            message: 'Quick slots data must be an array',
            severity: 'error'
          })
        }

        if (data.data.settings && typeof data.data.settings !== 'object') {
          errors.push({
            field: 'data.settings',
            message: 'Settings data must be an object',
            severity: 'error'
          })
        }
      }

      if (data.includeSecrets && !data.encryptedSecrets) {
        warnings.push({
          field: 'secrets',
          message: 'Export claims to include secrets but no encrypted secrets found',
          severity: 'warning'
        })
      }

      const timeDiff = Math.abs(Date.now() - data.timestamp)
      const oneYearMs = 365 * 24 * 60 * 60 * 1000
      if (timeDiff > oneYearMs) {
        warnings.push({
          field: 'timestamp',
          message: 'Data is more than one year old',
          severity: 'warning'
        })
      }

      return {
        valid: errors.length === 0,
        errors,
        warnings,
        data: errors.length === 0 ? data : undefined
      }

    } catch (parseError) {
      errors.push({
        field: 'json',
        message: 'Invalid JSON format',
        severity: 'error'
      })

      return {
        valid: false,
        errors,
        warnings
      }
    }
  }

  async importData(
    jsonData: string, 
    options: {
      mergeSettings?: boolean
      overwriteServers?: boolean
      importSecrets?: boolean
      secretsPassphrase?: string
    } = {}
  ): Promise<void> {
    const validation = await this.validateImportData(jsonData)
    
    if (!validation.valid || !validation.data) {
      throw new Error('Invalid import data: ' + validation.errors.map(e => e.message).join(', '))
    }

    const importData = validation.data

    try {
      if (importData.data.servers) {
        if (options.overwriteServers) {
          await chrome.storage.local.set({ servers: importData.data.servers })
        } else {
          const existingServers = await this.storageManager.getServers()
          const mergedServers = [...existingServers, ...importData.data.servers]
            .reduce((unique, server) => {
              if (!unique.find(s => s.baseUrl === server.baseUrl)) {
                unique.push(server)
              }
              return unique
            }, [] as any[])
          
          await chrome.storage.local.set({ servers: mergedServers })
        }
      }

      if (importData.data.schedules) {
        const existingSchedules = await this.storageManager.getSchedules()
        const mergedSchedules = [...existingSchedules, ...importData.data.schedules]
        await chrome.storage.local.set({ schedules: mergedSchedules })
      }

      if (importData.data.quickSlots) {
        await chrome.storage.local.set({ quickSlots: importData.data.quickSlots })
      }

      if (importData.data.settings) {
        if (options.mergeSettings) {
          const existingSettings = await this.storageManager.getSettings()
          const mergedSettings = { ...existingSettings, ...importData.data.settings }
          await chrome.storage.local.set({ settings: mergedSettings })
        } else {
          await chrome.storage.local.set({ settings: importData.data.settings })
        }
      }

      if (options.importSecrets && importData.encryptedSecrets && options.secretsPassphrase) {
        try {
          const secretsData = await this.encryptionService.decrypt(
            importData.encryptedSecrets, 
            options.secretsPassphrase
          )
          
          const secrets = JSON.parse(secretsData)
          
          for (const secret of secrets) {
            await this.secretsService.storeSecret(
              secret.key, 
              secret.value, 
              secret.provider
            )
          }
        } catch (error) {
          throw new Error('Failed to decrypt secrets - check your passphrase')
        }
      }

      this.logAuditEvent('import', {
        timestamp: importData.timestamp,
        includeSecrets: options.importSecrets || false,
        dataVersion: importData.version
      })

    } catch (error) {
      throw new Error(`Import failed: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  async sanitizeExportData(data: any): Promise<any> {
    const sanitized = JSON.parse(JSON.stringify(data))
    
    if (sanitized.servers) {
      sanitized.servers = sanitized.servers.map((server: any) => ({
        ...server,
        apiToken: server.apiToken ? '[REDACTED]' : undefined
      }))
    }

    const piiPatterns = [
      /\b[\w.-]+@[\w.-]+\.\w+\b/g, // email
      /\b\d{3}-\d{2}-\d{4}\b/g, // SSN
      /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g // credit card
    ]

    const sanitizeString = (str: string): string => {
      let result = str
      for (const pattern of piiPatterns) {
        result = result.replace(pattern, '[REDACTED]')
      }
      return result
    }

    const sanitizeObject = (obj: any): any => {
      if (typeof obj === 'string') {
        return sanitizeString(obj)
      }
      
      if (Array.isArray(obj)) {
        return obj.map(sanitizeObject)
      }
      
      if (obj && typeof obj === 'object') {
        const sanitizedObj: any = {}
        for (const [key, value] of Object.entries(obj)) {
          sanitizedObj[key] = sanitizeObject(value)
        }
        return sanitizedObj
      }
      
      return obj
    }

    return sanitizeObject(sanitized)
  }

  private logAuditEvent(action: 'export' | 'import', details: any): void {
    const auditEntry = {
      action,
      timestamp: Date.now(),
      details
    }
    
    console.log('[AUDIT]', auditEntry)
    
    chrome.storage.local.get('auditLog').then(({ auditLog = [] }) => {
      auditLog.push(auditEntry)
      
      if (auditLog.length > 1000) {
        auditLog = auditLog.slice(-500)
      }
      
      chrome.storage.local.set({ auditLog })
    })
  }
}