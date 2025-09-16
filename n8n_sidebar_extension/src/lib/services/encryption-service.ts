// import { SecretEntry, SecretsVault } from '@/types'

export class EncryptionService {
  private static instance: EncryptionService
  
  static getInstance(): EncryptionService {
    if (!EncryptionService.instance) {
      EncryptionService.instance = new EncryptionService()
    }
    return EncryptionService.instance
  }

  async deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
    const encoder = new TextEncoder()
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(passphrase),
      'PBKDF2',
      false,
      ['deriveBits', 'deriveKey']
    )

    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: salt as BufferSource,
        iterations: 100000,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    )
  }

  async encrypt(data: string, passphrase: string): Promise<string> {
    const encoder = new TextEncoder()
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const iv = crypto.getRandomValues(new Uint8Array(12))
    
    const key = await this.deriveKey(passphrase, salt)
    
    const encrypted = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: iv
      },
      key,
      encoder.encode(data)
    )

    const result = {
      salt: Array.from(salt),
      iv: Array.from(iv),
      data: Array.from(new Uint8Array(encrypted))
    }

    return btoa(JSON.stringify(result))
  }

  async decrypt(encryptedData: string, passphrase: string): Promise<string> {
    try {
      const { salt, iv, data } = JSON.parse(atob(encryptedData))
      
      const key = await this.deriveKey(passphrase, new Uint8Array(salt))
      
      const decrypted = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: new Uint8Array(iv)
        },
        key,
        new Uint8Array(data)
      )

      const decoder = new TextDecoder()
      return decoder.decode(decrypted)
    } catch (error) {
      throw new Error('Failed to decrypt data - invalid passphrase or corrupted data')
    }
  }

  generateSalt(): string {
    const salt = crypto.getRandomValues(new Uint8Array(16))
    return Array.from(salt, byte => byte.toString(16).padStart(2, '0')).join('')
  }

  async validatePassphrase(passphrase: string): Promise<boolean> {
    if (passphrase.length < 8) return false
    
    const hasUpperCase = /[A-Z]/.test(passphrase)
    const hasLowerCase = /[a-z]/.test(passphrase)
    const hasNumbers = /\d/.test(passphrase)
    const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(passphrase)
    
    return hasUpperCase && hasLowerCase && hasNumbers && hasSpecialChar
  }

  redactValue(value: string, visibleChars: number = 4): string {
    if (value.length <= visibleChars * 2) {
      return '*'.repeat(value.length)
    }
    
    return value.slice(0, visibleChars) + '*'.repeat(value.length - visibleChars * 2) + value.slice(-visibleChars)
  }
}