import { useState, useEffect } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'
import { ScheduleService } from '@/lib/services/schedule-service'
import { WorkflowManager, N8nWorkflow } from '@/lib/services/workflow/workflow-manager'
import { Schedule } from '@/types'

interface ScheduleDialogProps {
  isOpen: boolean
  onClose: () => void
  schedule?: Schedule | null
  onSave: (schedule: Omit<Schedule, 'id' | 'createdAt'>) => void
}

export function ScheduleDialog({
  isOpen,
  onClose,
  schedule,
  onSave
}: ScheduleDialogProps) {
  console.log('ScheduleDialog: Render with props:', { isOpen, schedule: !!schedule });
  
  const { servers, getCurrentServer } = useExtensionStore()
  const currentServer = getCurrentServer()

  const [workflows, setWorkflows] = useState<N8nWorkflow[]>([])
  const [loading, setLoading] = useState(false)
  const [workflowsLoading, setWorkflowsLoading] = useState(false)

  const scheduleService = new ScheduleService()
  const workflowManager = new WorkflowManager()

  const [config, setConfig] = useState<{
    serverId: string
    workflowId: string
    webhookUrl: string
    method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH'
    headers: Record<string, string>
    bodyTemplate: string
    intervalSec: number
    enabled: boolean
  }>({
    serverId: '',
    workflowId: '',
    webhookUrl: '',
    method: 'POST',
    headers: {},
    bodyTemplate: '',
    intervalSec: 300,
    enabled: true
  })

  useEffect(() => {
    console.log('ScheduleDialog: useEffect triggered, isOpen:', isOpen, 'schedule:', !!schedule)
    
    if (isOpen) {
      if (schedule) {
        console.log('ScheduleDialog: Edit mode - loading existing schedule')
        setConfig({
          serverId: schedule.serverId,
          workflowId: schedule.workflowRef?.id || '',
          webhookUrl: schedule.workflowRef?.webhookUrl || '',
          method: schedule.method,
          headers: schedule.headers || {},
          bodyTemplate: schedule.bodyTemplate || '',
          intervalSec: schedule.intervalSec,
          enabled: schedule.enabled
        })
        
        loadWorkflows(schedule.serverId)
      } else {
        console.log('ScheduleDialog: Create mode - setting up new schedule')
        const defaultServerId = currentServer?.id || ''
        console.log('ScheduleDialog: Default server ID:', defaultServerId)
        
        setConfig({
          serverId: defaultServerId,
          workflowId: '',
          webhookUrl: '',
          method: 'POST',
          headers: {},
          bodyTemplate: '',
          intervalSec: 300,
          enabled: true
        })
      }
    } else {
      setWorkflows([])
      setWorkflowsLoading(false)
    }
  }, [isOpen, schedule, currentServer])

  const loadWorkflows = async (serverId?: string) => {
    const targetServerId = serverId || config.serverId
    const server = servers.find(s => s.id === targetServerId)
    
    if (!server) {
      console.log('ScheduleDialog: No server found for ID:', targetServerId)
      setWorkflows([])
      return
    }

    console.log('ScheduleDialog: Loading workflows for server:', server.name, server.id)
    setWorkflowsLoading(true)
    
    try {
      const result = await workflowManager.fetchWorkflows(server, { useCache: false })
      console.log('ScheduleDialog: Loaded workflows:', result.length, 'active workflows:', result.filter(w => w.active).length)
      setWorkflows(result.filter(w => w.active))
    } catch (error) {
      console.error('ScheduleDialog: Failed to load workflows for server:', server.name, error)
      setWorkflows([])
    } finally {
      setWorkflowsLoading(false)
    }
  }

  const handleServerChange = (serverId: string) => {
    setConfig(prev => ({
      ...prev,
      serverId,
      workflowId: '',
      webhookUrl: ''
    }))
    
    setWorkflows([])
  }

  const handleWorkflowChange = (workflowId: string) => {
    const workflow = workflows.find(w => w.id === workflowId)
    const server = servers.find(s => s.id === config.serverId)
    
    if (workflow && server) {
      const webhookUrl = workflowManager.getWebhookUrl(workflow, server)
      setConfig(prev => ({
        ...prev,
        workflowId,
        webhookUrl: webhookUrl || ''
      }))
    }
  }

  const handleIntervalChange = (value: string) => {
    const seconds = parseInt(value)
    if (!isNaN(seconds) && seconds >= 60) {
      setConfig(prev => ({ ...prev, intervalSec: seconds }))
    }
  }

  const getIntervalPresets = () => [
    { label: '5 minutes', value: 300 },
    { label: '15 minutes', value: 900 },
    { label: '1 hour', value: 3600 },
    { label: '6 hours', value: 21600 },
    { label: '1 day', value: 86400 },
    { label: '1 week', value: 604800 },
  ]

  const handleSave = async () => {
    console.log('ScheduleDialog: Save button clicked')
    setLoading(true)
    
    try {
      const scheduleData = {
        serverId: config.serverId,
        workflowRef: config.workflowId ? {
          id: config.workflowId,
          webhookUrl: config.webhookUrl
        } : {
          webhookUrl: config.webhookUrl
        },
        method: config.method,
        headers: Object.keys(config.headers).length > 0 ? config.headers : undefined,
        bodyTemplate: config.bodyTemplate || undefined,
        intervalSec: config.intervalSec,
        enabled: config.enabled,
        nextRunAt: config.enabled ? Date.now() + (config.intervalSec * 1000) : undefined
      }

      if (schedule) {
        await scheduleService.updateSchedule(schedule.id, scheduleData)
      } else {
        await scheduleService.createSchedule(scheduleData)
      }

      onSave(scheduleData)
      onClose()
    } catch (error) {
      console.error('Failed to save schedule:', error)
    } finally {
      setLoading(false)
    }
  }

  const isValid = () => {
    return config.serverId && 
           (config.workflowId || config.webhookUrl) && 
           config.intervalSec >= 60
  }

  console.log('ScheduleDialog: Rendering component, isOpen:', isOpen);
  console.log('ScheduleDialog: Config state:', config);
  console.log('ScheduleDialog: Workflows count:', workflows.length);

  if (!isOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-lg max-w-2xl w-full max-h-[80vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold">
              {schedule ? 'Edit Schedule' : 'Create New Schedule'}
            </h2>
            <button
              onClick={onClose}
              className="p-2 hover:bg-gray-100 rounded-md"
            >
              ✕
            </button>
          </div>
          
          <p className="text-sm text-gray-600 mb-6">
            Set up automated workflow execution on a recurring schedule
          </p>

          <div className="space-y-6">
            {/* Test content */}
            <div className="p-4 border rounded-lg bg-green-50">
              <h3 className="font-medium mb-2 text-green-800">✅ Dialog Working!</h3>
              <div className="text-sm text-green-700 space-y-1">
                <p>isOpen: {String(isOpen)}</p>
                <p>Schedule mode: {schedule ? 'editing' : 'creating new'}</p>
                <p>Current server: {currentServer?.name || 'none'}</p>
                <p>Servers available: {servers.length}</p>
                <p>Config serverId: {config.serverId || 'none'}</p>
              </div>
            </div>

            {/* Simple form */}
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-2">Server</label>
                <select
                  value={config.serverId}
                  onChange={(e) => handleServerChange(e.target.value)}
                  className="w-full p-2 border rounded-md"
                >
                  <option value="">Select a server</option>
                  {servers.map((server) => (
                    <option key={server.id} value={server.id}>
                      {server.name} ({server.connectionStatus || 'unknown'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm font-medium">Workflows ({workflows.length})</label>
                  {config.serverId && workflows.length === 0 && !workflowsLoading && (
                    <button
                      onClick={() => loadWorkflows(config.serverId)}
                      className="px-3 py-1 bg-blue-500 text-white rounded text-sm hover:bg-blue-600 disabled:opacity-50"
                      disabled={workflowsLoading}
                    >
                      {workflowsLoading ? 'Loading...' : 'Load Workflows'}
                    </button>
                  )}
                </div>
                <select
                  value={config.workflowId}
                  onChange={(e) => handleWorkflowChange(e.target.value)}
                  disabled={!config.serverId || workflowsLoading}
                  className="w-full p-2 border rounded-md disabled:bg-gray-100"
                >
                  <option value="">
                    {workflowsLoading 
                      ? "Loading workflows..." 
                      : !config.serverId 
                        ? "Select a server first"
                        : workflows.length === 0 
                          ? "Click 'Load Workflows'"
                          : "Select a workflow"
                    }
                  </option>
                  {workflows.map((workflow) => (
                    <option key={workflow.id} value={workflow.id}>
                      {workflow.name} {workflow.active ? '(active)' : '(inactive)'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Webhook URL</label>
                <input
                  type="text"
                  value={config.webhookUrl}
                  onChange={(e) => setConfig(prev => ({ ...prev, webhookUrl: e.target.value }))}
                  placeholder="https://your-n8n-instance.com/webhook/test"
                  className="w-full p-2 border rounded-md font-mono text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Run Interval</label>
                <div className="grid grid-cols-3 gap-2 mb-2">
                  {getIntervalPresets().map((preset) => (
                    <button
                      key={preset.value}
                      onClick={() => setConfig(prev => ({ ...prev, intervalSec: preset.value }))}
                      className={`p-2 text-sm rounded border ${
                        config.intervalSec === preset.value 
                          ? 'bg-blue-500 text-white border-blue-500' 
                          : 'bg-white border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-sm">Custom:</label>
                  <input
                    type="number"
                    min="60"
                    value={config.intervalSec}
                    onChange={(e) => handleIntervalChange(e.target.value)}
                    className="w-32 p-2 border rounded-md"
                    placeholder="seconds"
                  />
                  <span className="text-sm text-gray-600">seconds (min: 60)</span>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Request Body (optional)</label>
                <textarea
                  value={config.bodyTemplate}
                  onChange={(e) => setConfig(prev => ({ ...prev, bodyTemplate: e.target.value }))}
                  placeholder='{"timestamp": "{{timestamp}}", "scheduled": true}'
                  rows={3}
                  className="w-full p-2 border rounded-md font-mono text-sm"
                />
                <p className="text-xs text-gray-600 mt-1">
                  Use {'{{'+"timestamp"+'}},'} {'{{'+"date"+'}},'} {'{{'+"time"+'}}'} variables
                </p>
              </div>

              {config.intervalSec >= 60 && (
                <div className="p-3 bg-blue-50 rounded-md border border-blue-200">
                  <h4 className="font-medium text-blue-800 mb-2">Schedule Preview</h4>
                  <div className="text-sm text-blue-700 space-y-1">
                    <p><strong>Next run:</strong> {new Date(Date.now() + (config.intervalSec * 1000)).toLocaleString()}</p>
                    <p><strong>Frequency:</strong> Every {Math.floor(config.intervalSec / 60)} minutes</p>
                    <p><strong>Valid:</strong> {isValid() ? '✅ Yes' : '❌ No'}</p>
                  </div>
                </div>
              )}
            </div>

            {/* Buttons */}
            <div className="flex justify-end gap-3 pt-4 border-t">
              <button
                onClick={onClose}
                className="px-4 py-2 border border-gray-300 rounded-md hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={!isValid() || loading}
                className="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {loading && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>}
                {loading ? 'Saving...' : schedule ? 'Update Schedule' : 'Create Schedule'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}