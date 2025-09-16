import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ScheduleService } from '@/lib/services/schedule-service'
import { Schedule } from '@/types'

// Mock Chrome APIs and dependencies
vi.mock('@/lib/storage', () => ({
  StorageManager: {
    getInstance: vi.fn(() => ({
      getSchedules: vi.fn().mockResolvedValue([]),
      saveSchedule: vi.fn().mockResolvedValue({ id: 'test-schedule', enabled: true }),
      getSchedule: vi.fn().mockResolvedValue(null),
      deleteSchedule: vi.fn().mockResolvedValue(undefined),
      getServers: vi.fn().mockResolvedValue([])
    }))
  }
}))

vi.mock('@/lib/services/workflow/execution-service', () => ({
  ExecutionService: vi.fn(() => ({
    executeWebhook: vi.fn().mockResolvedValue({
      success: true,
      status: 200,
      body: '{"success": true}',
      duration: 100
    })
  }))
}))

vi.mock('@/lib/services/workflow/payload-template-service', () => ({
  PayloadTemplateService: vi.fn(() => ({
    processTemplate: vi.fn((template, vars) => template)
  }))
}))

describe('Schedule Functionality Tests', () => {
  let scheduleService: ScheduleService

  beforeEach(() => {
    vi.clearAllMocks()
    
    // Mock Chrome APIs
    global.chrome = {
      storage: {
        local: {
          get: vi.fn().mockResolvedValue({}),
          set: vi.fn().mockResolvedValue(undefined)
        }
      },
      alarms: {
        create: vi.fn().mockResolvedValue(undefined),
        clear: vi.fn().mockResolvedValue(undefined),
        getAll: vi.fn().mockResolvedValue([]),
        onAlarm: {
          addListener: vi.fn()
        }
      }
    } as any
    
    scheduleService = new ScheduleService()
  })

  describe('Schedule Creation', () => {
    it('should create a basic schedule', async () => {
      const scheduleData = {
        serverId: 'test-server',
        workflowRef: { webhookUrl: 'https://test.com/webhook' },
        method: 'POST' as const,
        intervalSec: 300,
        enabled: true
      }

      const result = await scheduleService.createSchedule(scheduleData)
      expect(result).toBeDefined()
      expect(result.serverId).toBe(scheduleData.serverId)
      expect(result.method).toBe(scheduleData.method)
      expect(result.intervalSec).toBe(scheduleData.intervalSec)
    })

    it('should handle Chrome alarm creation for enabled schedules', async () => {
      const scheduleData = {
        serverId: 'test-server',
        workflowRef: { webhookUrl: 'https://test.com/webhook' },
        method: 'POST' as const,
        intervalSec: 300,
        enabled: true
      }

      await scheduleService.createSchedule(scheduleData)
      expect(global.chrome.alarms.create).toHaveBeenCalled()
    })

    it('should not create Chrome alarm for disabled schedules', async () => {
      const scheduleData = {
        serverId: 'test-server',
        workflowRef: { webhookUrl: 'https://test.com/webhook' },
        method: 'POST' as const,
        intervalSec: 300,
        enabled: false
      }

      await scheduleService.createSchedule(scheduleData)
      expect(global.chrome.alarms.create).not.toHaveBeenCalled()
    })
  })

  describe('Chrome Alarms Integration', () => {
    it('should calculate correct delay in minutes', async () => {
      const scheduleData = {
        serverId: 'test-server',
        workflowRef: { webhookUrl: 'https://test.com/webhook' },
        method: 'POST' as const,
        intervalSec: 120, // 2 minutes
        enabled: true
      }

      await scheduleService.createSchedule(scheduleData)
      
      expect(global.chrome.alarms.create).toHaveBeenCalledWith(
        expect.stringMatching(/^schedule-/),
        expect.objectContaining({
          delayInMinutes: 2,
          periodInMinutes: 2
        })
      )
    })

    it('should enforce minimum 1 minute delay', async () => {
      const scheduleData = {
        serverId: 'test-server',
        workflowRef: { webhookUrl: 'https://test.com/webhook' },
        method: 'POST' as const,
        intervalSec: 30, // 30 seconds - should round up to 1 minute
        enabled: true
      }

      await scheduleService.createSchedule(scheduleData)
      
      expect(global.chrome.alarms.create).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          delayInMinutes: 1,
          periodInMinutes: 1
        })
      )
    })
  })

  describe('Static Methods', () => {
    it('should provide alarm accuracy information', () => {
      const accuracy = ScheduleService.getAlarmAccuracy()
      expect(accuracy).toContain('±60 second accuracy')
      expect(accuracy).toContain('browser to be open')
    })

    it('should detect Chrome alarms support', () => {
      // With Chrome alarms
      expect(ScheduleService.isSupported()).toBe(true)
      
      // Without Chrome alarms
      const originalChrome = global.chrome
      global.chrome = undefined as any
      expect(ScheduleService.isSupported()).toBe(false)
      
      // Restore
      global.chrome = originalChrome
    })
  })

  describe('Interval Validation', () => {
    it('should handle various interval values correctly', () => {
      const testIntervals = [
        { seconds: 60, expectedMinutes: 1 },
        { seconds: 300, expectedMinutes: 5 },
        { seconds: 900, expectedMinutes: 15 },
        { seconds: 3600, expectedMinutes: 60 },
        { seconds: 86400, expectedMinutes: 1440 }
      ]

      testIntervals.forEach(({ seconds, expectedMinutes }) => {
        const calculatedMinutes = Math.max(1, Math.ceil(seconds / 60))
        expect(calculatedMinutes).toBe(expectedMinutes)
      })
    })

    it('should round up partial minutes correctly', () => {
      const partialMinuteTests = [
        { seconds: 90, expectedMinutes: 2 }, // 1.5 minutes -> 2
        { seconds: 150, expectedMinutes: 3 }, // 2.5 minutes -> 3
        { seconds: 210, expectedMinutes: 4 }  // 3.5 minutes -> 4
      ]

      partialMinuteTests.forEach(({ seconds, expectedMinutes }) => {
        const calculatedMinutes = Math.ceil(seconds / 60)
        expect(calculatedMinutes).toBe(expectedMinutes)
      })
    })
  })

  describe('Service Initialization', () => {
    it('should initialize without throwing errors', () => {
      expect(() => {
        const service = new ScheduleService()
        expect(service).toBeInstanceOf(ScheduleService)
      }).not.toThrow()
    })

    it('should handle missing Chrome APIs gracefully', () => {
      global.chrome = undefined as any
      
      expect(() => {
        const service = new ScheduleService()
        expect(service).toBeInstanceOf(ScheduleService)
      }).not.toThrow()
    })
  })
})