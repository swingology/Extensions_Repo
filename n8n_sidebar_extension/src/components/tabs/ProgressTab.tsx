import { useState, useEffect } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Activity,
  Settings,
  Trash2,
  PauseCircle,
  TrendingUp,
  Clock,
  CheckCircle,
  XCircle,
  AlertTriangle
} from 'lucide-react'
import { ProgressList } from '@/components/progress/ProgressList'
import { ExecutionModeDialog } from '@/components/execution/ExecutionModeDialog'
import { AsyncJobQueueService } from '@/lib/services/async-job-queue-service'
import { ExecutionModeService } from '@/lib/services/execution-mode-service'
import { useExtensionStore } from '@/store/useExtensionStore'

export function ProgressTab() {
  const [showModeDialog, setShowModeDialog] = useState(false)
  const [jobStats, setJobStats] = useState({
    active: 0,
    completed: 0,
    failed: 0,
    stalled: 0
  })
  const [globalMode, setGlobalMode] = useState<'foreground' | 'background'>('background')
  const [jobQueue] = useState(() => new AsyncJobQueueService())
  const [executionModeService] = useState(() => new ExecutionModeService())
  const { getCurrentServer } = useExtensionStore()

  useEffect(() => {
    loadStats()
    loadGlobalMode()
    
    // Update stats periodically
    const interval = setInterval(loadStats, 5000)
    return () => clearInterval(interval)
  }, [])

  const loadStats = async () => {
    try {
      const [active, history] = await Promise.all([
        jobQueue.getActiveJobs(),
        jobQueue.getJobHistory(100)
      ])

      const stats = {
        active: active.length,
        completed: history.filter(j => j.state === 'completed').length,
        failed: history.filter(j => j.state === 'failed').length,
        stalled: active.filter(j => j.state === 'stalled').length
      }

      setJobStats(stats)
    } catch (error) {
      console.error('Failed to load job stats:', error)
    }
  }

  const loadGlobalMode = async () => {
    try {
      const mode = await executionModeService.getGlobalExecutionMode()
      setGlobalMode(mode)
    } catch (error) {
      console.error('Failed to load global execution mode:', error)
    }
  }

  const handleModeChange = async (mode: 'foreground' | 'background') => {
    try {
      await executionModeService.setGlobalExecutionMode(mode)
      setGlobalMode(mode)
    } catch (error) {
      console.error('Failed to update global execution mode:', error)
    }
  }

  const handleClearHistory = async () => {
    if (!confirm('Clear all completed and failed jobs from history?')) {
      return
    }

    try {
      const history = await jobQueue.getJobHistory(1000)
      for (const job of history) {
        // Note: We'd need to implement a delete method in the queue service
        console.log('Would delete job:', job.id)
      }
      loadStats()
    } catch (error) {
      console.error('Failed to clear job history:', error)
    }
  }

  const handleCancelAllJobs = async () => {
    if (!confirm('Cancel all active jobs?')) {
      return
    }

    try {
      const activeJobs = await jobQueue.getActiveJobs()
      for (const job of activeJobs) {
        if (['queued', 'dispatching', 'running'].includes(job.state)) {
          await jobQueue.cancelJob(job.id)
        }
      }
      loadStats()
    } catch (error) {
      console.error('Failed to cancel jobs:', error)
    }
  }

  const getStatColor = (type: string) => {
    switch (type) {
      case 'active': return 'text-blue-600'
      case 'completed': return 'text-green-600' 
      case 'failed': return 'text-red-600'
      case 'stalled': return 'text-orange-600'
      default: return 'text-gray-600'
    }
  }

  const getStatIcon = (type: string) => {
    switch (type) {
      case 'active': return <Activity className="h-4 w-4" />
      case 'completed': return <CheckCircle className="h-4 w-4" />
      case 'failed': return <XCircle className="h-4 w-4" />
      case 'stalled': return <AlertTriangle className="h-4 w-4" />
      default: return <Activity className="h-4 w-4" />
    }
  }

  const currentServer = getCurrentServer()

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Job Progress</h2>
          <p className="text-sm text-muted-foreground">
            Monitor workflow execution and manage job queue
          </p>
        </div>
        
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm">
              <Settings className="h-4 w-4 mr-2" />
              Settings
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setShowModeDialog(true)}>
              <Settings className="h-4 w-4 mr-2" />
              Execution Mode Settings
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem 
              onClick={handleCancelAllJobs}
              className="text-orange-600"
            >
              <PauseCircle className="h-4 w-4 mr-2" />
              Cancel All Jobs
            </DropdownMenuItem>
            <DropdownMenuItem 
              onClick={handleClearHistory}
              className="text-red-600"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Clear History
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Object.entries(jobStats).map(([key, value]) => (
          <Card key={key}>
            <CardContent className="p-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {key}
                  </p>
                  <p className={`text-lg font-semibold ${getStatColor(key)}`}>
                    {value}
                  </p>
                </div>
                <div className={getStatColor(key)}>
                  {getStatIcon(key)}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Execution Mode Status */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">Current Execution Mode</CardTitle>
              <CardDescription className="text-sm">
                New workflows will execute in {globalMode} mode by default
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={globalMode === 'background' ? 'default' : 'secondary'}>
                {globalMode === 'background' ? (
                  <>
                    <Activity className="h-3 w-3 mr-1" />
                    Background
                  </>
                ) : (
                  <>
                    <Clock className="h-3 w-3 mr-1" />
                    Foreground
                  </>
                )}
              </Badge>
              <Button 
                variant="ghost" 
                size="sm"
                onClick={() => setShowModeDialog(true)}
              >
                <Settings className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Performance Insights */}
      {(jobStats.active > 0 || jobStats.completed > 0 || jobStats.failed > 0) && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <TrendingUp className="h-4 w-4" />
              Quick Insights
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2 text-sm">
              {jobStats.active > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Jobs in progress</span>
                  <span className="font-medium">{jobStats.active}</span>
                </div>
              )}
              
              {jobStats.stalled > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-orange-600">Stalled jobs</span>
                  <Badge variant="destructive" className="text-xs">
                    {jobStats.stalled} need attention
                  </Badge>
                </div>
              )}
              
              {jobStats.failed > 0 && jobStats.completed > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Success rate</span>
                  <span className="font-medium">
                    {Math.round((jobStats.completed / (jobStats.completed + jobStats.failed)) * 100)}%
                  </span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <Separator />

      {/* Job List */}
      <ProgressList className="flex-1" showHistory={true} maxItems={50} />

      {/* Execution Mode Dialog */}
      <ExecutionModeDialog
        isOpen={showModeDialog}
        onClose={() => setShowModeDialog(false)}
        onModeSelect={(mode) => {
          handleModeChange(mode)
          setShowModeDialog(false)
        }}
        serverId={currentServer?.id || ''}
      />
    </div>
  )
}