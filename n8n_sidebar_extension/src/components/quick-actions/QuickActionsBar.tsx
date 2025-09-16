import { useState, useCallback, useEffect } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'
import { QuickActionTile } from './QuickActionTile'
import { TileConfigDialog } from './TileConfigDialog'
import { Button } from '@/components/ui/button'
import { Settings, RotateCcw } from 'lucide-react'
import { N8nWorkflow } from '@/lib/services/workflow/workflow-manager'
import { QuickSlot } from '@/types'
import { toast } from '@/components/ui/use-toast'

interface QuickActionsBarProps {
  workflows?: N8nWorkflow[]
  onExecuteTile?: (tileId: number) => Promise<void>
  className?: string
}

export function QuickActionsBar({ workflows = [], onExecuteTile, className = '' }: QuickActionsBarProps) {
  const { quickSlots, updateQuickSlot, reorderQuickSlots, resetQuickSlots } = useExtensionStore()
  const [configTileId, setConfigTileId] = useState<number | null>(null)
  const [draggedTile, setDraggedTile] = useState<number | null>(null)
  const [dragOverTile, setDragOverTile] = useState<number | null>(null)
  const [executingTiles, setExecutingTiles] = useState<Set<number>>(new Set())

  // Register hotkeys for tiles 1-6
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Only handle hotkeys when workflows tab is focused or no input elements are active
      const activeElement = document.activeElement
      const isInputActive = activeElement?.tagName === 'INPUT' || 
                          activeElement?.tagName === 'TEXTAREA' || 
                          activeElement?.getAttribute('contenteditable') === 'true'
      
      if (isInputActive) return

      // Handle number keys 1-6 for quick tile execution
      const key = event.key
      if (key >= '1' && key <= '6' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault()
        const tileNumber = parseInt(key)
        handleTileExecution(tileNumber)
        return
      }

      // Handle Ctrl/Cmd+Enter for future chat submission
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault()
        // TODO: Implement chat submission when chat tab is active
        return
      }

      // Handle Ctrl/Cmd+[ and Ctrl/Cmd+] for tab switching
      if (event.ctrlKey || event.metaKey) {
        if (event.key === '[') {
          event.preventDefault()
          // TODO: Switch to previous tab
          return
        }
        if (event.key === ']') {
          event.preventDefault()
          // TODO: Switch to next tab
          return
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [quickSlots])

  const handleTileExecution = useCallback(async (tileId: number) => {
    const tile = quickSlots.find(t => t.id === tileId)
    if (!tile || !tile.workflowId || !tile.serverId) {
      toast({
        title: "Cannot execute",
        description: `Tile ${tileId} is not configured`,
        variant: "destructive"
      })
      return
    }

    // Check if tile needs confirmation
    if (tile.confirmBeforeRun) {
      const confirmed = window.confirm(`Execute "${tile.title}"?`)
      if (!confirmed) return
    }

    setExecutingTiles(prev => new Set(prev).add(tileId))

    try {
      if (onExecuteTile) {
        await onExecuteTile(tileId)
        toast({
          title: "Execution started",
          description: `"${tile.title}" is running`,
        })
      }
    } catch (error) {
      toast({
        title: "Execution failed",
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: "destructive"
      })
    } finally {
      setExecutingTiles(prev => {
        const newSet = new Set(prev)
        newSet.delete(tileId)
        return newSet
      })
    }
  }, [quickSlots, onExecuteTile])

  const handleDragStart = (tileId: number) => {
    setDraggedTile(tileId)
  }

  const handleDragOver = (e: React.DragEvent, tileId: number) => {
    e.preventDefault()
    setDragOverTile(tileId)
  }

  const handleDragLeave = () => {
    setDragOverTile(null)
  }

  const handleDrop = async (e: React.DragEvent, targetTileId: number) => {
    e.preventDefault()
    
    if (draggedTile === null || draggedTile === targetTileId) return

    try {
      await reorderQuickSlots(draggedTile, targetTileId)
      toast({
        title: "Tiles reordered",
        description: `Moved tile ${draggedTile} to position ${targetTileId}`,
      })
    } catch (error) {
      toast({
        title: "Reorder failed",
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: "destructive"
      })
    }

    setDraggedTile(null)
    setDragOverTile(null)
  }

  const handleDragEnd = () => {
    setDraggedTile(null)
    setDragOverTile(null)
  }

  const handleTileConfig = (tileId: number) => {
    setConfigTileId(tileId)
  }

  const handleConfigSave = async (tileId: number, config: Partial<QuickSlot>) => {
    try {
      await updateQuickSlot(tileId, config)
      setConfigTileId(null)
      toast({
        title: "Tile configured",
        description: `Tile ${tileId} has been updated`,
      })
    } catch (error) {
      toast({
        title: "Configuration failed",
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: "destructive"
      })
    }
  }

  const handleTileRemove = async (tileId: number) => {
    const confirmed = window.confirm(`Remove configuration from tile ${tileId}?`)
    if (!confirmed) return

    try {
      await updateQuickSlot(tileId, {
        title: `Slot ${tileId}`,
        workflowId: undefined,
        serverId: undefined,
        workflowRef: undefined,
        method: undefined,
        headers: undefined,
        defaultBody: undefined,
        confirmBeforeRun: false
      })
      toast({
        title: "Tile cleared",
        description: `Tile ${tileId} has been reset`,
      })
    } catch (error) {
      toast({
        title: "Clear failed",
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: "destructive"
      })
    }
  }

  const handleResetAll = async () => {
    const confirmed = window.confirm('Reset all quick action tiles? This cannot be undone.')
    if (!confirmed) return

    try {
      await resetQuickSlots()
      toast({
        title: "All tiles reset",
        description: "Quick action tiles have been cleared",
      })
    } catch (error) {
      toast({
        title: "Reset failed",
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: "destructive"
      })
    }
  }

  const selectedTile = configTileId ? quickSlots.find(t => t.id === configTileId) : null

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-medium">Quick Actions</h3>
          <p className="text-xs text-muted-foreground">
            Press 1-6 to execute • Right-click to configure
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleResetAll}
            className="h-7 w-7 p-0"
            title="Reset all tiles"
          >
            <RotateCcw className="h-3 w-3" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setConfigTileId(1)}
            className="h-7 w-7 p-0"
            title="Configure tiles"
          >
            <Settings className="h-3 w-3" />
          </Button>
        </div>
      </div>

      {/* Tiles Grid */}
      <div className="grid grid-cols-2 gap-2">
        {quickSlots.slice(0, 6).map((tile) => (
          <QuickActionTile
            key={tile.id}
            tile={tile}
            workflows={workflows}
            isExecuting={executingTiles.has(tile.id)}
            isDragging={draggedTile === tile.id}
            isDragOver={dragOverTile === tile.id}
            onExecute={() => handleTileExecution(tile.id)}
            onConfigure={() => handleTileConfig(tile.id)}
            onRemove={() => handleTileRemove(tile.id)}
            onDragStart={() => handleDragStart(tile.id)}
            onDragOver={(e) => handleDragOver(e, tile.id)}
            onDragLeave={handleDragLeave}
            onDrop={(e) => handleDrop(e, tile.id)}
            onDragEnd={handleDragEnd}
          />
        ))}
      </div>

      {/* Help Text */}
      <div className="text-xs text-muted-foreground space-y-1">
        <p>• Drag tiles to reorder</p>
        <p>• Right-click for tile options</p>
        <p>• Pin workflows from the Workflows tab</p>
      </div>

      {/* Configuration Dialog */}
      {selectedTile && (
        <TileConfigDialog
          isOpen={configTileId !== null}
          onClose={() => setConfigTileId(null)}
          tile={selectedTile}
          workflows={workflows}
          onSave={(config) => handleConfigSave(selectedTile.id, config)}
        />
      )}
    </div>
  )
}