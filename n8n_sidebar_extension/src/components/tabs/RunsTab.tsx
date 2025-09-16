import { useState, useEffect } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'
import { ServerSelector } from '@/components/server/ServerSelector'
import { WorkflowManager, N8nExecution } from '@/lib/services/workflow/workflow-manager'
import { Clock, CheckCircle, XCircle, Loader2, ExternalLink, RefreshCw, AlertCircle, Trash2 } from 'lucide-react'

export function RunsTab() {
  const { asyncJobs, getCurrentServer } = useExtensionStore()
  const currentServer = getCurrentServer()

  const [executions, setExecutions] = useState<N8nExecution[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<'all' | 'success' | 'error' | 'running'>('all')
  const [showClearConfirm, setShowClearConfirm] = useState(false)

  const workflowManager = new WorkflowManager()

  const loadExecutionHistory = async () => {
    if (!currentServer) {
      setExecutions([])
      setError(null)
      return
    }

    // Skip if no API token (required for execution history)
    if (!currentServer.apiToken) {
      setError('API token required to view execution history')
      setExecutions([])
      return
    }

    setLoading(true)
    setError(null)

    try {
      const result = await workflowManager.fetchExecutionHistory(currentServer, {
        limit: 50,
        includeData: false
      })
      setExecutions(result)
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to load execution history'
      setError(errorMessage)
      setExecutions([])
    } finally {
      setLoading(false)
    }
  }

  const handleRefresh = async () => {
    await loadExecutionHistory()
  }

  const handleClearHistory = () => {
    setShowClearConfirm(true)
  }

  const confirmClearHistory = () => {
    setExecutions([])
    setShowClearConfirm(false)
    setFilter('all')
  }

  const cancelClearHistory = () => {
    setShowClearConfirm(false)
  }

  const openExecutionInN8n = (executionId: string) => {
    if (currentServer) {
      const url = `${currentServer.baseUrl}/executions/${executionId}`
      chrome.tabs.create({ url })
    }
  }

  const getFilteredExecutions = () => {
    if (filter === 'all') return executions
    return executions.filter(exec => exec.status === filter)
  }

  const calculateDuration = (execution: N8nExecution): number => {
    if (execution.executionTime) return execution.executionTime
    if (execution.stoppedAt && execution.startedAt) {
      return new Date(execution.stoppedAt).getTime() - new Date(execution.startedAt).getTime()
    }
    if (execution.status === 'running' && execution.startedAt) {
      return Date.now() - new Date(execution.startedAt).getTime()
    }
    return 0
  }

  useEffect(() => {
    loadExecutionHistory()
  }, [currentServer])

  const formatDuration = (ms: number) => {
    if (ms < 1000) return `${ms}ms`
    if (ms < 60000) return `${Math.round(ms / 1000)}s`
    return `${Math.round(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`
  }

  const formatRelativeTime = (isoDate: string) => {
    const date = new Date(isoDate)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffMins = Math.floor(diffMs / 60000)
    
    if (diffMins < 1) return 'Just now'
    if (diffMins < 60) return `${diffMins}m ago`
    const diffHours = Math.floor(diffMins / 60)
    if (diffHours < 24) return `${diffHours}h ago`
    const diffDays = Math.floor(diffHours / 24)
    return `${diffDays}d ago`
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'success':
        return <CheckCircle className="h-4 w-4 text-green-500" />
      case 'error':
        return <XCircle className="h-4 w-4 text-red-500" />
      case 'running':
        return <Loader2 className="h-4 w-4 text-blue-500 animate-spin" />
      case 'waiting':
        return <Clock className="h-4 w-4 text-yellow-500" />
      case 'canceled':
        return <XCircle className="h-4 w-4 text-gray-500" />
      default:
        return <Clock className="h-4 w-4 text-muted-foreground" />
    }
  }


  const filteredExecutions = getFilteredExecutions()

  return (
    <div className="space-y-4">
      {/* Header with Server Selector */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Recent Runs</h2>
        <div className="flex items-center gap-2">
          <div className="text-xs text-muted-foreground">
            {asyncJobs.length} active jobs
          </div>
          {currentServer && (
            <>
              <button
                onClick={handleClearHistory}
                disabled={loading || executions.length === 0}
                className="p-1.5 hover:bg-accent rounded-md text-muted-foreground hover:text-foreground disabled:opacity-50"
                title="Clear History"
              >
                <Trash2 className="h-3 w-3" />
              </button>
              <button
                onClick={handleRefresh}
                disabled={loading}
                className="p-1.5 hover:bg-accent rounded-md text-muted-foreground hover:text-foreground disabled:opacity-50"
                title="Refresh Execution History"
              >
                <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Server Selector */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">Active Server</h3>
        <ServerSelector size="sm" />
      </div>

      {/* Active Jobs */}
      {asyncJobs.length > 0 && (
        <div>
          <h3 className="text-sm font-medium mb-2">Active Jobs</h3>
          <div className="space-y-2">
            {asyncJobs.map((job) => (
              <div
                key={job.id}
                className="border border-border rounded-lg p-3 bg-accent/20"
              >
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      {getStatusIcon(job.state)}
                      <span className="text-sm font-medium">
                        {job.workflowRef.webhookUrl?.split('/').pop() || 'Webhook'}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {job.state} • {formatRelativeTime(new Date(job.createdAt).toISOString())}
                    </div>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {job.attempts > 0 && `Attempt ${job.attempts}`}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Historical Runs */}
      <div>
        <h3 className="text-sm font-medium mb-2">History</h3>
        {!currentServer ? (
          <div className="text-center py-8 text-muted-foreground">
            <Clock className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p className="text-sm">No server selected</p>
            <p className="text-xs mt-1">Configure a server to view execution history</p>
          </div>
        ) : !currentServer.apiToken ? (
          <div className="text-center py-8 text-muted-foreground">
            <AlertCircle className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p className="text-sm">API token required</p>
            <p className="text-xs mt-1">Configure an API token in server settings to view execution history</p>
          </div>
        ) : loading ? (
          <div className="text-center py-8">
            <Loader2 className="h-8 w-8 mx-auto mb-4 animate-spin text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Loading execution history...</p>
          </div>
        ) : error ? (
          <div className="text-center py-8 text-red-600">
            <AlertCircle className="h-8 w-8 mx-auto mb-4" />
            <p className="text-sm">Failed to load execution history</p>
            <p className="text-xs mt-1 text-muted-foreground">{error}</p>
            <button 
              onClick={loadExecutionHistory}
              className="mt-3 px-3 py-1 bg-primary text-primary-foreground rounded-md text-xs hover:bg-primary/90"
            >
              Retry
            </button>
          </div>
        ) : filteredExecutions.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <Clock className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p className="text-sm">
              {filter === 'all' ? 'No workflow runs yet' : `No ${filter} runs found`}
            </p>
            <p className="text-xs mt-1">Execute a workflow to see run history</p>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredExecutions.map((execution) => (
              <div
                key={execution.id}
                className="border border-border rounded-lg p-4 hover:bg-accent/50 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      {getStatusIcon(execution.status)}
                      <h3 className="font-medium text-sm">
                        Workflow {execution.workflowId.slice(0, 8)}
                      </h3>
                      <span className="text-xs text-muted-foreground bg-secondary px-1.5 py-0.5 rounded">
                        {execution.mode}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground">
                      <span>Started {formatRelativeTime(execution.startedAt)}</span>
                      {execution.status !== 'running' && (
                        <span>Duration: {formatDuration(calculateDuration(execution))}</span>
                      )}
                      {execution.status === 'running' && (
                        <span>Running for: {formatDuration(calculateDuration(execution))}</span>
                      )}
                    </div>
                    {execution.status === 'error' && execution.data?.resultData?.error && (
                      <div className="mt-2 p-2 bg-destructive/10 border border-destructive/20 rounded text-xs text-destructive">
                        {execution.data.resultData.error.message || 'Execution failed'}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openExecutionInN8n(execution.id)}
                      className="p-1 hover:bg-accent rounded text-muted-foreground hover:text-foreground"
                      title="View in n8n"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Filter Options */}
      {executions.length > 0 && (
        <div className="border-t border-border pt-4">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Filter:</span>
            <button 
              onClick={() => setFilter('all')}
              className={`px-2 py-1 rounded text-xs ${
                filter === 'all' 
                  ? 'bg-primary text-primary-foreground' 
                  : 'hover:bg-accent'
              }`}
            >
              All ({executions.length})
            </button>
            <button 
              onClick={() => setFilter('success')}
              className={`px-2 py-1 rounded text-xs ${
                filter === 'success' 
                  ? 'bg-primary text-primary-foreground' 
                  : 'hover:bg-accent'
              }`}
            >
              Success ({executions.filter(e => e.status === 'success').length})
            </button>
            <button 
              onClick={() => setFilter('error')}
              className={`px-2 py-1 rounded text-xs ${
                filter === 'error' 
                  ? 'bg-primary text-primary-foreground' 
                  : 'hover:bg-accent'
              }`}
            >
              Error ({executions.filter(e => e.status === 'error').length})
            </button>
            <button 
              onClick={() => setFilter('running')}
              className={`px-2 py-1 rounded text-xs ${
                filter === 'running' 
                  ? 'bg-primary text-primary-foreground' 
                  : 'hover:bg-accent'
              }`}
            >
              Running ({executions.filter(e => e.status === 'running').length})
            </button>
          </div>
        </div>
      )}

      {/* Clear History Confirmation Dialog */}
      {showClearConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-background border border-border rounded-lg p-6 max-w-sm w-full mx-4">
            <div className="flex items-center gap-3 mb-4">
              <AlertCircle className="h-5 w-5 text-orange-500" />
              <h3 className="font-semibold">Clear Execution History</h3>
            </div>
            <p className="text-sm text-muted-foreground mb-6">
              Are you sure you want to clear all execution history from the local view? This will only clear the history from this extension, not from your n8n server.
            </p>
            <div className="flex items-center gap-3 justify-end">
              <button
                onClick={cancelClearHistory}
                className="px-3 py-1.5 text-sm border border-border rounded hover:bg-accent"
              >
                Cancel
              </button>
              <button
                onClick={confirmClearHistory}
                className="px-3 py-1.5 text-sm bg-destructive text-destructive-foreground rounded hover:bg-destructive/90"
              >
                Clear History
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}