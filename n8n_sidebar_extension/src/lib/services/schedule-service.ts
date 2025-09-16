import { Schedule } from '@/types'
import { StorageManager } from '@/lib/storage'
import { ExecutionService } from './workflow/execution-service'
import { PayloadTemplateService } from './workflow/payload-template-service'

export interface ScheduleExecutionResult {
  success: boolean
  timestamp: number
  duration: number
  status?: number
  error?: string
}

export class ScheduleService {
  private storage: StorageManager
  private executionService: ExecutionService
  private templateService: PayloadTemplateService
  private readonly ALARM_PREFIX = 'schedule-'

  constructor() {
    this.storage = StorageManager.getInstance()
    this.executionService = new ExecutionService()
    this.templateService = new PayloadTemplateService()
  }

  async initialize(): Promise<void> {
    // Set up alarm listener in service worker
    if (typeof chrome !== 'undefined' && chrome.alarms) {
      // This will be called from the service worker
      chrome.alarms.onAlarm.addListener(this.handleAlarm.bind(this))
      
      // Clean up any orphaned alarms
      await this.cleanupOrphanedAlarms()
    }
  }

  async createSchedule(schedule: Omit<Schedule, 'id' | 'createdAt'>): Promise<Schedule> {
    const newSchedule: Schedule = {
      ...schedule,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      nextRunAt: schedule.enabled ? this.calculateNextRun(schedule.intervalSec) : undefined
    }

    // Save to storage
    await this.storage.saveSchedule(newSchedule)

    // Create Chrome alarm if enabled
    if (newSchedule.enabled) {
      await this.createAlarm(newSchedule)
    }

    return newSchedule
  }

  async updateSchedule(scheduleId: string, updates: Partial<Schedule>): Promise<Schedule> {
    const existingSchedule = await this.storage.getSchedule(scheduleId)
    
    if (!existingSchedule) {
      throw new Error('Schedule not found')
    }

    const updatedSchedule: Schedule = {
      ...existingSchedule,
      ...updates,
      nextRunAt: updates.enabled !== false ? this.calculateNextRun(updates.intervalSec || existingSchedule.intervalSec) : undefined
    }

    // Update Chrome alarm
    await this.updateAlarm(updatedSchedule)

    // Save to storage - need to implement updateSchedule method in StorageManager
    await chrome.storage.local.set({
      schedules: (await this.getAllSchedules()).map(s => s.id === scheduleId ? updatedSchedule : s)
    })

    return updatedSchedule
  }

  async deleteSchedule(scheduleId: string): Promise<void> {
    // Remove Chrome alarm
    await this.removeAlarm(scheduleId)

    // Delete from storage
    await this.storage.deleteSchedule(scheduleId)
  }

  async toggleSchedule(scheduleId: string, enabled: boolean): Promise<void> {
    await this.updateSchedule(scheduleId, { 
      enabled,
      nextRunAt: enabled ? this.calculateNextRun(0) : undefined
    })
  }

  async executeScheduleNow(scheduleId: string): Promise<ScheduleExecutionResult> {
    const schedules = await this.getAllSchedules()
    const schedule = schedules.find(s => s.id === scheduleId)
    
    if (!schedule) {
      throw new Error('Schedule not found')
    }

    return await this.executeSchedule(schedule)
  }

  private async getAllSchedules(): Promise<Schedule[]> {
    return await this.storage.getSchedules()
  }

  private async createAlarm(schedule: Schedule): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.alarms) return

    const alarmName = this.getAlarmName(schedule.id)
    const delayInMinutes = Math.max(1, Math.ceil(schedule.intervalSec / 60)) // Chrome alarms minimum is 1 minute

    await chrome.alarms.create(alarmName, {
      delayInMinutes,
      periodInMinutes: delayInMinutes
    })
  }

  private async updateAlarm(schedule: Schedule): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.alarms) return

    const alarmName = this.getAlarmName(schedule.id)
    
    // Remove existing alarm
    await chrome.alarms.clear(alarmName)

    // Create new alarm if enabled
    if (schedule.enabled) {
      await this.createAlarm(schedule)
    }
  }

  private async removeAlarm(scheduleId: string): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.alarms) return

    const alarmName = this.getAlarmName(scheduleId)
    await chrome.alarms.clear(alarmName)
  }

  private async handleAlarm(alarm: chrome.alarms.Alarm): Promise<void> {
    if (!alarm.name.startsWith(this.ALARM_PREFIX)) return

    const scheduleId = alarm.name.replace(this.ALARM_PREFIX, '')
    const schedules = await this.getAllSchedules()
    const schedule = schedules.find(s => s.id === scheduleId)

    if (!schedule || !schedule.enabled) {
      // Clean up orphaned alarm
      await this.removeAlarm(scheduleId)
      return
    }

    try {
      const result = await this.executeSchedule(schedule)
      
      // Update schedule with execution result
      await this.updateSchedule(scheduleId, {
        lastRunAt: result.timestamp,
        lastRunStatus: result.success ? 'success' : 'error',
        lastRunCode: result.status,
        lastRunLatencyMs: result.duration,
        nextRunAt: this.calculateNextRun(schedule.intervalSec)
      })

      // Send notification if execution failed
      if (!result.success && 'Notification' in window && Notification.permission === 'granted') {
        new Notification('Schedule Failed', {
          body: `Schedule execution failed: ${result.error}`,
          icon: '/icons/icon-48.png'
        })
      }

    } catch (error) {
      console.error('Schedule execution error:', error)
      
      // Update schedule with error
      await this.updateSchedule(scheduleId, {
        lastRunAt: Date.now(),
        lastRunStatus: 'error',
        nextRunAt: this.calculateNextRun(schedule.intervalSec)
      })
    }
  }

  private async executeSchedule(schedule: Schedule): Promise<ScheduleExecutionResult> {
    const startTime = Date.now()

    try {
      // Get server information
      const servers = await this.storage.getServers()
      const server = servers.find(s => s.id === schedule.serverId)
      
      if (!server) {
        throw new Error('Server not found')
      }

      // Prepare request body
      let body = schedule.bodyTemplate || ''
      if (body) {
        body = this.templateService.processTemplate(body, {})
      }

      // Execute webhook
      const webhookUrl = schedule.workflowRef?.webhookUrl
      if (!webhookUrl) {
        throw new Error('No webhook URL configured')
      }

      const result = await this.executionService.executeWebhook({
        url: webhookUrl,
        method: schedule.method,
        headers: schedule.headers,
        body: body || undefined,
        server,
        workflowId: schedule.workflowRef?.id
      })

      return {
        success: result.success,
        timestamp: startTime,
        duration: Date.now() - startTime,
        status: result.status,
        error: result.error
      }

    } catch (error) {
      return {
        success: false,
        timestamp: startTime,
        duration: Date.now() - startTime,
        error: error instanceof Error ? error.message : 'Unknown error'
      }
    }
  }

  private calculateNextRun(intervalSeconds: number): number {
    return Date.now() + (intervalSeconds * 1000)
  }

  private getAlarmName(scheduleId: string): string {
    return `${this.ALARM_PREFIX}${scheduleId}`
  }

  private async cleanupOrphanedAlarms(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.alarms) return

    try {
      const alarms = await chrome.alarms.getAll()
      const schedules = await this.getAllSchedules()
      const scheduleIds = new Set(schedules.map(s => s.id))

      for (const alarm of alarms) {
        if (alarm.name.startsWith(this.ALARM_PREFIX)) {
          const scheduleId = alarm.name.replace(this.ALARM_PREFIX, '')
          if (!scheduleIds.has(scheduleId)) {
            await chrome.alarms.clear(alarm.name)
          }
        }
      }
    } catch (error) {
      console.error('Failed to cleanup orphaned alarms:', error)
    }
  }


  // Static method to get alarm accuracy information
  static getAlarmAccuracy(): string {
    return 'Chrome alarms have ±60 second accuracy and require the browser to be open'
  }

  // Method to check if alarms are supported
  static isSupported(): boolean {
    return typeof chrome !== 'undefined' && !!chrome.alarms
  }
}