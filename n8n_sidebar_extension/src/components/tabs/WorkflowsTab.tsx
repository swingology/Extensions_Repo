import { useState, useEffect } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'
import { ServerSelector } from '@/components/server/ServerSelector'
import { RunDialog } from '@/components/workflow/RunDialog'
import { QuickActionsBar } from '@/components/quick-actions/QuickActionsBar'
import { WorkflowManager, N8nWorkflow } from '@/lib/services/workflow/workflow-manager'
import { ExecutionService } from '@/lib/services/workflow/execution-service'
import { ActionHandlerService } from '@/lib/services/action-handler-service'
import { useToast } from '@/components/ui/use-toast'
import { Play, Plus, Pin, Search, RefreshCw, AlertCircle, Loader2, CheckCircle, XCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

interface RecentAction {
  id: string
  timestamp: number
  type: 'success' | 'error'
  message: string
  workflowName?: string
}

export function WorkflowsTab() {
  const { getCurrentServer, quickSlots, updateQuickSlot, pinWorkflowToQuickSlot, unpinWorkflowFromQuickSlot, isWorkflowPinned } = useExtensionStore()
  const currentServer = getCurrentServer()
  const { toast } = useToast()
  
  const [workflows, setWorkflows] = useState<N8nWorkflow[]>([])
  const [filteredWorkflows, setFilteredWorkflows] = useState<N8nWorkflow[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedWorkflow, setSelectedWorkflow] = useState<N8nWorkflow | null>(null)
  const [runDialogOpen, setRunDialogOpen] = useState(false)
  const [recentActions, setRecentActions] = useState<RecentAction[]>([])
  
  const workflowManager = new WorkflowManager()
  const executionService = new ExecutionService()
  const actionHandler = new ActionHandlerService()

  const addRecentAction = (action: Omit<RecentAction, 'id' | 'timestamp'>) => {
    const newAction: RecentAction = {
      ...action,
      id: crypto.randomUUID(),
      timestamp: Date.now()
    }
    
    setRecentActions(prev => {
      const updated = [newAction, ...prev].slice(0, 10) // Keep only last 10 actions
      return updated
    })
  }

  const handleRunWorkflow = (workflow: N8nWorkflow) => {
    setSelectedWorkflow(workflow)
    setRunDialogOpen(true)
  }

  const handleQuickTileExecution = async (tileId: number) => {
    const tile = quickSlots.find(s => s.id === tileId)
    if (!tile || !tile.serverId) return
    
    const server = useExtensionStore.getState().servers.find(s => s.id === tile.serverId)
    if (!server) return

    try {
      // Update tile status to running
      await updateQuickSlot(tileId, {
        lastRunAt: Date.now(),
        lastRunStatus: undefined
      })

      let webhookUrl: string | null = null
      
      if (tile.workflowId) {
        // Execute workflow via webhook
        const workflow = workflows.find(w => w.id === tile.workflowId)
        if (workflow) {
          webhookUrl = workflowManager.getWebhookUrl(workflow, server)
        }
      } else if (tile.workflowRef?.webhookUrl) {
        // Execute manual webhook
        webhookUrl = tile.workflowRef.webhookUrl
      }

      if (!webhookUrl) {
        throw new Error('No webhook URL available')
      }

      const result = await executionService.executeWebhook({
        url: webhookUrl,
        method: tile.method || 'POST',
        headers: tile.headers,
        body: tile.defaultBody,
        server,
        workflowId: tile.workflowId,
        workflowName: workflows.find(w => w.id === tile.workflowId)?.name
      })

      // Update tile with execution result
      await updateQuickSlot(tileId, {
        lastRunStatus: result.success ? 'success' : 'error',
        lastRunCode: result.status
      })

      if (!result.success) {
        throw new Error(result.error || `HTTP ${result.status}: ${result.statusText}`)
      }

      // Handle extension actions from the workflow response
      if (result.extensionActions) {
        try {
          await actionHandler.handleExtensionActions(result.extensionActions)
          
          // Show notifications via toast system as well
          if (result.extensionActions.notifications) {
            result.extensionActions.notifications.forEach(notification => {
              toast({
                title: notification.title,
                description: notification.message,
                variant: notification.type === 'error' ? 'destructive' : 'default'
              })
            })
          }

          // Add to recent actions
          const workflowName = workflows.find(w => w.id === tile.workflowId)?.name || 'Manual Webhook'
          addRecentAction({
            type: 'success',
            message: `Workflow executed with ${result.extensionActions.notifications?.length || 0} notifications and ${result.extensionActions.browserActions?.length || 0} browser actions`,
            workflowName
          })
        } catch (actionError) {
          console.error('Failed to handle extension actions:', actionError)
          addRecentAction({
            type: 'error',
            message: `Failed to execute extension actions: ${actionError instanceof Error ? actionError.message : 'Unknown error'}`,
            workflowName: workflows.find(w => w.id === tile.workflowId)?.name || 'Manual Webhook'
          })
        }
      } else {
        // Standard success without extension actions
        const workflowName = workflows.find(w => w.id === tile.workflowId)?.name || 'Manual Webhook'
        addRecentAction({
          type: 'success',
          message: `Workflow executed successfully`,
          workflowName
        })
      }

    } catch (error) {
      // Update tile with error status
      await updateQuickSlot(tileId, {
        lastRunStatus: 'error'
      })
      
      // Add error to recent actions
      const workflowName = workflows.find(w => w.id === tile.workflowId)?.name || 'Manual Webhook'
      addRecentAction({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unknown execution error',
        workflowName
      })
      
      throw error
    }
  }

  const loadWorkflows = async () => {
    if (!currentServer) {
      setWorkflows([])
      setFilteredWorkflows([])
      setError(null)
      return
    }

    setLoading(true)
    setError(null)
    
    try {
      console.log('UI: Loading workflows for server:', currentServer.id)
      const result = await workflowManager.fetchWorkflows(currentServer, { useCache: true })
      console.log('UI: Received workflows from manager:', result)
      console.log('UI: Workflows count:', result.length)
      console.log('UI: First workflow:', result[0])
      console.log('UI: Setting workflows state...')
      setWorkflows(result)
      setFilteredWorkflows(result)
      console.log('UI: State set successfully')
    } catch (error) {
      console.error('UI: Failed to load workflows:', error)
      const errorMessage = error instanceof Error ? error.message : 'Failed to load workflows'
      setError(errorMessage)
      setWorkflows([])
      setFilteredWorkflows([])
    } finally {
      setLoading(false)
    }
  }

  const handleRefresh = async () => {
    if (!currentServer) return
    
    try {
      const result = await workflowManager.fetchWorkflows(currentServer, { useCache: false })
      setWorkflows(result)
      setFilteredWorkflows(result)
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to refresh workflows'
      setError(errorMessage)
    }
  }

  const handleSearch = (query: string) => {
    setSearchQuery(query)
    if (!query.trim()) {
      setFilteredWorkflows(workflows)
      return
    }

    const filtered = workflows.filter(workflow => 
      workflow.name.toLowerCase().includes(query.toLowerCase()) ||
      workflow.tags?.some(tag => tag.toLowerCase().includes(query.toLowerCase()))
    )
    setFilteredWorkflows(filtered)
  }

  const handleTogglePin = async (workflow: N8nWorkflow) => {
    if (!currentServer) return
    
    const isPinned = isWorkflowPinned(workflow.id)
    
    try {
      if (isPinned) {
        await unpinWorkflowFromQuickSlot(workflow.id)
        toast({
          title: "Workflow unpinned",
          description: `"${workflow.name}" removed from Quick Actions`,
        })
      } else {
        const slotId = await pinWorkflowToQuickSlot(workflow.id, currentServer.id, workflow)
        if (slotId) {
          toast({
            title: "Workflow pinned",
            description: `"${workflow.name}" added to Quick Action ${slotId}`,
          })
        } else {
          toast({
            title: "Pin failed",
            description: "All Quick Action slots are full",
            variant: "destructive"
          })
        }
      }
    } catch (error) {
      toast({
        title: "Pin operation failed",
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: "destructive"
      })
    }
  }

  useEffect(() => {
    console.log('UI: workflows state changed:', workflows.length)
    console.log('UI: workflows state content:', workflows)
  }, [workflows])

  useEffect(() => {
    console.log('UI: filteredWorkflows state changed:', filteredWorkflows.length)
    console.log('UI: filteredWorkflows state content:', filteredWorkflows)
  }, [filteredWorkflows])

  useEffect(() => {
    loadWorkflows()
  }, [currentServer])

  useEffect(() => {
    handleSearch(searchQuery)
  }, [workflows, searchQuery])

  return (
    <div className="space-y-4">
      {/* Quick Actions Bar */}
      <QuickActionsBar 
        workflows={workflows}
        onExecuteTile={handleQuickTileExecution}
      />

      {/* Recent Actions */}
      {recentActions.length > 0 && (
        <div className="border border-border rounded-lg p-3">
          <h4 className="text-xs font-medium mb-2 text-muted-foreground">Recent Actions</h4>
          <div className="space-y-2 max-h-32 overflow-y-auto">
            {recentActions.slice(0, 5).map((action) => (
              <div key={action.id} className="flex items-start gap-2 text-xs">
                <div className="flex-shrink-0 mt-0.5">
                  {action.type === 'success' ? (
                    <CheckCircle className="h-3 w-3 text-green-600" />
                  ) : (
                    <XCircle className="h-3 w-3 text-red-600" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    {action.workflowName && (
                      <span className="font-medium text-foreground truncate">
                        {action.workflowName}
                      </span>
                    )}
                    <span className="text-muted-foreground">
                      {new Date(action.timestamp).toLocaleTimeString([], { 
                        hour: '2-digit', 
                        minute: '2-digit' 
                      })}
                    </span>
                  </div>
                  <p className="text-muted-foreground truncate">{action.message}</p>
                </div>
              </div>
            ))}
          </div>
          {recentActions.length > 5 && (
            <button 
              onClick={() => setRecentActions([])}
              className="text-xs text-muted-foreground hover:text-foreground mt-2"
            >
              Clear all ({recentActions.length})
            </button>
          )}
        </div>
      )}

      {/* Server Selector */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">Active Server</h3>
        <div className="flex items-center gap-2">
          {currentServer && (
            <button
              onClick={handleRefresh}
              disabled={loading}
              className="p-1.5 hover:bg-accent rounded-md text-muted-foreground hover:text-foreground disabled:opacity-50"
              title="Refresh Workflows"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            </button>
          )}
          <ServerSelector size="sm" />
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-3 w-3 text-muted-foreground" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => handleSearch(e.target.value)}
          placeholder="Search workflows..."
          className="w-full pl-9 pr-3 py-2 border border-border rounded-lg bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {searchQuery && (
          <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
            <button
              onClick={() => handleSearch('')}
              className="text-muted-foreground hover:text-foreground"
            >
              ×
            </button>
          </div>
        )}
      </div>

      {/* Workflows List */}
      {!currentServer ? (
        <div className="text-center py-8 text-muted-foreground">
          <Play className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p className="text-sm">No server selected</p>
          <p className="text-xs mt-1">Configure a server first to see workflows</p>
        </div>
      ) : loading ? (
        <div className="text-center py-8">
          <Loader2 className="h-8 w-8 mx-auto mb-4 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Loading workflows...</p>
        </div>
      ) : error ? (
        <div className="text-center py-8 text-red-600">
          <AlertCircle className="h-8 w-8 mx-auto mb-4" />
          <p className="text-sm">Failed to load workflows</p>
          <p className="text-xs mt-1 text-muted-foreground">{error}</p>
          <button 
            onClick={loadWorkflows}
            className="mt-3 px-3 py-1 bg-primary text-primary-foreground rounded-md text-xs hover:bg-primary/90"
          >
            Retry
          </button>
        </div>
      ) : (console.log('UI: Rendering workflows. filteredWorkflows.length:', filteredWorkflows.length, 'workflows:', filteredWorkflows), filteredWorkflows.length === 0) ? (
        <div className="text-center py-8 text-muted-foreground">
          <Search className="h-8 w-8 mx-auto mb-4 opacity-50" />
          <p className="text-sm">
            {searchQuery ? 'No workflows match your search' : 'No workflows found'}
          </p>
          <p className="text-xs mt-1">
            {searchQuery 
              ? `Try searching for "${searchQuery.slice(0, 20)}${searchQuery.length > 20 ? '...' : ''}"` 
              : 'Create workflows in n8n to see them here'
            }
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredWorkflows.map((workflow) => (
            <div
              key={workflow.id}
              className="border border-border rounded-lg p-4 hover:bg-accent/50 transition-colors"
            >
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${workflow.active ? 'bg-green-500' : 'bg-gray-400'}`} />
                    <h3 className="font-medium text-sm">{workflow.name}</h3>
                  </div>
                  {workflow.tags && workflow.tags.length > 0 && (
                    <div className="flex items-center gap-1 mt-2">
                      {workflow.tags.slice(0, 3).map((tag) => (
                        <span
                          key={tag}
                          className="px-1.5 py-0.5 bg-secondary text-secondary-foreground rounded text-xs"
                        >
                          {tag}
                        </span>
                      ))}
                      {workflow.tags.length > 3 && (
                        <span className="text-xs text-muted-foreground">
                          +{workflow.tags.length - 3}
                        </span>
                      )}
                    </div>
                  )}
                  {workflow.updatedAt && (
                    <p className="text-xs text-muted-foreground mt-1">
                      Updated {new Date(workflow.updatedAt).toLocaleDateString()}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleTogglePin(workflow)}
                    className={cn(
                      "p-2 hover:bg-accent rounded-md transition-colors",
                      isWorkflowPinned(workflow.id) 
                        ? "text-primary bg-primary/10 hover:bg-primary/20" 
                        : "text-muted-foreground hover:text-foreground"
                    )}
                    title={isWorkflowPinned(workflow.id) ? "Unpin from Quick Actions" : "Pin to Quick Actions"}
                  >
                    <Pin 
                      className="h-3 w-3" 
                      fill={isWorkflowPinned(workflow.id) ? "currentColor" : "none"}
                    />
                  </button>
                  <button
                    onClick={() => handleRunWorkflow(workflow)}
                    disabled={!workflow.active}
                    className="p-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
                    title={workflow.active ? "Run Workflow" : "Workflow is inactive"}
                  >
                    <Play className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Manual Webhook */}
      <div className="border-t border-border pt-4">
        <button 
          onClick={() => {
            setSelectedWorkflow(null)
            setRunDialogOpen(true)
          }}
          className="w-full flex items-center justify-center gap-2 p-3 border border-dashed border-border rounded-lg hover:bg-accent/50 transition-colors text-sm text-muted-foreground"
        >
          <Plus className="h-4 w-4" />
          Add Manual Webhook
        </button>
      </div>

      {/* Run Dialog */}
      <RunDialog
        isOpen={runDialogOpen}
        onClose={() => {
          setRunDialogOpen(false)
          setSelectedWorkflow(null)
        }}
        workflow={selectedWorkflow || undefined}
        serverId={currentServer?.id}
      />
    </div>
  )
}