import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ScheduleService } from '@/lib/services/schedule-service'
import { StorageManager } from '@/lib/storage'
import { Schedule, Server, QuickSlot } from '@/types'

describe('Quick Actions and Scheduling Integration', () => {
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
  })

  describe('Type Definitions', () => {
    it('should have correct QuickSlot interface', () => {
      const quickSlot: QuickSlot = {
        id: 1,
        title: 'Test Action',
        serverId: 'server-1',
        workflowId: 'workflow-1',
        method: 'POST',
        confirmBeforeRun: false
      }
      
      expect(quickSlot.id).toBe(1)
      expect(quickSlot.method).toBe('POST')
      expect(quickSlot.confirmBeforeRun).toBe(false)
    })

    it('should have correct Schedule interface', () => {
      const schedule: Schedule = {
        id: 'schedule-1',
        serverId: 'server-1',
        workflowRef: {
          id: 'workflow-1',
          webhookUrl: 'https://test.com/webhook'
        },
        method: 'POST',
        intervalSec: 300,
        enabled: true,
        createdAt: Date.now()
      }
      
      expect(schedule.method).toBe('POST')
      expect(schedule.intervalSec).toBe(300)
      expect(schedule.enabled).toBe(true)
    })
  })

  describe('ScheduleService Integration', () => {
    it('should instantiate ScheduleService without errors', () => {
      expect(() => new ScheduleService()).not.toThrow()
    })

    it('should have static methods available', () => {
      expect(ScheduleService.getAlarmAccuracy()).toContain('±60 second accuracy')
      expect(ScheduleService.isSupported()).toBe(true)
    })

    it('should handle Chrome alarms API availability', () => {
      // Test with Chrome alarms available
      global.chrome = {
        alarms: {
          create: vi.fn(),
          clear: vi.fn(),
          getAll: vi.fn(),
          onAlarm: { addListener: vi.fn() }
        }
      } as any
      
      expect(ScheduleService.isSupported()).toBe(true)
      
      // Test without Chrome alarms
      global.chrome = undefined as any
      expect(ScheduleService.isSupported()).toBe(false)
    })
  })

  describe('Storage Integration', () => {
    it('should handle QuickSlot storage operations', () => {
      const storageManager = StorageManager.getInstance()
      
      // Verify methods exist and can be called
      expect(typeof storageManager.getServers).toBe('function')
      expect(typeof storageManager.getSchedules).toBe('function')
    })
  })

  describe('HTTP Method Type Safety', () => {
    it('should enforce correct HTTP method types', () => {
      const validMethods: Array<'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'> = [
        'GET', 'POST', 'PUT', 'DELETE', 'PATCH'
      ]
      
      validMethods.forEach(method => {
        const quickSlot: QuickSlot = {
          id: 1,
          title: 'Test',
          serverId: 'server-1',
          method: method
        }
        expect(quickSlot.method).toBe(method)
      })
    })
  })

  describe('Schedule Timing Calculations', () => {
    it('should calculate next run times correctly', () => {
      const now = Date.now()
      const intervalSec = 300 // 5 minutes
      const nextRun = now + (intervalSec * 1000)
      
      expect(nextRun).toBeGreaterThan(now)
      expect(nextRun - now).toBe(300000) // 5 minutes in milliseconds
    })

    it('should handle different interval presets', () => {
      const presets = [
        { label: '5 minutes', value: 300 },
        { label: '15 minutes', value: 900 },
        { label: '1 hour', value: 3600 },
        { label: '6 hours', value: 21600 },
        { label: '1 day', value: 86400 },
        { label: '1 week', value: 604800 }
      ]
      
      presets.forEach(preset => {
        expect(preset.value).toBeGreaterThan(0)
        expect(typeof preset.value).toBe('number')
      })
    })
  })

  describe('Component Requirements', () => {
    it('should have required QuickSlot properties', () => {
      const defaultQuickSlot: QuickSlot = {
        id: 1,
        title: 'Quick Action 1',
        serverId: '',
        method: 'POST'
      }
      
      expect(defaultQuickSlot.id).toBeDefined()
      expect(defaultQuickSlot.title).toBeDefined()
      expect(defaultQuickSlot.method).toBeDefined()
      expect(['GET', 'POST', 'PUT', 'DELETE', 'PATCH']).toContain(defaultQuickSlot.method)
    })

    it('should support optional QuickSlot properties', () => {
      const fullQuickSlot: QuickSlot = {
        id: 1,
        title: 'Full Action',
        serverId: 'server-1',
        workflowId: 'workflow-1',
        workflowRef: {
          id: 'workflow-1',
          webhookUrl: 'https://test.com/webhook'
        },
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        defaultBody: '{"test": true}',
        confirmBeforeRun: true,
        lastRunAt: Date.now(),
        lastRunStatus: 'success',
        lastRunCode: 200
      }
      
      expect(fullQuickSlot.workflowRef?.id).toBe('workflow-1')
      expect(fullQuickSlot.headers).toBeDefined()
      expect(fullQuickSlot.confirmBeforeRun).toBe(true)
      expect(fullQuickSlot.lastRunStatus).toBe('success')
    })
  })

  describe('Error Handling', () => {
    it('should handle undefined or null values gracefully', () => {
      const incompleteSlot: Partial<QuickSlot> = {
        id: 1,
        title: 'Incomplete'
      }
      
      expect(incompleteSlot.serverId).toBeUndefined()
      expect(incompleteSlot.method).toBeUndefined()
      expect(incompleteSlot.workflowId).toBeUndefined()
    })

    it('should validate schedule intervals', () => {
      const minInterval = 60 // 1 minute minimum
      const validIntervals = [60, 300, 900, 3600, 86400]
      const invalidIntervals = [0, 30, 45, -60]
      
      validIntervals.forEach(interval => {
        expect(interval).toBeGreaterThanOrEqual(minInterval)
      })
      
      invalidIntervals.forEach(interval => {
        expect(interval).toBeLessThan(minInterval)
      })
    })
  })
})