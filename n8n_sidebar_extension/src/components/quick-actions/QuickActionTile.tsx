import React from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { 
  Play, 
  Loader2, 
  CheckCircle, 
  XCircle, 
  Clock, 
  Settings, 
  Trash2, 
  Pin,
  GripVertical,
  AlertCircle
} from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  ContextMenuSeparator,
} from '@/components/ui/context-menu'
import { QuickSlot } from '@/types'
import { N8nWorkflow } from '@/lib/services/workflow/workflow-manager'
import { cn } from '@/lib/utils'

interface QuickActionTileProps {
  tile: QuickSlot
  workflows?: N8nWorkflow[]
  isExecuting?: boolean
  isDragging?: boolean
  isDragOver?: boolean
  onExecute?: () => void
  onConfigure?: () => void
  onRemove?: () => void
  onDragStart?: () => void
  onDragOver?: (e: React.DragEvent) => void
  onDragLeave?: () => void
  onDrop?: (e: React.DragEvent) => void
  onDragEnd?: () => void
}

export function QuickActionTile({
  tile,
  workflows = [],
  isExecuting = false,
  isDragging = false,
  isDragOver = false,
  onExecute,
  onConfigure,
  onRemove,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd
}: QuickActionTileProps) {
  const { servers } = useExtensionStore()

  const isConfigured = tile.workflowId && tile.serverId
  const workflow = workflows.find(w => w.id === tile.workflowId)
  const server = servers.find(s => s.id === tile.serverId)
  const isWorkflowActive = workflow?.active ?? true
  const isServerOnline = server?.connectionStatus === 'online'

  // Calculate status
  const getStatusInfo = () => {
    if (isExecuting) {
      return { icon: Loader2, color: 'text-blue-500', text: 'Running' }
    }
    
    if (!isConfigured) {
      return { icon: null, color: 'text-muted-foreground', text: 'Empty' }
    }

    if (!workflow) {
      return { icon: AlertCircle, color: 'text-red-500', text: 'Workflow not found' }
    }

    if (!server) {
      return { icon: AlertCircle, color: 'text-red-500', text: 'Server not found' }
    }

    if (!isWorkflowActive) {
      return { icon: AlertCircle, color: 'text-yellow-500', text: 'Workflow inactive' }
    }

    if (!isServerOnline) {
      return { icon: AlertCircle, color: 'text-yellow-500', text: 'Server offline' }
    }

    // Show last run status
    if (tile.lastRunStatus === 'success') {
      return { icon: CheckCircle, color: 'text-green-500', text: 'Last run: Success' }
    }
    
    if (tile.lastRunStatus === 'error') {
      return { icon: XCircle, color: 'text-red-500', text: 'Last run: Failed' }
    }

    return { icon: Clock, color: 'text-muted-foreground', text: 'Ready' }
  }

  const statusInfo = getStatusInfo()
  const canExecute = isConfigured && workflow && server && isWorkflowActive && !isExecuting

  const handleExecuteClick = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (canExecute && onExecute) {
      onExecute()
    }
  }

  const formatLastRunTime = () => {
    if (!tile.lastRunAt) return null
    const now = Date.now()
    const diff = now - tile.lastRunAt
    const minutes = Math.floor(diff / (1000 * 60))
    const hours = Math.floor(minutes / 60)
    const days = Math.floor(hours / 24)

    if (days > 0) return `${days}d ago`
    if (hours > 0) return `${hours}h ago`
    if (minutes > 0) return `${minutes}m ago`
    return 'Just now'
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          className={cn(
            "relative group border border-border rounded-lg p-3 transition-all cursor-pointer",
            "hover:bg-accent/50 hover:border-accent-foreground/20",
            isDragging && "opacity-50 rotate-2 scale-105",
            isDragOver && "border-primary bg-primary/5 scale-[1.02]",
            !isConfigured && "border-dashed",
            isExecuting && "bg-blue-50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-800"
          )}
          draggable={isConfigured ? true : false}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          onDragEnd={onDragEnd}
          onClick={isConfigured ? handleExecuteClick : onConfigure}
        >
          {/* Drag Handle */}
          <div className="absolute top-1 left-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <GripVertical className="h-3 w-3 text-muted-foreground" />
          </div>

          {/* Tile Number and Pin Indicator */}
          <div className="absolute top-2 right-2 flex items-center gap-1">
            {tile.isPinned && (
              <Pin className="h-3 w-3 text-primary" fill="currentColor" />
            )}
            <Badge 
              variant="outline" 
              className={cn(
                "h-5 w-5 p-0 flex items-center justify-center text-xs font-mono",
                isExecuting && "bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300",
                tile.isPinned && "border-primary/50 bg-primary/5"
              )}
            >
              {tile.id}
            </Badge>
          </div>

          {/* Content */}
          <div className="space-y-2">
            {/* Title */}
            <div className="pr-6">
              <h4 className={cn(
                "font-medium text-sm leading-tight",
                !isConfigured && "text-muted-foreground"
              )}>
                {isConfigured ? (workflow?.name || tile.title) : `Slot ${tile.id}`}
              </h4>
              <div className="flex items-center gap-1 mt-1">
                {tile.confirmBeforeRun && (
                  <Badge variant="secondary" className="text-xs">
                    Confirm
                  </Badge>
                )}
                {tile.isPinned && (
                  <Badge variant="outline" className="text-xs border-primary/50 text-primary">
                    Pinned
                  </Badge>
                )}
              </div>
            </div>

            {/* Status */}
            <div className="flex items-center gap-1">
              {statusInfo.icon && (
                <statusInfo.icon 
                  className={cn(
                    "h-3 w-3",
                    statusInfo.color,
                    isExecuting && "animate-spin"
                  )} 
                />
              )}
              <span className={cn("text-xs", statusInfo.color)}>
                {statusInfo.text}
              </span>
            </div>

            {/* Server and last run info */}
            {isConfigured && (
              <div className="space-y-1">
                {server && (
                  <p className="text-xs text-muted-foreground truncate">
                    {server.name}
                  </p>
                )}
                {tile.lastRunAt && (
                  <p className="text-xs text-muted-foreground">
                    {formatLastRunTime()}
                  </p>
                )}
              </div>
            )}

            {/* Execute Button */}
            {isConfigured && (
              <Button
                size="sm"
                disabled={!canExecute}
                onClick={handleExecuteClick}
                className={cn(
                  "h-7 w-full text-xs",
                  isExecuting && "bg-blue-600 hover:bg-blue-700"
                )}
              >
                {isExecuting ? (
                  <Loader2 className="h-3 w-3 animate-spin mr-1" />
                ) : (
                  <Play className="h-3 w-3 mr-1" />
                )}
                {isExecuting ? 'Running...' : 'Execute'}
              </Button>
            )}

            {/* Empty State */}
            {!isConfigured && (
              <div className="text-center py-2">
                <Pin className="h-6 w-6 mx-auto mb-2 text-muted-foreground" />
                <p className="text-xs text-muted-foreground">
                  Click to configure
                </p>
              </div>
            )}
          </div>
        </div>
      </ContextMenuTrigger>

      <ContextMenuContent className="w-48">
        <ContextMenuItem onClick={onConfigure}>
          <Settings className="mr-2 h-4 w-4" />
          Configure
        </ContextMenuItem>
        
        {isConfigured && (
          <>
            <ContextMenuItem 
              onClick={handleExecuteClick}
              disabled={!canExecute}
            >
              <Play className="mr-2 h-4 w-4" />
              Execute Now
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem 
              onClick={onRemove}
              className="text-red-600 dark:text-red-400"
            >
              <Trash2 className="mr-2 h-4 w-4" />
              Clear Tile
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}