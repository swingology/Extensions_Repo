import { Server, Schedule, QuickSlot, ExtensionSettings, AsyncJob } from '@/types'

const STORAGE_VERSION = 1

export class StorageManager {
  private static instance: StorageManager
  
  static getInstance(): StorageManager {
    if (!StorageManager.instance) {
      StorageManager.instance = new StorageManager()
    }
    return StorageManager.instance
  }

  async initializeStorage(): Promise<void> {
    const { version } = await chrome.storage.local.get('version')
    
    if (!version || version < STORAGE_VERSION) {
      await this.migrateStorage(version || 0)
      await chrome.storage.local.set({ version: STORAGE_VERSION })
    }
  }

  private async migrateStorage(fromVersion: number): Promise<void> {
    // Handle storage migrations between versions
    if (fromVersion < 1) {
      // Initial setup
      await chrome.storage.local.set({
        servers: [],
        quickSlots: this.getDefaultQuickSlots(),
        schedules: [],
        settings: this.getDefaultSettings(),
        asyncJobs: []
      })
    }
  }

  private getDefaultQuickSlots(): QuickSlot[] {
    return Array.from({ length: 6 }, (_, i) => ({
      id: i + 1,
      title: `Quick Action ${i + 1}`,
      serverId: '',
      workflowRef: {},
      method: 'POST'
    }))
  }

  private getDefaultSettings(): ExtensionSettings {
    return {
      theme: 'system',
      telemetryEnabled: false,
      asyncExecutionMode: 'foreground',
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
  }

  // Server methods
  async getServers(): Promise<Server[]> {
    const { servers = [] } = await chrome.storage.local.get('servers')
    return servers
  }

  async saveServer(server: Omit<Server, 'id' | 'createdAt' | 'updatedAt'>): Promise<Server> {
    const servers = await this.getServers()
    const now = Date.now()
    
    const newServer: Server = {
      ...server,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now
    }
    
    servers.push(newServer)
    await chrome.storage.local.set({ servers })
    return newServer
  }

  async updateServer(serverId: string, updates: Partial<Server>): Promise<void> {
    const servers = await this.getServers()
    const serverIndex = servers.findIndex(s => s.id === serverId)
    
    if (serverIndex >= 0) {
      servers[serverIndex] = {
        ...servers[serverIndex],
        ...updates,
        updatedAt: Date.now()
      }
      await chrome.storage.local.set({ servers })
    }
  }

  async deleteServer(serverId: string): Promise<void> {
    const servers = await this.getServers()
    const filteredServers = servers.filter(s => s.id !== serverId)
    await chrome.storage.local.set({ servers: filteredServers })
  }

  // Schedule methods
  async getSchedules(): Promise<Schedule[]> {
    const { schedules = [] } = await chrome.storage.local.get('schedules')
    return schedules
  }

  async saveSchedule(schedule: Omit<Schedule, 'id'>): Promise<Schedule> {
    const schedules = await this.getSchedules()
    const newSchedule: Schedule = {
      ...schedule,
      id: crypto.randomUUID()
    }
    
    schedules.push(newSchedule)
    await chrome.storage.local.set({ schedules })
    return newSchedule
  }

  async getSchedule(scheduleId: string): Promise<Schedule | null> {
    const schedules = await this.getSchedules()
    return schedules.find(s => s.id === scheduleId) || null
  }

  async updateScheduleLastRun(scheduleId: string, timestamp: number): Promise<void> {
    const schedules = await this.getSchedules()
    const scheduleIndex = schedules.findIndex(s => s.id === scheduleId)
    
    if (scheduleIndex >= 0) {
      schedules[scheduleIndex].lastRunAt = timestamp
      await chrome.storage.local.set({ schedules })
    }
  }

  async deleteSchedule(scheduleId: string): Promise<void> {
    const schedules = await this.getSchedules()
    const filteredSchedules = schedules.filter(s => s.id !== scheduleId)
    await chrome.storage.local.set({ schedules: filteredSchedules })
  }

  // Quick Slots methods
  async getQuickSlots(): Promise<QuickSlot[]> {
    const { quickSlots = this.getDefaultQuickSlots() } = await chrome.storage.local.get('quickSlots')
    return quickSlots
  }

  async updateQuickSlot(slotId: number, slot: Partial<QuickSlot>): Promise<void> {
    const quickSlots = await this.getQuickSlots()
    const slotIndex = quickSlots.findIndex(s => s.id === slotId)
    
    if (slotIndex >= 0) {
      quickSlots[slotIndex] = { ...quickSlots[slotIndex], ...slot }
      await chrome.storage.local.set({ quickSlots })
    }
  }

  async pinWorkflowToQuickSlot(workflowId: string, serverId: string, workflowRef: any): Promise<number | null> {
    const quickSlots = await this.getQuickSlots()
    
    // Find the first available slot (not pinned or empty)
    const availableSlot = quickSlots.find(slot => !slot.isPinned && !slot.workflowId)
    
    if (!availableSlot) {
      return null // No available slots
    }

    await this.updateQuickSlot(availableSlot.id, {
      title: workflowRef.name || `Workflow ${workflowId}`,
      serverId,
      workflowId,
      workflowRef,
      isPinned: true,
      pinnedAt: Date.now(),
      method: 'POST'
    })

    return availableSlot.id
  }

  async unpinWorkflowFromQuickSlot(workflowId: string): Promise<void> {
    const quickSlots = await this.getQuickSlots()
    const pinnedSlot = quickSlots.find(slot => slot.workflowId === workflowId && slot.isPinned)
    
    if (pinnedSlot) {
      await this.updateQuickSlot(pinnedSlot.id, {
        title: `Quick Action ${pinnedSlot.id}`,
        serverId: undefined,
        workflowId: undefined,
        workflowRef: {},
        isPinned: false,
        pinnedAt: undefined,
        method: 'POST'
      })
    }
  }

  async isWorkflowPinned(workflowId: string): Promise<boolean> {
    const quickSlots = await this.getQuickSlots()
    return quickSlots.some(slot => slot.workflowId === workflowId && slot.isPinned)
  }

  // Settings methods
  async getSettings(): Promise<ExtensionSettings> {
    const { settings = this.getDefaultSettings() } = await chrome.storage.local.get('settings')
    return settings
  }

  async updateSettings(updates: Partial<ExtensionSettings>): Promise<void> {
    const settings = await this.getSettings()
    const newSettings = { ...settings, ...updates }
    await chrome.storage.local.set({ settings: newSettings })
  }

  // Async Jobs methods
  async getAsyncJobs(): Promise<AsyncJob[]> {
    const { asyncJobs = [] } = await chrome.storage.local.get('asyncJobs')
    return asyncJobs
  }

  async saveAsyncJob(job: AsyncJob): Promise<void> {
    const jobs = await this.getAsyncJobs()
    jobs.push(job)
    await chrome.storage.local.set({ asyncJobs: jobs })
  }

  async updateAsyncJob(jobId: string, updates: Partial<AsyncJob>): Promise<void> {
    const jobs = await this.getAsyncJobs()
    const jobIndex = jobs.findIndex(j => j.id === jobId)
    
    if (jobIndex >= 0) {
      jobs[jobIndex] = { ...jobs[jobIndex], ...updates }
      await chrome.storage.local.set({ asyncJobs: jobs })
    }
  }

  async deleteAsyncJob(jobId: string): Promise<void> {
    const jobs = await this.getAsyncJobs()
    const filteredJobs = jobs.filter(j => j.id !== jobId)
    await chrome.storage.local.set({ asyncJobs: filteredJobs })
  }

  // Export/Import
  async exportData(): Promise<any> {
    const data = await chrome.storage.local.get([
      'servers',
      'schedules', 
      'quickSlots',
      'settings'
    ])
    
    // Redact sensitive information
    const cleanData = {
      ...data,
      servers: data.servers?.map((server: Server) => ({
        ...server,
        apiToken: server.apiToken ? '[REDACTED]' : undefined
      }))
    }
    
    return cleanData
  }

  async importData(data: any): Promise<void> {
    // Validate and sanitize imported data
    const validKeys = ['servers', 'schedules', 'quickSlots', 'settings']
    const filteredData = Object.keys(data)
      .filter(key => validKeys.includes(key))
      .reduce((obj: any, key) => {
        obj[key] = data[key]
        return obj
      }, {})
    
    await chrome.storage.local.set(filteredData)
  }
}