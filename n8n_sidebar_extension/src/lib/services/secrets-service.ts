import { SecretEntry, SecretsVault } from '@/types'
import { EncryptionService } from './encryption-service'

export class SecretsService {
  private static instance: SecretsService
  private encryptionService: EncryptionService
  private sessionSecrets: Map<string, SecretEntry> = new Map()
  private currentPassphrase: string | null = null
  
  static getInstance(): SecretsService {
    if (!SecretsService.instance) {
      SecretsService.instance = new SecretsService()
    }
    return SecretsService.instance
  }

  constructor() {
    this.encryptionService = EncryptionService.getInstance()
  }

  async getSecretsVault(): Promise<SecretsVault> {
    const { secretsVault } = await chrome.storage.local.get('secretsVault')
    
    return secretsVault || {
      secrets: [],
      keyValuePairs: {},
      storageMode: 'session',
      lastValidated: {}
    }
  }

  async setStorageMode(mode: 'session' | 'encrypted', passphrase?: string): Promise<void> {
    const vault = await this.getSecretsVault()
    
    if (mode === 'encrypted' && !passphrase) {
      throw new Error('Passphrase required for encrypted storage mode')
    }

    if (mode === 'encrypted' && passphrase) {
      const isValid = await this.encryptionService.validatePassphrase(passphrase)
      if (!isValid) {
        throw new Error('Passphrase does not meet security requirements')
      }
      this.currentPassphrase = passphrase
    }

    vault.storageMode = mode
    
    if (mode === 'session') {
      this.sessionSecrets.clear()
      vault.secrets = []
      vault.encryptionSalt = undefined
      this.currentPassphrase = null
    } else {
      vault.encryptionSalt = this.encryptionService.generateSalt()
    }

    await chrome.storage.local.set({ secretsVault: vault })
  }

  async storeSecret(key: string, value: string, provider?: 'openai' | 'anthropic' | 'custom'): Promise<void> {
    const vault = await this.getSecretsVault()
    const now = Date.now()
    
    const secretEntry: SecretEntry = {
      key,
      value,
      provider,
      createdAt: now,
      lastUsedAt: now
    }

    if (vault.storageMode === 'session') {
      this.sessionSecrets.set(key, secretEntry)
    } else {
      if (!this.currentPassphrase) {
        throw new Error('Passphrase required for encrypted storage')
      }

      const existingIndex = vault.secrets.findIndex(s => s.key === key)
      const encryptedValue = await this.encryptionService.encrypt(value, this.currentPassphrase)
      const encryptedSecret: SecretEntry = {
        ...secretEntry,
        value: encryptedValue
      }

      if (existingIndex >= 0) {
        vault.secrets[existingIndex] = encryptedSecret
      } else {
        vault.secrets.push(encryptedSecret)
      }

      await chrome.storage.local.set({ secretsVault: vault })
    }
  }

  async getSecret(key: string): Promise<string | null> {
    const vault = await this.getSecretsVault()

    if (vault.storageMode === 'session') {
      const secret = this.sessionSecrets.get(key)
      return secret?.value || null
    } else {
      if (!this.currentPassphrase) {
        throw new Error('Passphrase required to access encrypted secrets')
      }

      const secret = vault.secrets.find(s => s.key === key)
      if (!secret) return null

      try {
        const decryptedValue = await this.encryptionService.decrypt(secret.value, this.currentPassphrase)
        
        await this.updateSecretLastUsed(key)
        
        return decryptedValue
      } catch (error) {
        throw new Error(`Failed to decrypt secret: ${key}`)
      }
    }
  }

  async listSecrets(): Promise<Array<Pick<SecretEntry, 'key' | 'provider' | 'lastUsedAt' | 'createdAt'>>> {
    const vault = await this.getSecretsVault()

    if (vault.storageMode === 'session') {
      return Array.from(this.sessionSecrets.values()).map(({ key, provider, lastUsedAt, createdAt }) => ({
        key,
        provider,
        lastUsedAt,
        createdAt
      }))
    } else {
      return vault.secrets.map(({ key, provider, lastUsedAt, createdAt }) => ({
        key,
        provider,
        lastUsedAt,
        createdAt
      }))
    }
  }

  async deleteSecret(key: string): Promise<void> {
    const vault = await this.getSecretsVault()

    if (vault.storageMode === 'session') {
      this.sessionSecrets.delete(key)
    } else {
      vault.secrets = vault.secrets.filter(s => s.key !== key)
      await chrome.storage.local.set({ secretsVault: vault })
    }
  }

  async clearAllSecrets(): Promise<void> {
    const vault = await this.getSecretsVault()
    
    this.sessionSecrets.clear()
    vault.secrets = []
    vault.keyValuePairs = {}
    vault.lastValidated = {}
    
    await chrome.storage.local.set({ secretsVault: vault })
  }

  async validateApiKey(provider: 'openai' | 'anthropic', apiKey: string): Promise<boolean> {
    try {
      if (provider === 'openai') {
        const response = await fetch('https://api.openai.com/v1/models', {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          signal: AbortSignal.timeout(10000)
        })
        return response.ok
      } else if (provider === 'anthropic') {
        const response = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'x-api-key': apiKey,
            'Content-Type': 'application/json',
            'anthropic-version': '2023-06-01'
          },
          body: JSON.stringify({
            model: 'claude-3-haiku-20240307',
            max_tokens: 1,
            messages: [{ role: 'user', content: 'test' }]
          }),
          signal: AbortSignal.timeout(10000)
        })
        
        return response.status === 400 || response.ok
      }
      return false
    } catch (error) {
      return false
    }
  }

  async updateSecretLastUsed(key: string): Promise<void> {
    const vault = await this.getSecretsVault()
    const now = Date.now()

    if (vault.storageMode === 'session') {
      const secret = this.sessionSecrets.get(key)
      if (secret) {
        secret.lastUsedAt = now
        this.sessionSecrets.set(key, secret)
      }
    } else {
      const secretIndex = vault.secrets.findIndex(s => s.key === key)
      if (secretIndex >= 0) {
        vault.secrets[secretIndex].lastUsedAt = now
        await chrome.storage.local.set({ secretsVault: vault })
      }
    }
  }

  async setKeyValuePair(key: string, value: string): Promise<void> {
    const vault = await this.getSecretsVault()
    
    if (vault.storageMode === 'encrypted' && this.currentPassphrase) {
      const encryptedValue = await this.encryptionService.encrypt(value, this.currentPassphrase)
      vault.keyValuePairs[key] = encryptedValue
    } else {
      vault.keyValuePairs[key] = value
    }

    await chrome.storage.local.set({ secretsVault: vault })
  }

  async getKeyValuePair(key: string): Promise<string | null> {
    const vault = await this.getSecretsVault()
    const value = vault.keyValuePairs[key]
    
    if (!value) return null

    if (vault.storageMode === 'encrypted' && this.currentPassphrase) {
      try {
        return await this.encryptionService.decrypt(value, this.currentPassphrase)
      } catch {
        return null
      }
    }

    return value
  }

  async unlockVault(passphrase: string): Promise<boolean> {
    const vault = await this.getSecretsVault()
    
    if (vault.storageMode !== 'encrypted' || !vault.secrets.length) {
      return true
    }

    try {
      const testSecret = vault.secrets[0]
      await this.encryptionService.decrypt(testSecret.value, passphrase)
      this.currentPassphrase = passphrase
      return true
    } catch {
      return false
    }
  }

  isVaultUnlocked(): boolean {
    return this.currentPassphrase !== null
  }

  lockVault(): void {
    this.currentPassphrase = null
    this.sessionSecrets.clear()
  }
}