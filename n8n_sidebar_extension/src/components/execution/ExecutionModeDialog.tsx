import { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import {
  Monitor,
  Cloud,
  Zap,
  Clock,
  Activity,
  Settings,
  TrendingUp,
  AlertCircle,
  CheckCircle
} from 'lucide-react'
import { ExecutionModeService, ExecutionMode } from '@/lib/services/execution-mode-service'
import { formatDuration } from '@/lib/utils/date'

interface ExecutionModeDialogProps {
  isOpen: boolean
  onClose: () => void
  onModeSelect: (mode: ExecutionMode) => void
  workflowId?: string
  serverId: string
  estimatedDuration?: number
}

export function ExecutionModeDialog({
  isOpen,
  onClose,
  onModeSelect,
  workflowId,
  serverId,
  estimatedDuration
}: ExecutionModeDialogProps) {
  const [selectedMode, setSelectedMode] = useState<ExecutionMode>('background')
  const [currentMode, setCurrentMode] = useState<ExecutionMode>('background')
  const [recommendation, setRecommendation] = useState<{
    mode: ExecutionMode
    confidence: number
    reason: string
  } | null>(null)
  const [stats, setStats] = useState<{
    foregroundCount: number
    backgroundCount: number
    averageForegroundDuration: number
    averageBackgroundDuration: number
  } | null>(null)
  const [rememberChoice, setRememberChoice] = useState(false)
  const [executionModeService] = useState(() => new ExecutionModeService())

  useEffect(() => {
    if (isOpen) {
      loadData()
    }
  }, [isOpen, workflowId, serverId])

  const loadData = async () => {
    try {
      // Get current effective mode
      const current = await executionModeService.getExecutionMode({
        workflowId,
        serverId
      })
      setCurrentMode(current)
      setSelectedMode(current)

      // Get recommendation
      const rec = await executionModeService.getRecommendedMode({
        workflowId,
        serverId
      })
      setRecommendation(rec)

      // Get stats
      const executionStats = await executionModeService.getExecutionStats()
      setStats(executionStats)
    } catch (error) {
      console.error('Failed to load execution mode data:', error)
    }
  }

  const handleModeSelect = async () => {
    try {
      // Save workflow override if remember choice is enabled
      if (rememberChoice && workflowId) {
        await executionModeService.setWorkflowExecutionMode(workflowId, selectedMode)
      }

      onModeSelect(selectedMode)
      onClose()
    } catch (error) {
      console.error('Failed to save execution mode:', error)
      // Still proceed with the selection
      onModeSelect(selectedMode)
      onClose()
    }
  }

  const getModeIcon = (mode: ExecutionMode) => {
    return mode === 'foreground' ? (
      <Monitor className="h-5 w-5" />
    ) : (
      <Cloud className="h-5 w-5" />
    )
  }

  const getModeFeatures = (mode: ExecutionMode) => {
    if (mode === 'foreground') {
      return [
        { icon: Zap, text: 'Immediate feedback', positive: true },
        { icon: Clock, text: 'Blocks UI until complete', positive: false },
        { icon: Activity, text: 'Real-time progress', positive: true },
        { icon: AlertCircle, text: 'Must keep panel open', positive: false }
      ]
    } else {
      return [
        { icon: Cloud, text: 'Non-blocking execution', positive: true },
        { icon: Activity, text: 'Background processing', positive: true },
        { icon: CheckCircle, text: 'Persistent across tabs', positive: true },
        { icon: Clock, text: 'Requires progress tracking', positive: false }
      ]
    }
  }

  const shouldShowWarning = (mode: ExecutionMode) => {
    if (mode === 'foreground' && estimatedDuration && estimatedDuration > 30000) {
      return 'Long-running operations may cause UI blocking'
    }
    if (mode === 'background' && estimatedDuration && estimatedDuration < 5000) {
      return 'Quick operations may complete faster in foreground mode'
    }
    return null
  }

  const renderModeCard = (mode: ExecutionMode) => {
    const info = executionModeService.getExecutionModeInfo(mode)
    const isSelected = selectedMode === mode
    const isRecommended = recommendation?.mode === mode
    const features = getModeFeatures(mode)
    const warning = shouldShowWarning(mode)

    return (
      <Card 
        key={mode}
        className={`cursor-pointer transition-all ${
          isSelected ? 'ring-2 ring-primary shadow-md' : 'hover:shadow-sm'
        }`}
        onClick={() => setSelectedMode(mode)}
      >
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {getModeIcon(mode)}
              <CardTitle className="text-base">{info.label}</CardTitle>
              {info.badge && (
                <Badge variant="secondary" className="text-xs">
                  {info.badge}
                </Badge>
              )}
              {isRecommended && (
                <Badge variant="default" className="text-xs">
                  <TrendingUp className="h-3 w-3 mr-1" />
                  Recommended
                </Badge>
              )}
            </div>
            <div className={`w-4 h-4 rounded-full border-2 ${
              isSelected ? 'bg-primary border-primary' : 'border-muted-foreground'
            }`}>
              {isSelected && <div className="w-full h-full rounded-full bg-white scale-50" />}
            </div>
          </div>
          <CardDescription className="text-sm">
            {info.description}
          </CardDescription>
        </CardHeader>
        
        <CardContent className="pt-0">
          <div className="space-y-2">
            {features.map((feature, index) => (
              <div key={index} className="flex items-center gap-2 text-sm">
                <feature.icon className={`h-4 w-4 ${
                  feature.positive ? 'text-green-600' : 'text-orange-600'
                }`} />
                <span className={feature.positive ? '' : 'text-muted-foreground'}>
                  {feature.text}
                </span>
              </div>
            ))}
            
            {warning && (
              <div className="flex items-start gap-2 p-2 bg-orange-50 dark:bg-orange-950/20 rounded text-sm">
                <AlertCircle className="h-4 w-4 text-orange-600 mt-0.5" />
                <span className="text-orange-800 dark:text-orange-200">
                  {warning}
                </span>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            Choose Execution Mode
          </DialogTitle>
          <DialogDescription>
            Select how this workflow should be executed. You can change this setting anytime.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Current Mode Info */}
          {currentMode !== selectedMode && (
            <div className="p-3 bg-blue-50 dark:bg-blue-950/20 rounded-lg">
              <p className="text-sm text-blue-800 dark:text-blue-200">
                Current default mode: <strong>{currentMode}</strong>
                {workflowId && ' (can be overridden for this workflow)'}
              </p>
            </div>
          )}

          {/* Recommendation */}
          {recommendation && (
            <div className="p-3 bg-green-50 dark:bg-green-950/20 rounded-lg">
              <div className="flex items-start gap-2">
                <TrendingUp className="h-4 w-4 text-green-600 mt-0.5" />
                <div className="text-sm">
                  <p className="font-medium text-green-800 dark:text-green-200">
                    Recommended: {recommendation.mode}
                  </p>
                  <p className="text-green-700 dark:text-green-300 mt-1">
                    {recommendation.reason} (confidence: {Math.round(recommendation.confidence * 100)}%)
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Mode Selection */}
          <div className="grid gap-4 md:grid-cols-2">
            {renderModeCard('foreground')}
            {renderModeCard('background')}
          </div>

          {/* Statistics */}
          {stats && (stats.foregroundCount > 0 || stats.backgroundCount > 0) && (
            <div className="space-y-3">
              <Separator />
              <h4 className="text-sm font-medium">Historical Performance</h4>
              <div className="grid gap-4 md:grid-cols-2 text-sm">
                <div className="space-y-2">
                  <p className="font-medium">Foreground Mode</p>
                  <div className="text-muted-foreground">
                    <p>Executions: {stats.foregroundCount}</p>
                    <p>Avg Duration: {formatDuration(stats.averageForegroundDuration)}</p>
                  </div>
                </div>
                <div className="space-y-2">
                  <p className="font-medium">Background Mode</p>
                  <div className="text-muted-foreground">
                    <p>Executions: {stats.backgroundCount}</p>
                    <p>Avg Duration: {formatDuration(stats.averageBackgroundDuration)}</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Remember Choice */}
          {workflowId && (
            <div className="space-y-3">
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="remember-choice" className="text-sm font-medium">
                    Remember for this workflow
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Override the global setting for this specific workflow
                  </p>
                </div>
                <Switch
                  id="remember-choice"
                  checked={rememberChoice}
                  onCheckedChange={setRememberChoice}
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleModeSelect}>
            Execute in {selectedMode} mode
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}