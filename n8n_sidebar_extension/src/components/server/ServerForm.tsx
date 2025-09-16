import { useState } from 'react'
import { Server } from '@/types'
import { ServerManager, ConnectionTestResult } from '@/lib/services/server-manager'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Loader2, TestTube, CheckCircle, XCircle, AlertCircle } from 'lucide-react'

interface ServerFormProps {
  server?: Server
  onSubmit: (server: Omit<Server, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>
  onCancel: () => void
  isSubmitting?: boolean
}

interface FormData {
  name: string
  baseUrl: string
  environment: string
  apiToken: string
  timeout: number
  verifyTls: boolean
  customHeaders: Array<{ key: string; value: string }>
}

export function ServerForm({ server, onSubmit, onCancel, isSubmitting = false }: ServerFormProps) {
  const [formData, setFormData] = useState<FormData>({
    name: server?.name || '',
    baseUrl: server?.baseUrl || '',
    environment: server?.environment || 'production',
    apiToken: server?.apiToken || '',
    timeout: server?.timeout || 10000,
    verifyTls: server?.verifyTls !== false,
    customHeaders: server?.headers ? Object.entries(server.headers).map(([key, value]) => ({ key, value })) : []
  })

  const [errors, setErrors] = useState<Record<string, string>>({})
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null)
  const [isTesting, setIsTesting] = useState(false)

  const serverManager = new ServerManager()

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {}

    if (!formData.name.trim()) {
      newErrors.name = 'Server name is required'
    }

    if (!formData.baseUrl.trim()) {
      newErrors.baseUrl = 'Base URL is required'
    } else {
      try {
        const url = new URL(formData.baseUrl)
        if (!['http:', 'https:'].includes(url.protocol)) {
          newErrors.baseUrl = 'URL must use HTTP or HTTPS protocol'
        }
      } catch {
        newErrors.baseUrl = 'Invalid URL format'
      }
    }

    if (formData.timeout < 1000 || formData.timeout > 60000) {
      newErrors.timeout = 'Timeout must be between 1-60 seconds'
    }

    // Validate custom headers
    const duplicateKeys = new Set<string>()
    formData.customHeaders.forEach((header, index) => {
      if (header.key && duplicateKeys.has(header.key)) {
        newErrors[`header_${index}`] = 'Duplicate header key'
      }
      duplicateKeys.add(header.key)
    })

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!validateForm()) {
      return
    }

    const serverData: Omit<Server, 'id' | 'createdAt' | 'updatedAt'> = {
      name: formData.name.trim(),
      baseUrl: formData.baseUrl.trim(),
      environment: formData.environment,
      apiToken: formData.apiToken.trim() || undefined,
      timeout: formData.timeout,
      verifyTls: formData.verifyTls,
      headers: formData.customHeaders
        .filter(h => h.key && h.value)
        .reduce((acc, h) => ({ ...acc, [h.key]: h.value }), {}),
      manualWebhooks: server?.manualWebhooks || []
    }

    await onSubmit(serverData)
  }

  const handleTestConnection = async () => {
    if (!formData.baseUrl) {
      setTestResult({
        success: false,
        status: 'error',
        errorMessage: 'Base URL is required'
      })
      return
    }

    setIsTesting(true)
    setTestResult(null)

    // Check CORS permissions first
    try {
      const corsResult = await serverManager.ensureCorsPermissions(formData.baseUrl)
      if (!corsResult.success) {
        setTestResult({
          success: false,
          status: 'error',
          errorMessage: corsResult.errorMessage || 'CORS permission required'
        })
        setIsTesting(false)
        return
      }
    } catch (error) {
      setTestResult({
        success: false,
        status: 'error',
        errorMessage: 'Failed to check CORS permissions'
      })
      setIsTesting(false)
      return
    }

    try {
      const tempServer: Server = {
        id: 'test',
        name: formData.name,
        baseUrl: formData.baseUrl,
        apiToken: formData.apiToken.trim() || undefined,
        timeout: formData.timeout,
        verifyTls: formData.verifyTls,
        headers: formData.customHeaders
          .filter(h => h.key && h.value)
          .reduce((acc, h) => ({ ...acc, [h.key]: h.value }), {}),
        createdAt: Date.now(),
        updatedAt: Date.now()
      }

      const result = await serverManager.testConnection(tempServer)
      setTestResult(result)
    } catch (error) {
      setTestResult({
        success: false,
        status: 'error',
        errorMessage: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      setIsTesting(false)
    }
  }

  const addCustomHeader = () => {
    setFormData(prev => ({
      ...prev,
      customHeaders: [...prev.customHeaders, { key: '', value: '' }]
    }))
  }

  const removeCustomHeader = (index: number) => {
    setFormData(prev => ({
      ...prev,
      customHeaders: prev.customHeaders.filter((_, i) => i !== index)
    }))
  }

  const updateCustomHeader = (index: number, field: 'key' | 'value', value: string) => {
    setFormData(prev => ({
      ...prev,
      customHeaders: prev.customHeaders.map((h, i) => 
        i === index ? { ...h, [field]: value } : h
      )
    }))
  }

  const getTestResultIcon = () => {
    if (!testResult) return null
    
    switch (testResult.status) {
      case 'online':
        return <CheckCircle className="h-4 w-4 text-green-500" />
      case 'offline':
      case 'error':
        return <XCircle className="h-4 w-4 text-red-500" />
      case 'unauthorized':
        return <AlertCircle className="h-4 w-4 text-yellow-500" />
      default:
        return null
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Basic Information */}
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="name">Server Name *</Label>
          <Input
            id="name"
            value={formData.name}
            onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
            placeholder="My n8n Server"
            className={errors.name ? 'border-red-500' : ''}
          />
          {errors.name && <p className="text-sm text-red-500">{errors.name}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="baseUrl">Base URL *</Label>
          <Input
            id="baseUrl"
            value={formData.baseUrl}
            onChange={(e) => setFormData(prev => ({ ...prev, baseUrl: e.target.value }))}
            placeholder="https://n8n.example.com"
            className={errors.baseUrl ? 'border-red-500' : ''}
          />
          {errors.baseUrl && <p className="text-sm text-red-500">{errors.baseUrl}</p>}
        </div>

        <div className="space-y-2">
          <Label htmlFor="environment">Environment</Label>
          <Select 
            value={formData.environment} 
            onValueChange={(value) => setFormData(prev => ({ ...prev, environment: value }))}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="production">Production</SelectItem>
              <SelectItem value="staging">Staging</SelectItem>
              <SelectItem value="development">Development</SelectItem>
              <SelectItem value="testing">Testing</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="apiToken">n8n API Key</Label>
          <Input
            id="apiToken"
            type="password"
            value={formData.apiToken}
            onChange={(e) => setFormData(prev => ({ ...prev, apiToken: e.target.value }))}
            placeholder="Optional - for workflow discovery and execution tracking"
          />
          <p className="text-xs text-muted-foreground">
            Required for automatic workflow discovery and execution tracking. Generate in n8n Settings → API Keys. Leave empty to use manual webhooks only.
          </p>
        </div>

        <div className="p-3 bg-blue-50 rounded-md border border-blue-200">
          <p className="text-sm text-blue-800 font-medium mb-1">CORS Permissions</p>
          <p className="text-xs text-blue-700">
            When you test the connection, Chrome will ask for permission to access your n8n server. 
            This is required to bypass CORS restrictions. Click "Allow" to enable the extension 
            to connect to your server.
          </p>
        </div>
      </div>

      {/* Advanced Settings */}
      <div className="space-y-4">
        <h3 className="text-sm font-medium">Advanced Settings</h3>
        
        <div className="space-y-2">
          <Label htmlFor="timeout">Timeout (milliseconds)</Label>
          <Input
            id="timeout"
            type="number"
            min="1000"
            max="60000"
            value={formData.timeout}
            onChange={(e) => setFormData(prev => ({ ...prev, timeout: parseInt(e.target.value) || 10000 }))}
            className={errors.timeout ? 'border-red-500' : ''}
          />
          {errors.timeout && <p className="text-sm text-red-500">{errors.timeout}</p>}
        </div>

        <div className="flex items-center space-x-2">
          <Switch
            id="verifyTls"
            checked={formData.verifyTls}
            onCheckedChange={(checked) => setFormData(prev => ({ ...prev, verifyTls: checked }))}
          />
          <Label htmlFor="verifyTls">Verify TLS certificates</Label>
        </div>
      </div>

      {/* Custom Headers */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">Custom Headers</h3>
          <Button type="button" variant="outline" size="sm" onClick={addCustomHeader}>
            Add Header
          </Button>
        </div>
        
        {formData.customHeaders.map((header, index) => (
          <div key={index} className="flex gap-2 items-start">
            <div className="flex-1">
              <Input
                placeholder="Header name"
                value={header.key}
                onChange={(e) => updateCustomHeader(index, 'key', e.target.value)}
                className={errors[`header_${index}`] ? 'border-red-500' : ''}
              />
            </div>
            <div className="flex-1">
              <Input
                placeholder="Header value"
                value={header.value}
                onChange={(e) => updateCustomHeader(index, 'value', e.target.value)}
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => removeCustomHeader(index)}
            >
              Remove
            </Button>
          </div>
        ))}
      </div>

      {/* Connection Test */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleTestConnection}
            disabled={isTesting || !formData.baseUrl}
          >
            {isTesting ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <TestTube className="h-4 w-4 mr-2" />
            )}
            Test Connection
          </Button>
          
          {testResult && (
            <div className="flex items-center gap-2 text-sm">
              {getTestResultIcon()}
              <span className={
                testResult.status === 'online' ? 'text-green-600' :
                testResult.status === 'unauthorized' ? 'text-yellow-600' : 'text-red-600'
              }>
                {testResult.success ? 'Connected successfully' : testResult.errorMessage}
              </span>
              {testResult.responseTime && (
                <span className="text-muted-foreground">
                  ({testResult.responseTime}ms)
                </span>
              )}
            </div>
          )}
        </div>

        {testResult && testResult.n8nVersion && (
          <p className="text-xs text-muted-foreground">
            Detected n8n version: {testResult.n8nVersion}
          </p>
        )}
      </div>

      {/* Form Actions */}
      <div className="flex justify-end gap-2 pt-4 border-t">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
          ) : null}
          {server ? 'Update Server' : 'Add Server'}
        </Button>
      </div>
    </form>
  )
}