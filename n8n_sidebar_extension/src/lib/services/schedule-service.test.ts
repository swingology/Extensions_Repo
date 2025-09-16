import { describe, it, expect, vi, beforeEach, Mock } from 'vitest'
import { ScheduleService, ScheduleExecutionResult } from './schedule-service'
import { StorageManager } from '../storage'
import { ExecutionService } from './workflow/execution-service'
import { PayloadTemplateService } from './workflow/payload-template-service'
import { Schedule, Server } from '@/types'

// Mock dependencies
vi.mock('../storage')
vi.mock('./workflow/execution-service')
vi.mock('./workflow/payload-template-service')

// Mock Chrome APIs
const mockChrome = {
  alarms: {
    create: vi.fn(),
    clear: vi.fn(),
    getAll: vi.fn(),
    onAlarm: {
      addListener: vi.fn()
    }
  },
  storage: {
    local: {
      get: vi.fn(),
      set: vi.fn(),
      remove: vi.fn(),
      clear: vi.fn()
    }
  }
}

// @ts-ignore
global.chrome = mockChrome

describe('ScheduleService', () => {
  let scheduleService: ScheduleService
  let mockStorage: Mock
  let mockExecutionService: Mock
  let mockTemplateService: Mock

  const mockServer: Server = {
    id: 'server-1',
    name: 'Test Server',
    baseUrl: 'https://test.n8n.com',
    apiToken: 'test-token',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    connectionStatus: 'online'
  }

  const mockSchedule: Schedule = {
    id: 'schedule-1',
    serverId: 'server-1',
    workflowRef: {
      id: 'workflow-1',
      webhookUrl: 'https://test.n8n.com/webhook/test'
    },
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    bodyTemplate: '{"timestamp": "{{timestamp}}"}',
    intervalSec: 300,
    enabled: true,
    createdAt: Date.now(),
    nextRunAt: Date.now() + 300000
  }

  beforeEach(() => {
    vi.clearAllMocks()
    
    // Reset Chrome API mocks
    mockChrome.storage.local.set.mockResolvedValue(undefined)
    mockChrome.storage.local.get.mockResolvedValue({})
    mockChrome.alarms.create.mockResolvedValue(undefined)
    mockChrome.alarms.clear.mockResolvedValue(undefined)
    mockChrome.alarms.getAll.mockResolvedValue([])
    
    mockStorage = StorageManager.getInstance as Mock
    mockStorage.mockReturnValue({
      getSchedules: vi.fn().mockResolvedValue([]),
      saveSchedule: vi.fn().mockResolvedValue(mockSchedule),
      getSchedule: vi.fn().mockResolvedValue(mockSchedule),
      deleteSchedule: vi.fn().mockResolvedValue(undefined),
      getServers: vi.fn().mockResolvedValue([mockServer])
    })

    mockExecutionService = ExecutionService as Mock
    mockExecutionService.mockImplementation(() => ({
      executeWebhook: vi.fn().mockResolvedValue({
        success: true,
        status: 200,
        body: '{"success": true}',
        duration: 100
      })
    }))

    mockTemplateService = PayloadTemplateService as Mock
    mockTemplateService.mockImplementation(() => ({
      processTemplate: vi.fn().mockReturnValue('{"timestamp": "2024-01-01T00:00:00Z"}')
    }))

    scheduleService = new ScheduleService()
  })

  describe('Schedule Creation', () => {
    it('should create a new schedule successfully', async () => {
      const storageInstance = mockStorage()
      storageInstance.saveSchedule.mockResolvedValue(mockSchedule)

      const scheduleData = {
        serverId: 'server-1',
        workflowRef: { id: 'workflow-1', webhookUrl: 'https://test.n8n.com/webhook/test' },
        method: 'POST' as const,
        intervalSec: 300,
        enabled: true
      }

      const result = await scheduleService.createSchedule(scheduleData)

      expect(result).toBeDefined()
      expect(result.serverId).toBe(scheduleData.serverId)
      expect(result.intervalSec).toBe(scheduleData.intervalSec)
      expect(result.enabled).toBe(true)
      expect(storageInstance.saveSchedule).toHaveBeenCalled()
    })

    it('should create Chrome alarm when schedule is enabled', async () => {
      const scheduleData = {
        serverId: 'server-1',
        workflowRef: { webhookUrl: 'https://test.n8n.com/webhook/test' },
        method: 'POST' as const,
        intervalSec: 300,
        enabled: true
      }

      await scheduleService.createSchedule(scheduleData)

      expect(mockChrome.alarms.create).toHaveBeenCalledWith(
        expect.stringContaining('schedule-'),
        expect.objectContaining({
          delayInMinutes: expect.any(Number),
          periodInMinutes: expect.any(Number)
        })
      )
    })

    it('should not create Chrome alarm when schedule is disabled', async () => {
      const scheduleData = {
        serverId: 'server-1',
        workflowRef: { webhookUrl: 'https://test.n8n.com/webhook/test' },
        method: 'POST' as const,
        intervalSec: 300,
        enabled: false
      }

      await scheduleService.createSchedule(scheduleData)

      expect(mockChrome.alarms.create).not.toHaveBeenCalled()
    })
  })

  describe('Schedule Updates', () => {
    it('should update existing schedule', async () => {
      const storageInstance = mockStorage()
      storageInstance.getSchedule.mockResolvedValue(mockSchedule)
      storageInstance.getSchedules.mockResolvedValue([mockSchedule])

      const updates = { intervalSec: 600, enabled: false }
      const result = await scheduleService.updateSchedule('schedule-1', updates)

      expect(result.intervalSec).toBe(600)
      expect(result.enabled).toBe(false)
      expect(mockChrome.alarms.clear).toHaveBeenCalled()
    })

    it('should throw error when updating non-existent schedule', async () => {
      const storageInstance = mockStorage()
      storageInstance.getSchedule.mockResolvedValue(null)

      await expect(
        scheduleService.updateSchedule('non-existent', { enabled: false })
      ).rejects.toThrow('Schedule not found')
    })
  })

  describe('Schedule Deletion', () => {
    it('should delete schedule and remove alarm', async () => {
      const storageInstance = mockStorage()
      
      await scheduleService.deleteSchedule('schedule-1')

      expect(mockChrome.alarms.clear).toHaveBeenCalledWith('schedule-schedule-1')
      expect(storageInstance.deleteSchedule).toHaveBeenCalledWith('schedule-1')
    })
  })

  describe('Schedule Execution', () => {
    it('should execute schedule successfully', async () => {
      const storageInstance = mockStorage()
      const executionInstance = new ExecutionService()
      const templateInstance = new PayloadTemplateService()
      
      storageInstance.getSchedules.mockResolvedValue([mockSchedule])
      storageInstance.getServers.mockResolvedValue([mockServer])
      templateInstance.processTemplate.mockReturnValue('{"timestamp": "2024-01-01T00:00:00Z"}')
      executionInstance.executeWebhook.mockResolvedValue({
        success: true,
        status: 200,
        body: '{"success": true}',
        duration: 100
      })

      const result = await scheduleService.executeScheduleNow('schedule-1')

      expect(result.success).toBe(true)
      expect(result.status).toBe(200)
      expect(result.duration).toBeGreaterThan(0)
      expect(executionInstance.executeWebhook).toHaveBeenCalledWith({
        url: mockSchedule.workflowRef.webhookUrl,
        method: mockSchedule.method,
        headers: mockSchedule.headers,
        body: '{"timestamp": "2024-01-01T00:00:00Z"}',
        server: mockServer,
        workflowId: mockSchedule.workflowRef.id
      })
    })

    it('should handle execution errors gracefully', async () => {
      const storageInstance = mockStorage()
      const executionInstance = new ExecutionService()
      
      storageInstance.getSchedules.mockResolvedValue([mockSchedule])
      storageInstance.getServers.mockResolvedValue([mockServer])
      executionInstance.executeWebhook.mockRejectedValue(new Error('Network error'))

      const result = await scheduleService.executeScheduleNow('schedule-1')

      expect(result.success).toBe(false)
      expect(result.error).toBe('Network error')
      expect(result.duration).toBeGreaterThan(0)
    })

    it('should throw error when schedule not found', async () => {
      const storageInstance = mockStorage()
      storageInstance.getSchedules.mockResolvedValue([])

      await expect(
        scheduleService.executeScheduleNow('non-existent')
      ).rejects.toThrow('Schedule not found')
    })
  })

  describe('Schedule Toggle', () => {
    it('should enable schedule', async () => {
      const storageInstance = mockStorage()
      storageInstance.getSchedule.mockResolvedValue({ ...mockSchedule, enabled: false })
      storageInstance.getSchedules.mockResolvedValue([mockSchedule])

      await scheduleService.toggleSchedule('schedule-1', true)

      expect(mockChrome.alarms.create).toHaveBeenCalled()
    })

    it('should disable schedule', async () => {
      const storageInstance = mockStorage()
      storageInstance.getSchedule.mockResolvedValue(mockSchedule)
      storageInstance.getSchedules.mockResolvedValue([mockSchedule])

      await scheduleService.toggleSchedule('schedule-1', false)

      expect(mockChrome.alarms.clear).toHaveBeenCalled()
    })
  })

  describe('Chrome Alarms Integration', () => {
    it('should calculate correct alarm intervals', async () => {
      const scheduleData = {
        serverId: 'server-1',
        workflowRef: { webhookUrl: 'https://test.n8n.com/webhook/test' },
        method: 'POST' as const,
        intervalSec: 120, // 2 minutes
        enabled: true
      }

      await scheduleService.createSchedule(scheduleData)

      expect(mockChrome.alarms.create).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          delayInMinutes: 2,
          periodInMinutes: 2
        })
      )
    })

    it('should enforce minimum 1 minute interval for Chrome alarms', async () => {
      const scheduleData = {
        serverId: 'server-1',
        workflowRef: { webhookUrl: 'https://test.n8n.com/webhook/test' },
        method: 'POST' as const,
        intervalSec: 30, // 30 seconds - should be rounded up to 1 minute
        enabled: true
      }

      await scheduleService.createSchedule(scheduleData)

      expect(mockChrome.alarms.create).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          delayInMinutes: 1,
          periodInMinutes: 1
        })
      )
    })
  })

  describe('Static Methods', () => {
    it('should return alarm accuracy information', () => {
      const accuracy = ScheduleService.getAlarmAccuracy()
      expect(accuracy).toContain('±60 second accuracy')
      expect(accuracy).toContain('browser to be open')
    })

    it('should check if alarms are supported', () => {
      const isSupported = ScheduleService.isSupported()
      expect(isSupported).toBe(true)
    })

    it('should return false when Chrome alarms are not available', () => {
      // @ts-ignore
      global.chrome = undefined
      const isSupported = ScheduleService.isSupported()
      expect(isSupported).toBe(false)
      
      // Restore mock
      // @ts-ignore
      global.chrome = mockChrome
    })
  })
})