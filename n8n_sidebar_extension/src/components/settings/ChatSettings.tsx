import { useState, useEffect } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'
import { SecretsService } from '@/lib/services/secrets-service'
import { EnhancedLLMService } from '@/lib/services/enhanced-llm-service'
import { 
  MessageSquare, 
  Key, 
  Eye, 
  EyeOff, 
  Check, 
  X, 
  Loader2,
  Settings,
  RefreshCw
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/use-toast'

interface ApiKeyStatus {
  hasKey: boolean
  isValid?: boolean
  isValidating: boolean
  error?: string
}

export function ChatSettings() {
  const { chatSettings, updateChatSettings } = useExtensionStore()
  const { toast } = useToast()
  
  const [secretsService] = useState(() => SecretsService.getInstance())
  const [llmService] = useState(() => EnhancedLLMService.getInstance())
  const [availableModels, setAvailableModels] = useState<Record<string, string[]>>({})
  const [isRefreshingModels, setIsRefreshingModels] = useState(false)
  
  // API Key states
  const [openaiKey, setOpenaiKey] = useState('')
  const [anthropicKey, setAnthropicKey] = useState('')
  const [showOpenaiKey, setShowOpenaiKey] = useState(false)
  const [showAnthropicKey, setShowAnthropicKey] = useState(false)
  
  // API Key status
  const [openaiStatus, setOpenaiStatus] = useState<ApiKeyStatus>({ hasKey: false, isValidating: false })
  const [anthropicStatus, setAnthropicStatus] = useState<ApiKeyStatus>({ hasKey: false, isValidating: false })

  useEffect(() => {
    checkExistingKeys()
    refreshAvailableModels()
  }, [])

  const refreshAvailableModels = async () => {
    setIsRefreshingModels(true)
    try {
      // First refresh the model discovery service
      await llmService.refreshModels()
      
      // Get available models from discovery service
      const modelsMap: Record<string, string[]> = {}
      
      const providers = ['openai', 'anthropic'] as const
      for (const providerId of providers) {
        const models = await llmService.getAvailableModels(providerId)
        modelsMap[providerId] = models.map(m => m.id)
      }
      
      setAvailableModels(modelsMap)
      
      toast({
        title: 'Models Refreshed',
        description: 'Successfully updated available models from providers'
      })
    } catch (error) {
      console.error('Failed to refresh models:', error)
      toast({
        title: 'Refresh Failed',
        description: 'Failed to refresh models. Using cached models.',
        variant: 'destructive'
      })
    } finally {
      setIsRefreshingModels(false)
    }
  }

  const checkExistingKeys = async () => {
    try {
      // Check if keys exist
      const existingOpenaiKey = await secretsService.getSecret('OPENAI_API_KEY')
      const existingAnthropicKey = await secretsService.getSecret('ANTHROPIC_API_KEY')
      
      setOpenaiStatus(prev => ({ ...prev, hasKey: !!existingOpenaiKey }))
      setAnthropicStatus(prev => ({ ...prev, hasKey: !!existingAnthropicKey }))
    } catch (error) {
      console.error('Failed to check existing API keys:', error)
    }
  }

  const saveApiKey = async (provider: 'openai' | 'anthropic', key: string) => {
    if (!key.trim()) {
      toast({
        title: 'Error',
        description: 'Please enter an API key',
        variant: 'destructive'
      })
      return
    }

    const keyName = provider === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY'
    const setStatus = provider === 'openai' ? setOpenaiStatus : setAnthropicStatus

    try {
      // Save the key
      await secretsService.storeSecret(keyName, key, provider)
      
      // Update status
      setStatus(prev => ({ ...prev, hasKey: true, error: undefined }))
      
      // Clear the input
      if (provider === 'openai') {
        setOpenaiKey('')
        setShowOpenaiKey(false)
      } else {
        setAnthropicKey('')
        setShowAnthropicKey(false)
      }

      // Update default provider if this is the first key added
      if (provider === 'openai' && chatSettings.defaultProvider !== 'openai') {
        updateChatSettings({ defaultProvider: 'openai' })
      } else if (provider === 'anthropic' && chatSettings.defaultProvider !== 'anthropic') {
        updateChatSettings({ defaultProvider: 'anthropic' })
      }

      toast({
        title: 'API Key Saved',
        description: `${provider.charAt(0).toUpperCase() + provider.slice(1)} API key has been saved securely`,
      })

      // Refresh the check and available models
      await checkExistingKeys()
      await refreshAvailableModels()
      
    } catch (error) {
      toast({
        title: 'Error',
        description: `Failed to save ${provider} API key: ${error instanceof Error ? error.message : 'Unknown error'}`,
        variant: 'destructive'
      })
    }
  }

  const testApiKey = async (provider: 'openai' | 'anthropic') => {
    const setStatus = provider === 'openai' ? setOpenaiStatus : setAnthropicStatus
    
    setStatus(prev => ({ ...prev, isValidating: true, error: undefined }))

    try {
      // Get the API key
      const apiKey = await secretsService.getSecret(
        provider === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY'
      )
      
      if (!apiKey) {
        throw new Error('API key not found')
      }

      // Make direct API call to test the key
      let response: Response
      
      if (provider === 'openai') {
        response = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: 'gpt-3.5-turbo',
            messages: [{ role: 'user', content: 'Test' }],
            max_tokens: 5
          })
        })
      } else {
        response = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'x-api-key': apiKey,
            'Content-Type': 'application/json',
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true'
          },
          body: JSON.stringify({
            model: 'claude-3-5-sonnet-20241022',
            max_tokens: 5,
            messages: [{ role: 'user', content: 'Test' }]
          })
        })
      }

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(`API Error: ${response.status} - ${errorData.error?.message || response.statusText}`)
      }

      setStatus(prev => ({ 
        ...prev, 
        isValidating: false, 
        isValid: true,
        error: undefined 
      }))

      toast({
        title: 'API Key Valid',
        description: `${provider.charAt(0).toUpperCase() + provider.slice(1)} API key is working correctly`,
      })

      // Refresh available models after successful validation
      await refreshAvailableModels()

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      setStatus(prev => ({ 
        ...prev, 
        isValidating: false, 
        isValid: false,
        error: errorMessage 
      }))

      toast({
        title: 'API Key Invalid',
        description: `${provider.charAt(0).toUpperCase() + provider.slice(1)} API key test failed: ${errorMessage}`,
        variant: 'destructive'
      })
    }
  }

  const removeApiKey = async (provider: 'openai' | 'anthropic') => {
    const keyName = provider === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY'
    const setStatus = provider === 'openai' ? setOpenaiStatus : setAnthropicStatus

    try {
      await secretsService.deleteSecret(keyName)
      setStatus({ hasKey: false, isValidating: false })
      
      toast({
        title: 'API Key Removed',
        description: `${provider.charAt(0).toUpperCase() + provider.slice(1)} API key has been removed`,
      })

    } catch (error) {
      toast({
        title: 'Error',
        description: `Failed to remove ${provider} API key`,
        variant: 'destructive'
      })
    }
  }

  const getProviders = () => llmService.getProviders()

  const getShortModelName = (model: string) => {
    if (model.startsWith('gpt-4')) return 'GPT-4'
    if (model.startsWith('gpt-3.5')) return 'GPT-3.5'
    if (model.includes('claude-3-5-sonnet')) return 'Claude 3.5 Sonnet'
    if (model.includes('claude-3-5-haiku')) return 'Claude 3.5 Haiku'
    if (model.includes('claude-3-haiku')) return 'Claude 3 Haiku'
    if (model.includes('claude-3-opus')) return 'Claude 3 Opus'
    return model
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <MessageSquare className="h-4 w-4" />
        <h3 className="font-medium">Chat Settings</h3>
      </div>

      {/* API Keys Section */}
      <div className="space-y-4">
        <h4 className="font-medium flex items-center gap-2">
          <Key className="h-4 w-4" />
          API Keys for Chat
        </h4>
        
        <p className="text-xs text-muted-foreground">
          Add your API keys to enable AI chat functionality. Keys are stored securely and encrypted.
        </p>

        {/* OpenAI API Key */}
        <div className="border border-border rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h5 className="font-medium">OpenAI API Key</h5>
              <p className="text-xs text-muted-foreground">
                For GPT models
              </p>
            </div>
            {openaiStatus.hasKey && (
              <div className="flex items-center gap-2">
                {openaiStatus.isValid === true && (
                  <Check className="h-4 w-4 text-green-600" />
                )}
                {openaiStatus.isValid === false && (
                  <X className="h-4 w-4 text-red-600" />
                )}
              </div>
            )}
          </div>
          
          {!openaiStatus.hasKey ? (
            <div className="space-y-2">
              <div className="flex gap-2">
                <Input
                  type={showOpenaiKey ? 'text' : 'password'}
                  value={openaiKey}
                  onChange={(e) => setOpenaiKey(e.target.value)}
                  placeholder="sk-..."
                  className="flex-1"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowOpenaiKey(!showOpenaiKey)}
                >
                  {showOpenaiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
              <Button 
                onClick={() => saveApiKey('openai', openaiKey)}
                disabled={!openaiKey.trim()}
                size="sm"
              >
                Save OpenAI Key
              </Button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => testApiKey('openai')}
                disabled={openaiStatus.isValidating}
              >
                {openaiStatus.isValidating ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin mr-1" />
                    Testing...
                  </>
                ) : (
                  'Test Key'
                )}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => removeApiKey('openai')}
              >
                Remove Key
              </Button>
            </div>
          )}
          
          {openaiStatus.error && (
            <div className="text-xs text-red-600 bg-red-50 dark:bg-red-900/20 p-2 rounded">
              {openaiStatus.error}
            </div>
          )}
        </div>

        {/* Anthropic API Key */}
        <div className="border border-border rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h5 className="font-medium">Anthropic API Key</h5>
              <p className="text-xs text-muted-foreground">
                For Claude models
              </p>
            </div>
            {anthropicStatus.hasKey && (
              <div className="flex items-center gap-2">
                {anthropicStatus.isValid === true && (
                  <Check className="h-4 w-4 text-green-600" />
                )}
                {anthropicStatus.isValid === false && (
                  <X className="h-4 w-4 text-red-600" />
                )}
              </div>
            )}
          </div>
          
          {!anthropicStatus.hasKey ? (
            <div className="space-y-2">
              <div className="flex gap-2">
                <Input
                  type={showAnthropicKey ? 'text' : 'password'}
                  value={anthropicKey}
                  onChange={(e) => setAnthropicKey(e.target.value)}
                  placeholder="sk-ant-..."
                  className="flex-1"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowAnthropicKey(!showAnthropicKey)}
                >
                  {showAnthropicKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
              <Button 
                onClick={() => saveApiKey('anthropic', anthropicKey)}
                disabled={!anthropicKey.trim()}
                size="sm"
              >
                Save Anthropic Key
              </Button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => testApiKey('anthropic')}
                disabled={anthropicStatus.isValidating}
              >
                {anthropicStatus.isValidating ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin mr-1" />
                    Testing...
                  </>
                ) : (
                  'Test Key'
                )}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => removeApiKey('anthropic')}
              >
                Remove Key
              </Button>
            </div>
          )}
          
          {anthropicStatus.error && (
            <div className="text-xs text-red-600 bg-red-50 dark:bg-red-900/20 p-2 rounded">
              {anthropicStatus.error}
            </div>
          )}
        </div>
      </div>

      {/* Chat Preferences */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="font-medium flex items-center gap-2">
            <Settings className="h-4 w-4" />
            Chat Preferences
          </h4>
          <Button
            variant="outline"
            size="sm"
            onClick={refreshAvailableModels}
            disabled={isRefreshingModels}
            className="flex items-center gap-2"
          >
            <RefreshCw className={`h-3 w-3 ${isRefreshingModels ? 'animate-spin' : ''}`} />
            {isRefreshingModels ? 'Refreshing...' : 'Refresh Models'}
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label className="text-sm font-medium">Default Provider</Label>
            <select
              value={chatSettings.defaultProvider}
              onChange={(e) => updateChatSettings({ defaultProvider: e.target.value as 'openai' | 'anthropic' })}
              className="w-full mt-1 p-2 border border-border rounded-md bg-background text-sm"
            >
              <option value="openai" disabled={!openaiStatus.hasKey}>
                OpenAI {!openaiStatus.hasKey && '(No API key)'}
              </option>
              <option value="anthropic" disabled={!anthropicStatus.hasKey}>
                Anthropic {!anthropicStatus.hasKey && '(No API key)'}
              </option>
            </select>
          </div>

          <div>
            <Label className="text-sm font-medium">Default Model</Label>
            <select
              value={chatSettings.defaultModel}
              onChange={(e) => updateChatSettings({ defaultModel: e.target.value })}
              className="w-full mt-1 p-2 border border-border rounded-md bg-background text-sm"
            >
              {(availableModels[chatSettings.defaultProvider] || 
                getProviders().find(p => p.id === chatSettings.defaultProvider)?.models.map(m => m.id) || []
              ).map(modelId => (
                <option key={modelId} value={modelId}>
                  {getShortModelName(modelId)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <Label className="text-sm font-medium">Temperature ({chatSettings.defaultTemperature})</Label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={chatSettings.defaultTemperature}
              onChange={(e) => updateChatSettings({ defaultTemperature: parseFloat(e.target.value) })}
              className="w-full mt-1"
            />
            <div className="flex justify-between text-xs text-muted-foreground mt-1">
              <span>Focused</span>
              <span>Creative</span>
            </div>
          </div>

          <div>
            <Label className="text-sm font-medium">Max Tokens</Label>
            <Input
              type="number"
              min="100"
              max="4096"
              value={chatSettings.defaultMaxTokens}
              onChange={(e) => updateChatSettings({ defaultMaxTokens: parseInt(e.target.value) })}
              className="mt-1"
            />
          </div>
        </div>

        <div className="space-y-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={chatSettings.showTokenUsage}
              onChange={(e) => updateChatSettings({ showTokenUsage: e.target.checked })}
              className="w-4 h-4"
            />
            <div>
              <div className="text-sm">Show token usage</div>
              <div className="text-xs text-muted-foreground">
                Display token counts and costs for messages
              </div>
            </div>
          </label>
          
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={chatSettings.enableMarkdown}
              onChange={(e) => updateChatSettings({ enableMarkdown: e.target.checked })}
              className="w-4 h-4"
            />
            <div>
              <div className="text-sm">Enable markdown rendering</div>
              <div className="text-xs text-muted-foreground">
                Render markdown formatting in messages
              </div>
            </div>
          </label>
          
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={chatSettings.autoSave}
              onChange={(e) => updateChatSettings({ autoSave: e.target.checked })}
              className="w-4 h-4"
            />
            <div>
              <div className="text-sm">Auto-save conversations</div>
              <div className="text-xs text-muted-foreground">
                Automatically save conversation history
              </div>
            </div>
          </label>
        </div>
      </div>
    </div>
  )
}