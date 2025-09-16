import { useState, useEffect } from 'react'
import { 
  Key, 
  Eye, 
  EyeOff, 
  Copy, 
  Trash2, 
  Plus,
  Check,
  X,
  Loader2,
  Shield,
  Lock,
  Unlock
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/components/ui/use-toast'
import { SecretsService } from '@/lib/services/secrets-service'
import { ApiValidationService } from '@/lib/services/api-validation-service'
import { SecretEntry } from '@/types'

interface SettingsSecretsProps {
  storageMode: 'session' | 'encrypted'
  onStorageModeChange: (mode: 'session' | 'encrypted') => void
}

export function SettingsSecrets({ storageMode, onStorageModeChange }: SettingsSecretsProps) {
  const { toast } = useToast()
  const [secretsService] = useState(() => SecretsService.getInstance())
  const [apiValidationService] = useState(() => ApiValidationService.getInstance())
  
  const [secrets, setSecrets] = useState<Array<Pick<SecretEntry, 'key' | 'provider' | 'lastUsedAt' | 'createdAt'>>>([])
  const [showValues, setShowValues] = useState<Set<string>>(new Set())
  const [secretValues, setSecretValues] = useState<Record<string, string>>({})
  const [validationStates, setValidationStates] = useState<Record<string, 'idle' | 'validating' | 'valid' | 'invalid'>>({})
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({})
  
  const [isVaultUnlocked, setIsVaultUnlocked] = useState(false)
  const [passphrase, setPassphrase] = useState('')
  const [newPassphrase, setNewPassphrase] = useState('')
  const [confirmPassphrase, setConfirmPassphrase] = useState('')
  const [showPassphraseSetup, setShowPassphraseSetup] = useState(false)
  
  const [newSecretKey, setNewSecretKey] = useState('')
  const [newSecretValue, setNewSecretValue] = useState('')
  const [newSecretProvider, setNewSecretProvider] = useState<'openai' | 'anthropic' | 'custom'>('custom')
  const [showAddSecret, setShowAddSecret] = useState(false)
  
  // const [customKeyValuePairs, setCustomKeyValuePairs] = useState<Record<string, string>>({})
  // const [newKVKey, setNewKVKey] = useState('')
  // const [newKVValue, setNewKVValue] = useState('')

  useEffect(() => {
    loadSecrets()
    checkVaultStatus()
  }, [])

  const loadSecrets = async () => {
    try {
      const secretsList = await secretsService.listSecrets()
      setSecrets(secretsList)
    } catch (error) {
      console.error('Failed to load secrets:', error)
    }
  }

  const checkVaultStatus = async () => {
    setIsVaultUnlocked(secretsService.isVaultUnlocked())
  }

  const handleStorageModeToggle = async (enabled: boolean) => {
    const newMode = enabled ? 'encrypted' : 'session'
    
    if (newMode === 'encrypted') {
      setShowPassphraseSetup(true)
    } else {
      try {
        await secretsService.setStorageMode('session')
        onStorageModeChange('session')
        setIsVaultUnlocked(true)
        toast({
          title: 'Storage mode changed',
          description: 'Secrets are now stored in session-only mode'
        })
      } catch (error) {
        toast({
          title: 'Error',
          description: 'Failed to change storage mode',
          variant: 'destructive'
        })
      }
    }
  }

  const setupEncryptedStorage = async () => {
    if (newPassphrase !== confirmPassphrase) {
      toast({
        title: 'Error',
        description: 'Passphrases do not match',
        variant: 'destructive'
      })
      return
    }

    try {
      await secretsService.setStorageMode('encrypted', newPassphrase)
      onStorageModeChange('encrypted')
      setIsVaultUnlocked(true)
      setShowPassphraseSetup(false)
      setNewPassphrase('')
      setConfirmPassphrase('')
      toast({
        title: 'Encrypted storage enabled',
        description: 'Your secrets are now encrypted at rest'
      })
    } catch (error) {
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to setup encryption',
        variant: 'destructive'
      })
    }
  }

  const unlockVault = async () => {
    try {
      const success = await secretsService.unlockVault(passphrase)
      if (success) {
        setIsVaultUnlocked(true)
        setPassphrase('')
        await loadSecrets()
        toast({
          title: 'Vault unlocked',
          description: 'You can now access your encrypted secrets'
        })
      } else {
        toast({
          title: 'Error',
          description: 'Invalid passphrase',
          variant: 'destructive'
        })
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to unlock vault',
        variant: 'destructive'
      })
    }
  }

  const lockVault = () => {
    secretsService.lockVault()
    setIsVaultUnlocked(false)
    setSecretValues({})
    setShowValues(new Set())
  }

  const toggleSecretVisibility = async (key: string) => {
    const newShowValues = new Set(showValues)
    
    if (newShowValues.has(key)) {
      newShowValues.delete(key)
      const newSecretValues = { ...secretValues }
      delete newSecretValues[key]
      setSecretValues(newSecretValues)
    } else {
      try {
        const value = await secretsService.getSecret(key)
        if (value) {
          newShowValues.add(key)
          setSecretValues({ ...secretValues, [key]: value })
        }
      } catch (error) {
        toast({
          title: 'Error',
          description: 'Failed to retrieve secret value',
          variant: 'destructive'
        })
      }
    }
    
    setShowValues(newShowValues)
  }

  const copyToClipboard = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      toast({
        title: 'Copied',
        description: 'Secret copied to clipboard'
      })
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to copy to clipboard',
        variant: 'destructive'
      })
    }
  }

  const validateApiKey = async (key: string, value: string, provider: 'openai' | 'anthropic') => {
    setValidationStates({ ...validationStates, [key]: 'validating' })
    
    try {
      const result = provider === 'openai' 
        ? await apiValidationService.validateOpenAIKey(value)
        : await apiValidationService.validateAnthropicKey(value)
      
      setValidationStates({ 
        ...validationStates, 
        [key]: result.valid ? 'valid' : 'invalid' 
      })
      
      if (result.error) {
        setValidationErrors({ ...validationErrors, [key]: result.error })
      } else {
        const newErrors = { ...validationErrors }
        delete newErrors[key]
        setValidationErrors(newErrors)
      }
    } catch (error) {
      setValidationStates({ ...validationStates, [key]: 'invalid' })
      setValidationErrors({ 
        ...validationErrors, 
        [key]: 'Validation failed' 
      })
    }
  }

  const addSecret = async () => {
    if (!newSecretKey || !newSecretValue) {
      toast({
        title: 'Error',
        description: 'Both key and value are required',
        variant: 'destructive'
      })
      return
    }

    try {
      await secretsService.storeSecret(newSecretKey, newSecretValue, newSecretProvider)
      setNewSecretKey('')
      setNewSecretValue('')
      setShowAddSecret(false)
      await loadSecrets()
      toast({
        title: 'Secret added',
        description: 'New secret has been stored securely'
      })
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to store secret',
        variant: 'destructive'
      })
    }
  }

  const deleteSecret = async (key: string) => {
    try {
      await secretsService.deleteSecret(key)
      await loadSecrets()
      toast({
        title: 'Secret deleted',
        description: 'Secret has been removed'
      })
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to delete secret',
        variant: 'destructive'
      })
    }
  }

  const clearAllSecrets = async () => {
    try {
      await secretsService.clearAllSecrets()
      setSecrets([])
      setSecretValues({})
      setShowValues(new Set())
      toast({
        title: 'All secrets cleared',
        description: 'All stored secrets have been deleted'
      })
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to clear secrets',
        variant: 'destructive'
      })
    }
  }

  if (storageMode === 'encrypted' && !isVaultUnlocked) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4" />
          <h3 className="font-medium">Unlock Secrets Vault</h3>
        </div>
        <div className="space-y-3">
          <Label htmlFor="passphrase">Enter passphrase to unlock secrets</Label>
          <div className="flex gap-2">
            <Input
              id="passphrase"
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="Enter passphrase"
              onKeyDown={(e) => e.key === 'Enter' && unlockVault()}
            />
            <Button onClick={unlockVault} disabled={!passphrase}>
              <Unlock className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Key className="h-4 w-4" />
          <h3 className="font-medium">Secrets & Environment</h3>
        </div>
        {storageMode === 'encrypted' && isVaultUnlocked && (
          <Button variant="outline" size="sm" onClick={lockVault}>
            <Lock className="h-4 w-4 mr-1" />
            Lock Vault
          </Button>
        )}
      </div>

      {/* Storage Mode */}
      <div className="space-y-3">
        <Label className="text-sm font-medium">Storage Mode</Label>
        <div className="flex items-center space-x-2">
          <Switch
            id="encrypted-storage"
            checked={storageMode === 'encrypted'}
            onCheckedChange={handleStorageModeToggle}
          />
          <Label htmlFor="encrypted-storage" className="text-sm">
            Encrypted at-rest storage
          </Label>
        </div>
        <p className="text-xs text-muted-foreground">
          {storageMode === 'session' 
            ? 'Secrets are stored in memory and cleared on restart'
            : 'Secrets are encrypted with your passphrase and stored securely'
          }
        </p>
      </div>

      {showPassphraseSetup && (
        <div className="border border-border rounded-lg p-4 space-y-3">
          <h4 className="font-medium">Set up encrypted storage</h4>
          <div className="space-y-2">
            <Label>New passphrase</Label>
            <Input
              type="password"
              value={newPassphrase}
              onChange={(e) => setNewPassphrase(e.target.value)}
              placeholder="Enter a strong passphrase"
            />
          </div>
          <div className="space-y-2">
            <Label>Confirm passphrase</Label>
            <Input
              type="password"
              value={confirmPassphrase}
              onChange={(e) => setConfirmPassphrase(e.target.value)}
              placeholder="Confirm passphrase"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Passphrase must contain uppercase, lowercase, numbers, and special characters
          </p>
          <div className="flex gap-2">
            <Button onClick={setupEncryptedStorage} size="sm">
              Enable Encryption
            </Button>
            <Button 
              variant="outline" 
              size="sm" 
              onClick={() => setShowPassphraseSetup(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* API Keys Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="font-medium">API Keys</h4>
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => setShowAddSecret(!showAddSecret)}
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Secret
          </Button>
        </div>

        {showAddSecret && (
          <div className="border border-border rounded-lg p-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Key name</Label>
                <Input
                  value={newSecretKey}
                  onChange={(e) => setNewSecretKey(e.target.value)}
                  placeholder="e.g., OPENAI_API_KEY"
                />
              </div>
              <div>
                <Label>Provider</Label>
                <select
                  value={newSecretProvider}
                  onChange={(e) => setNewSecretProvider(e.target.value as any)}
                  className="w-full p-2 border border-border rounded-md bg-background text-sm"
                >
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
            </div>
            <div>
              <Label>Secret value</Label>
              <Input
                type="password"
                value={newSecretValue}
                onChange={(e) => setNewSecretValue(e.target.value)}
                placeholder="Enter secret value"
              />
            </div>
            <div className="flex gap-2">
              <Button onClick={addSecret} size="sm">
                Add Secret
              </Button>
              <Button 
                variant="outline" 
                size="sm" 
                onClick={() => setShowAddSecret(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        <div className="space-y-3">
          {secrets.map((secret) => (
            <div key={secret.key} className="border border-border rounded-lg p-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm">{secret.key}</span>
                    {secret.provider && (
                      <span className="text-xs bg-accent px-2 py-1 rounded">
                        {secret.provider}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {secret.lastUsedAt 
                      ? `Last used: ${new Date(secret.lastUsedAt).toLocaleDateString()}`
                      : 'Never used'
                    }
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {secret.provider && secret.provider !== 'custom' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const value = secretValues[secret.key]
                        if (value) {
                          validateApiKey(secret.key, value, secret.provider as 'openai' | 'anthropic')
                        }
                      }}
                      disabled={validationStates[secret.key] === 'validating' || !secretValues[secret.key]}
                    >
                      {validationStates[secret.key] === 'validating' ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : validationStates[secret.key] === 'valid' ? (
                        <Check className="h-3 w-3 text-green-600" />
                      ) : validationStates[secret.key] === 'invalid' ? (
                        <X className="h-3 w-3 text-red-600" />
                      ) : (
                        <Shield className="h-3 w-3" />
                      )}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleSecretVisibility(secret.key)}
                  >
                    {showValues.has(secret.key) ? (
                      <EyeOff className="h-3 w-3" />
                    ) : (
                      <Eye className="h-3 w-3" />
                    )}
                  </Button>
                  {secretValues[secret.key] && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => copyToClipboard(secretValues[secret.key])}
                    >
                      <Copy className="h-3 w-3" />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => deleteSecret(secret.key)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
              {showValues.has(secret.key) && secretValues[secret.key] && (
                <div className="mt-2 p-2 bg-muted rounded text-xs font-mono break-all">
                  {secretValues[secret.key]}
                </div>
              )}
              {validationErrors[secret.key] && (
                <div className="mt-2 text-xs text-red-600">
                  {validationErrors[secret.key]}
                </div>
              )}
            </div>
          ))}
          
          {secrets.length === 0 && (
            <div className="text-center py-6 text-muted-foreground text-sm">
              No secrets stored. Click "Add Secret" to get started.
            </div>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex justify-end">
        <Button 
          variant="destructive" 
          size="sm" 
          onClick={clearAllSecrets}
          disabled={secrets.length === 0}
        >
          <Trash2 className="h-4 w-4 mr-1" />
          Clear All Secrets
        </Button>
      </div>
    </div>
  )
}