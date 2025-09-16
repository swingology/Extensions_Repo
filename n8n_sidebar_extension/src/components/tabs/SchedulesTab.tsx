import { useState, useEffect } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'
import { ScheduleDialog } from '@/components/schedules/ScheduleDialog'
import { ScheduleService } from '@/lib/services/schedule-service'
import { WorkflowManager, N8nWorkflow } from '@/lib/services/workflow/workflow-manager'
import { Schedule } from '@/types'
import { Calendar, Play, Plus, Clock, CheckCircle, XCircle, Trash2, Pause, Loader2, AlertCircle } from 'lucide-react'

export function SchedulesTab() {
  const { getCurrentServer } = useExtensionStore()
  const currentServer = getCurrentServer()

  const [schedules, setSchedules] = useState<Schedule[]>([])
  const [workflows, setWorkflows] = useState<N8nWorkflow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingSchedule, setEditingSchedule] = useState<Schedule | null>(null)
  
  // Debug dialog state changes
  useEffect(() => {
    console.log('SchedulesTab: dialogOpen state changed to:', dialogOpen)
  }, [dialogOpen])
  
  const scheduleService = new ScheduleService()
  const workflowManager = new WorkflowManager()

  useEffect(() => {
    loadSchedules()
    loadWorkflows()
  }, [currentServer])

  const loadSchedules = async () => {
    setLoading(true)
    try {
      const storage = (scheduleService as any).storage
      const result = await storage.getSchedules()
      setSchedules(result)
      setError(null)
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to load schedules'
      setError(errorMessage)
    } finally {
      setLoading(false)
    }
  }

  const loadWorkflows = async () => {
    if (!currentServer) return
    
    try {
      const result = await workflowManager.fetchWorkflows(currentServer, { useCache: true })
      setWorkflows(result.filter(w => w.active))
    } catch (error) {
      console.error('Failed to load workflows:', error)
      setWorkflows([])
    }
  }

  const handleCreateSchedule = () => {
    console.log('SchedulesTab: Creating new schedule - setting dialog open')
    setEditingSchedule(null)
    setDialogOpen(true)
    console.log('SchedulesTab: Dialog state set to true, dialogOpen:', true)
  }


  const handleRunNow = async (scheduleId: string) => {
    try {
      await scheduleService.executeScheduleNow(scheduleId)
      await loadSchedules() // Refresh to show updated last run time
    } catch (error) {
      console.error('Failed to run schedule:', error)
    }
  }

  const handleToggleSchedule = async (scheduleId: string, enabled: boolean) => {
    try {
      await scheduleService.toggleSchedule(scheduleId, enabled)
      await loadSchedules()
    } catch (error) {
      console.error('Failed to toggle schedule:', error)
    }
  }

  const handleDeleteSchedule = async (scheduleId: string) => {
    if (!confirm('Are you sure you want to delete this schedule?')) return
    
    try {
      await scheduleService.deleteSchedule(scheduleId)
      await loadSchedules()
    } catch (error) {
      console.error('Failed to delete schedule:', error)
    }
  }

  const handleSaveSchedule = async () => {
    await loadSchedules()
    setDialogOpen(false)
  }

  const getWorkflowName = (schedule: Schedule): string => {
    if (schedule.workflowRef?.id) {
      const workflow = workflows.find(w => w.id === schedule.workflowRef?.id)
      return workflow?.name || `Workflow ${schedule.workflowRef.id.slice(0, 8)}`
    }
    return 'Manual Webhook'
  }

  const formatInterval = (seconds: number) => {
    if (seconds < 60) return `${seconds}s`
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`
    return `${Math.floor(seconds / 86400)}d`
  }

  const formatNextRun = (timestamp: number | null) => {
    if (!timestamp) return 'Disabled'
    
    const now = Date.now()
    const diff = timestamp - now
    
    if (diff <= 0) return 'Overdue'
    if (diff < 60000) return 'In <1m'
    if (diff < 3600000) return `In ${Math.floor(diff / 60000)}m`
    if (diff < 86400000) return `In ${Math.floor(diff / 3600000)}h`
    return `In ${Math.floor(diff / 86400000)}d`
  }

  const formatLastRun = (timestamp: number | null) => {
    if (!timestamp) return 'Never'
    
    const now = Date.now()
    const diff = now - timestamp
    
    if (diff < 60000) return 'Just now'
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`
    return `${Math.floor(diff / 86400000)}d ago`
  }

  const getStatusIcon = (status: string | null) => {
    switch (status) {
      case 'success':
        return <CheckCircle className="h-3 w-3 text-green-500" />
      case 'error':
        return <XCircle className="h-3 w-3 text-red-500" />
      default:
        return <Clock className="h-3 w-3 text-muted-foreground" />
    }
  }


  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Schedules</h2>
        <button 
          onClick={handleCreateSchedule}
          className="flex items-center gap-1 px-3 py-1 bg-primary text-primary-foreground rounded-md text-sm hover:bg-primary/90"
        >
          <Plus className="h-3 w-3" />
          New Schedule
        </button>
      </div>

      {loading ? (
        <div className="text-center py-8">
          <Loader2 className="h-8 w-8 mx-auto mb-4 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Loading schedules...</p>
        </div>
      ) : error ? (
        <div className="text-center py-8 text-red-600">
          <AlertCircle className="h-8 w-8 mx-auto mb-4" />
          <p className="text-sm">Failed to load schedules</p>
          <p className="text-xs mt-1 text-muted-foreground">{error}</p>
        </div>
      ) : schedules.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          <Calendar className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p className="text-sm">No scheduled workflows</p>
          <p className="text-xs mt-1">Create schedules to run workflows automatically</p>
        </div>
      ) : (
        <div className="space-y-3">
          {schedules.map((schedule) => (
            <div
              key={schedule.id}
              className="border border-border rounded-lg p-4 hover:bg-accent/50 transition-colors"
            >
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${schedule.enabled ? 'bg-green-500' : 'bg-gray-400'}`} />
                    <h3 className="font-medium text-sm">{getWorkflowName(schedule)}</h3>
                  </div>
                  
                  <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                    <div className="flex items-center gap-4">
                      <span>Every {formatInterval(schedule.intervalSec)}</span>
                      <span className="flex items-center gap-1">
                        Next: {formatNextRun(schedule.nextRunAt || null)}
                      </span>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="flex items-center gap-1">
                        {getStatusIcon(schedule.lastRunStatus || null)}
                        Last: {formatLastRun(schedule.lastRunAt || null)}
                      </span>
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center gap-1 ml-4">
                  <button
                    onClick={() => handleRunNow(schedule.id)}
                    disabled={!schedule.enabled}
                    className="p-1.5 hover:bg-accent rounded text-muted-foreground hover:text-foreground disabled:opacity-50 disabled:cursor-not-allowed"
                    title="Run Now"
                  >
                    <Play className="h-3 w-3" />
                  </button>
                  
                  <button
                    onClick={() => handleToggleSchedule(schedule.id, !schedule.enabled)}
                    className={`p-1.5 rounded transition-colors ${
                      schedule.enabled 
                        ? 'text-orange-600 hover:bg-orange-50 hover:text-orange-700' 
                        : 'text-green-600 hover:bg-green-50 hover:text-green-700'
                    }`}
                    title={schedule.enabled ? 'Pause Schedule' : 'Resume Schedule'}
                  >
                    {schedule.enabled ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  </button>
                  
                  <button
                    onClick={() => handleDeleteSchedule(schedule.id)}
                    className="p-1.5 hover:bg-red-50 rounded text-red-500 hover:text-red-700 transition-colors"
                    title="Delete Schedule"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Schedule Info */}
      <div className="text-xs text-muted-foreground bg-muted/50 p-3 rounded-lg">
        <p className="font-medium mb-1">📅 Schedule Info:</p>
        <ul className="space-y-1">
          <li>• Schedules use Chrome alarms (browser must be open)</li>
          <li>• Minimum interval is 1 minute</li>
          <li>• Missed runs are marked as skipped</li>
        </ul>
      </div>

      {/* Schedule Dialog */}
      <ScheduleDialog
        isOpen={dialogOpen}
        onClose={() => {
          setDialogOpen(false)
          setEditingSchedule(null)
        }}
        schedule={editingSchedule}
        onSave={handleSaveSchedule}
      />
    </div>
  )
}