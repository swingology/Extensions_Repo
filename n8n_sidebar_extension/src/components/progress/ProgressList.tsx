import { useState, useEffect, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  AlertTriangle,
  CheckCircle,
  XCircle,
  Clock,
  Play,
  RotateCcw,
  MoreHorizontal,
  ExternalLink,
  Loader2,
  Activity,
  AlertCircle,
  Ban,
  Zap
} from 'lucide-react'
import { EnhancedAsyncJob, JobState, AsyncJobQueueService } from '@/lib/services/async-job-queue-service'
import { useExtensionStore } from '@/store/useExtensionStore'
import { formatDistanceToNow } from '@/lib/utils/date'

interface ProgressListProps {
  className?: string
  showHistory?: boolean
  maxItems?: number
}

export function ProgressList({ className = '', showHistory = true, maxItems = 50 }: ProgressListProps) {
  const [activeJobs, setActiveJobs] = useState<EnhancedAsyncJob[]>([])
  const [completedJobs, setCompletedJobs] = useState<EnhancedAsyncJob[]>([])
  const [jobQueue] = useState(() => new AsyncJobQueueService())
  const { servers } = useExtensionStore()

  // Real-time job updates
  useEffect(() => {
    const loadJobs = async () => {
      const active = await jobQueue.getActiveJobs()
      const history = await jobQueue.getJobHistory(maxItems)
      
      setActiveJobs(active)
      setCompletedJobs(history)
    }

    // Initial load
    loadJobs()

    // Set up real-time event listeners
    const handleJobUpdate = () => {
      loadJobs() // Refresh on any job change
    }

    jobQueue.addEventListener('job:created', handleJobUpdate)
    jobQueue.addEventListener('job:state_change', handleJobUpdate)
    jobQueue.addEventListener('job:completed', handleJobUpdate)
    jobQueue.addEventListener('job:failed', handleJobUpdate)
    jobQueue.addEventListener('job:cancelled', handleJobUpdate)
    jobQueue.addEventListener('job:stalled', handleJobUpdate)
    jobQueue.addEventListener('job:retry', handleJobUpdate)

    // Cleanup
    return () => {
      jobQueue.removeEventListener('job:created', handleJobUpdate)
      jobQueue.removeEventListener('job:state_change', handleJobUpdate)
      jobQueue.removeEventListener('job:completed', handleJobUpdate)
      jobQueue.removeEventListener('job:failed', handleJobUpdate)
      jobQueue.removeEventListener('job:cancelled', handleJobUpdate)
      jobQueue.removeEventListener('job:stalled', handleJobUpdate)
      jobQueue.removeEventListener('job:retry', handleJobUpdate)
    }
  }, [jobQueue, maxItems])

  // Auto-refresh for running jobs (≤1s cadence)
  useEffect(() => {
    const interval = setInterval(async () => {
      const runningJobs = activeJobs.filter(job => job.state === 'running')
      if (runningJobs.length > 0) {
        const active = await jobQueue.getActiveJobs()
        setActiveJobs(active)
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [activeJobs, jobQueue])

  const handleJobAction = useCallback(async (jobId: string, action: string) => {
    try {
      switch (action) {
        case 'cancel':
          await jobQueue.cancelJob(jobId)
          break
        case 'retry':
          await jobQueue.retryJob(jobId)
          break
        default:
          console.warn('Unknown job action:', action)
      }
    } catch (error) {
      console.error('Job action failed:', error)
    }
  }, [jobQueue])

  const getJobIcon = (state: JobState) => {
    switch (state) {
      case 'queued':
        return <Clock className="h-4 w-4" />
      case 'dispatching':
        return <Play className="h-4 w-4" />
      case 'running':
        return <Loader2 className="h-4 w-4 animate-spin" />
      case 'completed':
        return <CheckCircle className="h-4 w-4 text-green-500" />
      case 'failed':
        return <XCircle className="h-4 w-4 text-red-500" />
      case 'stalled':
        return <AlertTriangle className="h-4 w-4 text-orange-500" />
      case 'cancelled':
        return <Ban className="h-4 w-4 text-gray-500" />
      default:
        return <Activity className="h-4 w-4" />
    }
  }

  const getJobBadge = (job: EnhancedAsyncJob) => {
    const variantMap = {
      queued: 'secondary' as const,
      dispatching: 'default' as const,
      running: 'default' as const,
      completed: 'default' as const,
      failed: 'destructive' as const,
      stalled: 'warning' as const,
      cancelled: 'secondary' as const,
    }

    return (
      <Badge variant={variantMap[job.state] || 'default'} className="text-xs">
        {job.state.toUpperCase()}
      </Badge>
    )
  }

  const getJobProgress = (job: EnhancedAsyncJob) => {
    if (job.progress?.percentage !== undefined) {
      return job.progress.percentage
    }

    // Estimate progress based on state
    switch (job.state) {
      case 'queued':
        return 0
      case 'dispatching':
        return 10
      case 'running':
        return 50
      case 'completed':
        return 100
      case 'failed':
      case 'cancelled':
      case 'stalled':
        return 100
      default:
        return 0
    }
  }

  const getElapsedTime = (job: EnhancedAsyncJob) => {
    const now = Date.now()
    const start = job.createdAt
    const elapsed = now - start
    
    if (elapsed < 1000) return '< 1s'
    if (elapsed < 60000) return `${Math.floor(elapsed / 1000)}s`
    if (elapsed < 3600000) return `${Math.floor(elapsed / 60000)}m`
    return `${Math.floor(elapsed / 3600000)}h`
  }

  const getServerName = (serverId: string) => {
    const server = servers.find(s => s.id === serverId)
    return server?.name || 'Unknown Server'
  }

  const getExecutionUrl = (job: EnhancedAsyncJob) => {
    if (!job.executionId) return null
    
    const server = servers.find(s => s.id === job.serverId)
    if (!server) return null
    
    return `${server.baseUrl}/executions/${job.executionId}`
  }

  const renderJobItem = (job: EnhancedAsyncJob) => (
    <Card key={job.id} className="mb-2">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {getJobIcon(job.state)}
            <CardTitle className="text-sm font-medium">
              {job.workflowRef?.id ? `Workflow ${job.workflowRef.id}` : 'Manual Webhook'}
            </CardTitle>
            {getJobBadge(job)}
            {job.executionMode === 'foreground' && (
              <Badge variant="outline" className="text-xs">
                <Zap className="h-3 w-3 mr-1" />
                FG
              </Badge>
            )}
          </div>
          
          <div className="flex items-center gap-1">
            {job.executionId && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  const url = getExecutionUrl(job)
                  if (url) window.open(url, '_blank')
                }}
              >
                <ExternalLink className="h-3 w-3" />
              </Button>
            )}
            
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm">
                  <MoreHorizontal className="h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {['queued', 'dispatching', 'running'].includes(job.state) && (
                  <DropdownMenuItem onClick={() => handleJobAction(job.id, 'cancel')}>
                    <Ban className="h-4 w-4 mr-2" />
                    Cancel
                  </DropdownMenuItem>
                )}
                {['failed', 'stalled', 'cancelled'].includes(job.state) && (
                  <DropdownMenuItem onClick={() => handleJobAction(job.id, 'retry')}>
                    <RotateCcw className="h-4 w-4 mr-2" />
                    Retry
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => console.log('Job details:', job)}>
                  <Activity className="h-4 w-4 mr-2" />
                  View Details
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </CardHeader>
      
      <CardContent className="pt-0">
        <div className="space-y-2">
          {/* Progress bar for active jobs */}
          {['queued', 'dispatching', 'running'].includes(job.state) && (
            <div className="space-y-1">
              <Progress value={getJobProgress(job)} className="h-2" />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{job.progress?.stage || job.state}</span>
                <span>{getElapsedTime(job)}</span>
              </div>
            </div>
          )}

          {/* Progress message */}
          {job.progress?.message && (
            <p className="text-xs text-muted-foreground">{job.progress.message}</p>
          )}

          {/* Server and execution info */}
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{getServerName(job.serverId)}</span>
            {job.outcome?.duration && (
              <span>Duration: {job.outcome.duration}ms</span>
            )}
          </div>

          {/* Error message for failed jobs */}
          {job.state === 'failed' && job.error && (
            <div className="flex items-start gap-2 p-2 bg-red-50 dark:bg-red-950/20 rounded text-xs">
              <AlertCircle className="h-3 w-3 text-red-500 mt-0.5" />
              <div>
                <p className="font-medium text-red-700 dark:text-red-400">
                  {job.error.message}
                </p>
                {job.error.code && (
                  <p className="text-red-600 dark:text-red-500">
                    Error Code: {job.error.code}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Stall information */}
          {job.state === 'stalled' && (
            <div className="flex items-start gap-2 p-2 bg-orange-50 dark:bg-orange-950/20 rounded text-xs">
              <AlertTriangle className="h-3 w-3 text-orange-500 mt-0.5" />
              <div>
                <p className="font-medium text-orange-700 dark:text-orange-400">
                  Job has stalled
                </p>
                {job.lastHeartbeat && (
                  <p className="text-orange-600 dark:text-orange-500">
                    Last activity: {formatDistanceToNow(job.lastHeartbeat)} ago
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Retry information */}
          {job.attempts > 0 && (
            <div className="text-xs text-muted-foreground">
              Attempt {job.attempts + 1}/4
              {job.retryDelay && ` • Next retry in ${Math.round(job.retryDelay / 1000)}s`}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )

  if (activeJobs.length === 0 && (!showHistory || completedJobs.length === 0)) {
    return (
      <Card className={className}>
        <CardContent className="flex items-center justify-center py-8">
          <div className="text-center">
            <Activity className="h-12 w-12 text-muted-foreground mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">No jobs in progress</p>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className={className}>
      {showHistory ? (
        <Tabs defaultValue="active" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="active" className="relative">
              Active Jobs
              {activeJobs.length > 0 && (
                <Badge 
                  variant="secondary" 
                  className="ml-2 h-5 w-5 p-0 text-xs flex items-center justify-center"
                >
                  {activeJobs.length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>
          
          <TabsContent value="active">
            <ScrollArea className="h-[400px]">
              {activeJobs.length === 0 ? (
                <Card>
                  <CardContent className="flex items-center justify-center py-8">
                    <div className="text-center">
                      <Clock className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                      <p className="text-sm text-muted-foreground">No active jobs</p>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-2">
                  {activeJobs.map(renderJobItem)}
                </div>
              )}
            </ScrollArea>
          </TabsContent>
          
          <TabsContent value="history">
            <ScrollArea className="h-[400px]">
              {completedJobs.length === 0 ? (
                <Card>
                  <CardContent className="flex items-center justify-center py-8">
                    <div className="text-center">
                      <CheckCircle className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                      <p className="text-sm text-muted-foreground">No job history</p>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-2">
                  {completedJobs.map(renderJobItem)}
                </div>
              )}
            </ScrollArea>
          </TabsContent>
        </Tabs>
      ) : (
        <ScrollArea className="h-[400px]">
          <div className="space-y-2">
            {activeJobs.map(renderJobItem)}
          </div>
        </ScrollArea>
      )}
    </div>
  )
}