import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { 
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { 
  Play, 
  Edit3, 
  Trash2, 
  MoreHorizontal,
  CheckCircle,
  XCircle,
  Clock,
  AlertCircle
} from 'lucide-react'
import { Schedule } from '@/types'

interface SchedulesTableProps {
  schedules: Schedule[]
  loading?: boolean
  onEdit: (schedule: Schedule) => void
  onDelete: (scheduleId: string) => void
  onToggle: (scheduleId: string, enabled: boolean) => void
  onRunNow: (scheduleId: string) => void
}

export function SchedulesTable({
  schedules,
  loading = false,
  onEdit,
  onDelete,
  onToggle,
  onRunNow
}: SchedulesTableProps) {
  const [actionLoading, setActionLoading] = useState<string | null>(null)

  const formatInterval = (seconds: number) => {
    if (seconds < 60) return `${seconds}s`
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`
    return `${Math.floor(seconds / 86400)}d`
  }

  const formatNextRun = (timestamp: number | null | undefined) => {
    if (!timestamp) return 'Disabled'
    
    const now = Date.now()
    const diff = timestamp - now
    
    if (diff <= 0) return 'Overdue'
    if (diff < 60000) return 'Soon'
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m`
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h`
    return `${Math.floor(diff / 86400000)}d`
  }

  const formatLastRun = (timestamp: number | null | undefined) => {
    if (!timestamp) return 'Never'
    
    const now = Date.now()
    const diff = now - timestamp
    
    if (diff < 60000) return 'Just now'
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`
    return `${Math.floor(diff / 86400000)}d ago`
  }

  const getStatusIcon = (status?: string) => {
    switch (status) {
      case 'success':
        return <CheckCircle className="h-4 w-4 text-green-500" />
      case 'error':
        return <XCircle className="h-4 w-4 text-red-500" />
      default:
        return <Clock className="h-4 w-4 text-muted-foreground" />
    }
  }

  const handleToggle = async (schedule: Schedule) => {
    setActionLoading(schedule.id)
    try {
      await onToggle(schedule.id, !schedule.enabled)
    } finally {
      setActionLoading(null)
    }
  }

  const handleRunNow = async (scheduleId: string) => {
    setActionLoading(scheduleId)
    try {
      await onRunNow(scheduleId)
    } finally {
      setActionLoading(null)
    }
  }

  const handleDelete = async (scheduleId: string) => {
    setActionLoading(scheduleId)
    try {
      await onDelete(scheduleId)
    } finally {
      setActionLoading(null)
    }
  }

  if (schedules.length === 0) {
    return null
  }

  return (
    <div className="border border-border rounded-lg">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Schedule</TableHead>
            <TableHead>Interval</TableHead>
            <TableHead>Next Run</TableHead>
            <TableHead>Last Run</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="w-[100px]">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {schedules.map((schedule) => {
            const isOverdue = schedule.nextRunAt && schedule.nextRunAt < Date.now()
            
            return (
              <TableRow key={schedule.id}>
                <TableCell>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${schedule.enabled ? 'bg-green-500' : 'bg-gray-400'}`} />
                      <span className="font-medium text-sm">
                        {schedule.workflowRef?.id ? 'Workflow' : 'Manual Webhook'}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {schedule.workflowRef?.id || 'Custom webhook URL'}
                    </div>
                  </div>
                </TableCell>
                
                <TableCell>
                  <Badge variant="outline" className="text-xs">
                    Every {formatInterval(schedule.intervalSec)}
                  </Badge>
                </TableCell>
                
                <TableCell>
                  <div className="flex items-center gap-2">
                    {isOverdue && <AlertCircle className="h-3 w-3 text-red-500" />}
                    <span className={`text-sm ${isOverdue ? 'text-red-600' : 'text-muted-foreground'}`}>
                      {formatNextRun(schedule.nextRunAt)}
                    </span>
                  </div>
                  {schedule.nextRunAt && (
                    <div className="text-xs text-muted-foreground">
                      {new Date(schedule.nextRunAt).toLocaleString()}
                    </div>
                  )}
                </TableCell>
                
                <TableCell>
                  <div className="flex items-center gap-2">
                    {getStatusIcon(schedule.lastRunStatus)}
                    <span className="text-sm text-muted-foreground">
                      {formatLastRun(schedule.lastRunAt)}
                    </span>
                  </div>
                  {schedule.lastRunLatencyMs && (
                    <div className="text-xs text-muted-foreground">
                      {schedule.lastRunLatencyMs}ms latency
                    </div>
                  )}
                </TableCell>
                
                <TableCell>
                  <Switch
                    checked={schedule.enabled}
                    onCheckedChange={() => handleToggle(schedule)}
                    disabled={actionLoading === schedule.id || loading}
                  />
                </TableCell>
                
                <TableCell>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRunNow(schedule.id)}
                      disabled={!schedule.enabled || actionLoading === schedule.id}
                      className="h-8 w-8 p-0"
                      title="Run Now"
                    >
                      <Play className="h-3 w-3" />
                    </Button>
                    
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="h-8 w-8 p-0"
                          disabled={actionLoading === schedule.id}
                        >
                          <MoreHorizontal className="h-3 w-3" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-36">
                        <DropdownMenuItem onClick={() => onEdit(schedule)}>
                          <Edit3 className="mr-2 h-4 w-4" />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => handleRunNow(schedule.id)}>
                          <Play className="mr-2 h-4 w-4" />
                          Run Now
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => handleDelete(schedule.id)}
                          className="text-red-600 dark:text-red-400"
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}