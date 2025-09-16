import { useState, useEffect } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { QuickSlot } from '@/types'
import { N8nWorkflow, WorkflowManager } from '@/lib/services/workflow/workflow-manager'
import { Save, X } from 'lucide-react'

interface TileConfigDialogProps {
  isOpen: boolean
  onClose: () => void
  tile: QuickSlot
  workflows?: N8nWorkflow[]
  onSave: (config: Partial<QuickSlot>) => void
}

export function TileConfigDialog({
  isOpen,
  onClose,
  tile,
  workflows = [],
  onSave
}: TileConfigDialogProps) {
  const { servers } = useExtensionStore()
  const [config, setConfig] = useState<Partial<QuickSlot>>({})
  const [customHeaders, setCustomHeaders] = useState<Record<string, string>>({})
  const [headerKey, setHeaderKey] = useState('')
  const [headerValue, setHeaderValue] = useState('')

  const workflowManager = new WorkflowManager()

  useEffect(() => {
    if (isOpen) {
      setConfig({
        title: tile.title,
        serverId: tile.serverId,
        workflowId: tile.workflowId,
        workflowRef: tile.workflowRef,
        method: tile.method || 'POST',
        defaultBody: tile.defaultBody || '',
        confirmBeforeRun: tile.confirmBeforeRun || false
      })
      setCustomHeaders(tile.headers || {})
    }
  }, [isOpen, tile])

  const selectedServer = servers.find(s => s.id === config.serverId)
  const selectedWorkflow = workflows.find(w => w.id === config.workflowId)
  const availableWorkflows = workflows.filter(w => w.active)

  const handleServerChange = (serverId: string) => {
    setConfig(prev => ({
      ...prev,
      serverId,
      workflowId: undefined, // Reset workflow when server changes
      workflowRef: undefined
    }))
  }

  const handleWorkflowChange = (workflowId: string) => {
    const workflow = workflows.find(w => w.id === workflowId)
    const server = servers.find(s => s.id === config.serverId)
    
    if (workflow && server) {
      const webhookUrl = workflowManager.getWebhookUrl(workflow, server)
      
      setConfig(prev => ({
        ...prev,
        workflowId,
        title: workflow.name,
        workflowRef: {
          id: workflowId,
          webhookUrl: webhookUrl || undefined
        }
      }))
    }
  }

  const handleManualWebhookChange = (url: string) => {
    setConfig(prev => ({
      ...prev,
      workflowId: undefined,
      title: prev.title || 'Manual Webhook',
      workflowRef: {
        webhookUrl: url
      }
    }))
  }

  const addCustomHeader = () => {
    if (headerKey.trim() && headerValue.trim()) {
      setCustomHeaders(prev => ({
        ...prev,
        [headerKey.trim()]: headerValue.trim()
      }))
      setHeaderKey('')
      setHeaderValue('')
    }
  }

  const removeCustomHeader = (key: string) => {
    setCustomHeaders(prev => {
      const newHeaders = { ...prev }
      delete newHeaders[key]
      return newHeaders
    })
  }

  const handleSave = () => {
    const finalConfig = {
      ...config,
      headers: Object.keys(customHeaders).length > 0 ? customHeaders : undefined
    }
    
    onSave(finalConfig)
  }

  const isValid = () => {
    return (config.serverId && (config.workflowId || config.workflowRef?.webhookUrl)) ||
           config.workflowRef?.webhookUrl
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Configure Quick Action Tile {tile.id}</DialogTitle>
          <DialogDescription>
            Set up a workflow or webhook to execute with one click
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="workflow" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="workflow">Workflow</TabsTrigger>
            <TabsTrigger value="webhook">Manual Webhook</TabsTrigger>
          </TabsList>

          <TabsContent value="workflow" className="space-y-4">
            {/* Server Selection */}
            <div className="space-y-2">
              <Label htmlFor="server">Server</Label>
              <Select value={config.serverId || ''} onValueChange={handleServerChange}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a server" />
                </SelectTrigger>
                <SelectContent>
                  {servers.map((server) => (
                    <SelectItem key={server.id} value={server.id}>
                      <div className="flex items-center gap-2">
                        <span>{server.name}</span>
                        <Badge 
                          variant={server.connectionStatus === 'online' ? 'default' : 'secondary'}
                          className="text-xs"
                        >
                          {server.connectionStatus || 'unknown'}
                        </Badge>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Workflow Selection */}
            <div className="space-y-2">
              <Label htmlFor="workflow">Workflow</Label>
              <Select 
                value={config.workflowId || ''} 
                onValueChange={handleWorkflowChange}
                disabled={!config.serverId}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a workflow" />
                </SelectTrigger>
                <SelectContent>
                  {availableWorkflows.map((workflow) => (
                    <SelectItem key={workflow.id} value={workflow.id}>
                      <div className="flex items-center gap-2">
                        <span>{workflow.name}</span>
                        {workflow.tags?.map((tag) => (
                          <Badge key={tag} variant="outline" className="text-xs">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Generated Webhook URL */}
            {selectedWorkflow && selectedServer && (
              <div className="space-y-2">
                <Label>Generated Webhook URL</Label>
                <Input
                  value={workflowManager.getWebhookUrl(selectedWorkflow, selectedServer) || 'N/A'}
                  readOnly
                  className="font-mono text-sm bg-muted"
                />
              </div>
            )}
          </TabsContent>

          <TabsContent value="webhook" className="space-y-4">
            {/* Manual Webhook URL */}
            <div className="space-y-2">
              <Label htmlFor="webhookUrl">Webhook URL</Label>
              <Input
                id="webhookUrl"
                value={config.workflowRef?.webhookUrl || ''}
                onChange={(e) => handleManualWebhookChange(e.target.value)}
                placeholder="https://your-n8n-instance.com/webhook/your-webhook-path"
                className="font-mono"
              />
            </div>

            {/* HTTP Method */}
            <div className="space-y-2">
              <Label htmlFor="method">HTTP Method</Label>
              <Select value={config.method || 'POST'} onValueChange={(method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH') => setConfig(prev => ({ ...prev, method }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="GET">GET</SelectItem>
                  <SelectItem value="POST">POST</SelectItem>
                  <SelectItem value="PUT">PUT</SelectItem>
                  <SelectItem value="DELETE">DELETE</SelectItem>
                  <SelectItem value="PATCH">PATCH</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </TabsContent>
        </Tabs>

        {/* Common Configuration */}
        <div className="space-y-4 border-t pt-4">
          {/* Custom Title */}
          <div className="space-y-2">
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              value={config.title || ''}
              onChange={(e) => setConfig(prev => ({ ...prev, title: e.target.value }))}
              placeholder="Custom tile title"
            />
          </div>

          {/* Default Body */}
          <div className="space-y-2">
            <Label htmlFor="defaultBody">Default Body</Label>
            <Textarea
              id="defaultBody"
              value={config.defaultBody || ''}
              onChange={(e) => setConfig(prev => ({ ...prev, defaultBody: e.target.value }))}
              placeholder='{"key": "value"}'
              rows={3}
              className="font-mono"
            />
          </div>

          {/* Custom Headers */}
          <div className="space-y-2">
            <Label>Custom Headers</Label>
            <div className="space-y-2">
              {Object.entries(customHeaders).map(([key, value]) => (
                <div key={key} className="flex items-center gap-2">
                  <Badge variant="outline" className="font-mono">
                    {key}: {value}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeCustomHeader(key)}
                    className="h-6 w-6 p-0"
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="Header name"
                value={headerKey}
                onChange={(e) => setHeaderKey(e.target.value)}
                className="flex-1"
              />
              <Input
                placeholder="Header value"
                value={headerValue}
                onChange={(e) => setHeaderValue(e.target.value)}
                className="flex-1"
              />
              <Button onClick={addCustomHeader} size="sm">
                Add
              </Button>
            </div>
          </div>

          {/* Options */}
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <Label htmlFor="confirmBeforeRun">Confirm before execution</Label>
              <p className="text-xs text-muted-foreground">
                Show confirmation dialog before running
              </p>
            </div>
            <Switch
              id="confirmBeforeRun"
              checked={config.confirmBeforeRun || false}
              onCheckedChange={(confirmBeforeRun) => setConfig(prev => ({ ...prev, confirmBeforeRun }))}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!isValid()}>
            <Save className="mr-2 h-4 w-4" />
            Save Configuration
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}