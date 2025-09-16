import { useState, useEffect } from 'react'
import { N8nWorkflow } from '@/lib/services/workflow/workflow-manager'
import { PayloadTemplate, PayloadTemplateService } from '@/lib/services/workflow/payload-template-service'
import { ExecutionService, ExecutionRequest } from '@/lib/services/workflow/execution-service'
import { ExecutionLogger } from '@/lib/services/workflow/execution-logger'
import { ExecutionPoller } from '@/lib/services/workflow/execution-poller'
import { useExtensionStore } from '@/store/useExtensionStore'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { 
  Play, 
  Loader2, 
  CheckCircle, 
  XCircle, 
  Save, 
  AlertCircle,
  ExternalLink
} from 'lucide-react'

interface RunDialogProps {
  isOpen: boolean
  onClose: () => void
  workflow?: N8nWorkflow
  webhookUrl?: string
  method?: string
  serverId?: string
}

export function RunDialog({ 
  isOpen, 
  onClose, 
  workflow, 
  webhookUrl, 
  method = 'POST',
  serverId 
}: RunDialogProps) {
  const { getCurrentServer, servers } = useExtensionStore()
  const [payload, setPayload] = useState('')
  const [selectedTemplate, setSelectedTemplate] = useState<string>('')
  const [customHeaders, setCustomHeaders] = useState('')
  const [isExecuting, setIsExecuting] = useState(false)
  const [executionResult, setExecutionResult] = useState<any>(null)
  const [templates, setTemplates] = useState<PayloadTemplate[]>([])
  const [payloadVariables, setPayloadVariables] = useState<Record<string, any>>({})
  const [showVariables, setShowVariables] = useState(false)

  const templateService = new PayloadTemplateService()
  const executionService = new ExecutionService()
  const executionLogger = new ExecutionLogger()
  const executionPoller = new ExecutionPoller()

  const currentServer = getCurrentServer() || (serverId ? servers.find(s => s.id === serverId) : null)

  useEffect(() => {
    if (isOpen) {
      loadTemplates()
      resetDialog()
    }
  }, [isOpen, workflow])

  const loadTemplates = () => {
    let availableTemplates = templateService.getAllTemplates()
    
    if (workflow) {
      availableTemplates = templateService.getTemplatesForWorkflow(workflow.id)
    }
    
    setTemplates([...templateService.getPresetTemplates(), ...availableTemplates])
  }

  const resetDialog = () => {
    setPayload('')
    setSelectedTemplate('')
    setCustomHeaders('')
    setExecutionResult(null)
    setPayloadVariables({})
    setShowVariables(false)
  }

  const handleTemplateSelect = (templateId: string) => {
    if (!templateId) {
      setPayload('')
      setSelectedTemplate('')
      return
    }

    const template = templates.find(t => t.id === templateId)
    if (template) {
      setPayload(template.body)
      setSelectedTemplate(templateId)
      
      // Extract variables from template
      const variables = templateService.extractVariables(template.body)
      if (variables.length > 0) {
        const varObj: Record<string, any> = {}
        variables.forEach(v => {
          varObj[v.name] = v.defaultValue || ''
        })
        setPayloadVariables(varObj)
        setShowVariables(true)
      } else {
        setShowVariables(false)
      }
    }
  }

  const handleVariableChange = (varName: string, value: string) => {
    setPayloadVariables(prev => ({ ...prev, [varName]: value }))
    
    // Update payload with processed variables
    const template = templates.find(t => t.id === selectedTemplate)
    if (template) {
      const processed = templateService.processTemplate(template.body, {
        ...payloadVariables,
        [varName]: value
      })
      setPayload(processed)
    }
  }

  const validatePayload = (): { isValid: boolean, errors: string[] } => {
    const errors: string[] = []

    if (!payload.trim() && method !== 'GET') {
      errors.push('Payload is required for this HTTP method')
    }

    if (payload.trim()) {
      try {
        JSON.parse(payload)
      } catch {
        // Not valid JSON, which is okay for some cases
      }
    }

    if (customHeaders.trim()) {
      try {
        JSON.parse(customHeaders)
      } catch {
        errors.push('Custom headers must be valid JSON')
      }
    }

    return { isValid: errors.length === 0, errors }
  }

  const handleExecute = async () => {
    if (!currentServer) {
      setExecutionResult({ 
        success: false, 
        error: 'No server selected' 
      })
      return
    }

    const validation = validatePayload()
    if (!validation.isValid) {
      setExecutionResult({ 
        success: false, 
        error: validation.errors.join(', ') 
      })
      return
    }

    setIsExecuting(true)
    setExecutionResult(null)

    try {
      // Prepare headers
      let headers: Record<string, string> = {}
      if (customHeaders.trim()) {
        headers = JSON.parse(customHeaders)
      }

      // Build execution request
      const request: ExecutionRequest = {
        url: webhookUrl || (workflow ? executionService.buildWebhookUrl(workflow, currentServer) || '' : ''),
        method: method as ExecutionRequest['method'],
        headers,
        body: payload.trim() || undefined,
        server: currentServer,
        workflowId: workflow?.id,
        workflowName: workflow?.name
      }

      // Execute webhook
      const result = await executionService.executeWebhook(request, {
        retryCount: 1,
        followRedirects: true
      })

      setExecutionResult(result)

      // Log execution
      await executionLogger.logExecution(request, result)

      // Start polling if execution ID is available
      if (result.executionId && currentServer.apiToken && workflow) {
        executionPoller.startPolling(
          result.executionId,
          currentServer,
          workflow.id,
          workflow.name,
          {
            onUpdate: (execution) => {
              console.log('Execution update:', execution)
            },
            onComplete: (execution) => {
              console.log('Execution completed:', execution)
            },
            onError: (error) => {
              console.error('Polling error:', error)
            }
          }
        )
      }

    } catch (error) {
      setExecutionResult({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      setIsExecuting(false)
    }
  }

  const handleSaveTemplate = async () => {
    if (!payload.trim()) return

    const templateName = `${workflow?.name || 'Webhook'} Template ${Date.now()}`
    
    try {
      await templateService.saveTemplate({
        name: templateName,
        description: `Template for ${workflow?.name || 'webhook'}`,
        body: payload,
        headers: customHeaders ? JSON.parse(customHeaders) : undefined,
        workflowId: workflow?.id,
        serverId: currentServer?.id,
        tags: workflow?.tags
      })

      loadTemplates()
    } catch (error) {
      console.error('Failed to save template:', error)
    }
  }

  const getExecutionStatusIcon = () => {
    if (!executionResult) return null

    if (executionResult.success) {
      return <CheckCircle className="h-4 w-4 text-green-500" />
    } else {
      return <XCircle className="h-4 w-4 text-red-500" />
    }
  }

  const getExecutionUrl = () => {
    if (!executionResult?.executionId || !currentServer) return null
    
    try {
      return `${currentServer.baseUrl}/executions/${executionResult.executionId}`
    } catch {
      return null
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Play className="h-4 w-4" />
            Run {workflow?.name || 'Webhook'}
          </DialogTitle>
          <DialogDescription>
            Execute the workflow with custom payload and headers
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Workflow Info */}
          {workflow && (
            <div className="bg-muted/50 p-3 rounded-lg space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-medium">{workflow.name}</h4>
                  <div className="flex items-center gap-2 mt-1">
                    <Badge variant={workflow.active ? "default" : "secondary"}>
                      {workflow.active ? "Active" : "Inactive"}
                    </Badge>
                    {workflow.tags?.map(tag => (
                      <Badge key={tag} variant="outline">{tag}</Badge>
                    ))}
                  </div>
                </div>
              </div>
              <div className="text-xs text-muted-foreground">
                {webhookUrl || executionService.buildWebhookUrl(workflow, currentServer!)}
              </div>
            </div>
          )}

          {/* Template Selection */}
          <div className="space-y-2">
            <Label>Payload Template</Label>
            <Select value={selectedTemplate} onValueChange={handleTemplateSelect}>
              <SelectTrigger>
                <SelectValue placeholder="Select a template or start from scratch" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">None (Empty)</SelectItem>
                {templates.map(template => (
                  <SelectItem key={template.id} value={template.id}>
                    <div className="flex flex-col">
                      <span>{template.name}</span>
                      {template.description && (
                        <span className="text-xs text-muted-foreground">{template.description}</span>
                      )}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Variable Inputs */}
          {showVariables && Object.keys(payloadVariables).length > 0 && (
            <div className="space-y-3">
              <Label>Template Variables</Label>
              <div className="grid grid-cols-2 gap-3">
                {Object.entries(payloadVariables).map(([name, value]) => (
                  <div key={name}>
                    <Label htmlFor={`var-${name}`} className="text-xs">{name}</Label>
                    <input
                      id={`var-${name}`}
                      className="w-full mt-1 px-2 py-1 border border-border rounded text-sm"
                      value={value}
                      onChange={(e) => handleVariableChange(name, e.target.value)}
                      placeholder={`Enter ${name}`}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Payload Editor */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Request Payload</Label>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSaveTemplate}
                disabled={!payload.trim()}
              >
                <Save className="h-3 w-3 mr-1" />
                Save as Template
              </Button>
            </div>
            <Textarea
              value={payload}
              onChange={(e) => setPayload(e.target.value)}
              placeholder={method === 'GET' ? 'No payload needed for GET requests' : 'Enter JSON payload...'}
              className="font-mono text-sm min-h-32"
            />
          </div>

          {/* Custom Headers */}
          <div className="space-y-2">
            <Label>Custom Headers (JSON)</Label>
            <Textarea
              value={customHeaders}
              onChange={(e) => setCustomHeaders(e.target.value)}
              placeholder='{"Content-Type": "application/json", "X-Custom-Header": "value"}'
              className="font-mono text-sm"
              rows={3}
            />
          </div>

          {/* Execution Result */}
          {executionResult && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Label>Execution Result</Label>
                {getExecutionStatusIcon()}
                <span className={`text-sm ${executionResult.success ? 'text-green-600' : 'text-red-600'}`}>
                  {executionResult.success ? 'Success' : 'Failed'}
                </span>
                {executionResult.status && (
                  <Badge variant="outline">{executionResult.status}</Badge>
                )}
                {executionResult.duration && (
                  <span className="text-xs text-muted-foreground">
                    {executionResult.duration}ms
                  </span>
                )}
              </div>
              
              <div className="bg-muted/50 p-3 rounded-lg">
                {executionResult.error ? (
                  <div className="flex items-start gap-2 text-red-600">
                    <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
                    <span className="text-sm">{executionResult.error}</span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-sm">
                      <strong>Status:</strong> {executionResult.statusText}
                    </div>
                    {executionResult.body && (
                      <div className="text-sm">
                        <strong>Response:</strong>
                        <pre className="mt-1 p-2 bg-background rounded text-xs overflow-x-auto">
                          {executionResult.body.slice(0, 500)}
                          {executionResult.body.length > 500 && '...'}
                        </pre>
                      </div>
                    )}
                    {getExecutionUrl() && (
                      <div className="pt-2">
                        <a
                          href={getExecutionUrl() || undefined}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800"
                        >
                          <ExternalLink className="h-3 w-3" />
                          View in n8n
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={handleExecute} disabled={isExecuting || !currentServer}>
            {isExecuting ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <Play className="h-4 w-4 mr-2" />
            )}
            Execute
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}