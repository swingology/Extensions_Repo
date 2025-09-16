export interface PayloadTemplate {
  id: string
  name: string
  description?: string
  body: string
  headers?: Record<string, string>
  workflowId?: string
  serverId?: string
  isDefault?: boolean
  createdAt: number
  updatedAt: number
  tags?: string[]
}

export interface PayloadVariable {
  name: string
  description?: string
  defaultValue?: string
  type: 'string' | 'number' | 'boolean' | 'date' | 'json'
  required?: boolean
}

export class PayloadTemplateService {
  private templates = new Map<string, PayloadTemplate>()
  private storageKey = 'payload-templates'

  constructor() {
    this.loadTemplates()
  }

  // Template Management
  async saveTemplate(template: Omit<PayloadTemplate, 'id' | 'createdAt' | 'updatedAt'>): Promise<PayloadTemplate> {
    const newTemplate: PayloadTemplate = {
      ...template,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      updatedAt: Date.now()
    }

    this.templates.set(newTemplate.id, newTemplate)
    await this.persistTemplates()
    return newTemplate
  }

  async updateTemplate(templateId: string, updates: Partial<PayloadTemplate>): Promise<PayloadTemplate> {
    const existing = this.templates.get(templateId)
    if (!existing) {
      throw new Error('Template not found')
    }

    const updated: PayloadTemplate = {
      ...existing,
      ...updates,
      id: existing.id, // Prevent ID changes
      createdAt: existing.createdAt,
      updatedAt: Date.now()
    }

    this.templates.set(templateId, updated)
    await this.persistTemplates()
    return updated
  }

  async deleteTemplate(templateId: string): Promise<boolean> {
    const deleted = this.templates.delete(templateId)
    if (deleted) {
      await this.persistTemplates()
    }
    return deleted
  }

  getTemplate(templateId: string): PayloadTemplate | null {
    return this.templates.get(templateId) || null
  }

  getAllTemplates(): PayloadTemplate[] {
    return Array.from(this.templates.values()).sort((a, b) => b.updatedAt - a.updatedAt)
  }

  getTemplatesForWorkflow(workflowId: string): PayloadTemplate[] {
    return this.getAllTemplates().filter(t => 
      t.workflowId === workflowId || !t.workflowId // Include global templates
    )
  }

  getTemplatesForServer(serverId: string): PayloadTemplate[] {
    return this.getAllTemplates().filter(t => 
      t.serverId === serverId || !t.serverId // Include global templates
    )
  }

  searchTemplates(query: string): PayloadTemplate[] {
    if (!query.trim()) {
      return this.getAllTemplates()
    }

    const searchTerm = query.toLowerCase()
    return this.getAllTemplates().filter(template => 
      template.name.toLowerCase().includes(searchTerm) ||
      template.description?.toLowerCase().includes(searchTerm) ||
      template.tags?.some(tag => tag.toLowerCase().includes(searchTerm))
    )
  }

  // Variable Processing
  extractVariables(templateBody: string): PayloadVariable[] {
    const variablePattern = /\{\{\s*([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\}\}/g
    const variables: PayloadVariable[] = []
    const found = new Set<string>()
    let match

    while ((match = variablePattern.exec(templateBody)) !== null) {
      const varName = match[1]
      if (!found.has(varName)) {
        found.add(varName)
        variables.push({
          name: varName,
          type: this.inferVariableType(varName),
          required: true
        })
      }
    }

    return variables
  }

  private inferVariableType(varName: string): PayloadVariable['type'] {
    const name = varName.toLowerCase()
    
    if (name.includes('date') || name.includes('time') || name.includes('timestamp')) {
      return 'date'
    }
    if (name.includes('count') || name.includes('amount') || name.includes('id') || name.includes('number')) {
      return 'number'
    }
    if (name.includes('enabled') || name.includes('active') || name.includes('flag')) {
      return 'boolean'
    }
    if (name.includes('json') || name.includes('data') || name.includes('payload')) {
      return 'json'
    }
    
    return 'string'
  }

  processTemplate(templateBody: string, variables: Record<string, any>): string {
    let processed = templateBody

    // Replace variables with their values
    for (const [name, value] of Object.entries(variables)) {
      const pattern = new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`, 'g')
      const stringValue = this.formatVariableValue(value, name)
      processed = processed.replace(pattern, stringValue)
    }

    // Add built-in variables
    const builtInVariables = this.getBuiltInVariables()
    for (const [name, value] of Object.entries(builtInVariables)) {
      const pattern = new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`, 'g')
      processed = processed.replace(pattern, value)
    }

    return processed
  }

  private formatVariableValue(value: any, _varName: string): string {
    if (value === null || value === undefined) {
      return ''
    }

    if (typeof value === 'object') {
      return JSON.stringify(value)
    }

    if (typeof value === 'boolean') {
      return value.toString()
    }

    return String(value)
  }

  private getBuiltInVariables(): Record<string, string> {
    const now = new Date()
    
    return {
      'timestamp': Date.now().toString(),
      'datetime': now.toISOString(),
      'date': now.toISOString().split('T')[0],
      'time': now.toTimeString().split(' ')[0],
      'uuid': crypto.randomUUID(),
      'random': Math.random().toString(36).substring(2, 15)
    }
  }

  // Template Validation
  validateTemplate(templateBody: string): { isValid: boolean, errors: string[] } {
    const errors: string[] = []

    try {
      // Try to parse as JSON if it looks like JSON
      if (templateBody.trim().startsWith('{') || templateBody.trim().startsWith('[')) {
        JSON.parse(templateBody.replace(/\{\{[^}]+\}\}/g, '"placeholder"'))
      }
    } catch (error) {
      errors.push('Invalid JSON structure in template')
    }

    // Check for unclosed variable brackets
    const openBrackets = (templateBody.match(/\{\{/g) || []).length
    const closeBrackets = (templateBody.match(/\}\}/g) || []).length
    if (openBrackets !== closeBrackets) {
      errors.push('Mismatched variable brackets {{ }}')
    }

    // Check for nested variables (not supported)
    if (/\{\{[^}]*\{\{/.test(templateBody)) {
      errors.push('Nested variables are not supported')
    }

    return {
      isValid: errors.length === 0,
      errors
    }
  }

  // Preset Templates
  getPresetTemplates(): PayloadTemplate[] {
    return [
      {
        id: 'simple-json',
        name: 'Simple JSON',
        description: 'Basic JSON payload with common fields',
        body: JSON.stringify({
          message: '{{ message }}',
          timestamp: '{{ timestamp }}',
          user: '{{ user }}'
        }, null, 2),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        tags: ['json', 'basic']
      },
      {
        id: 'webhook-notification',
        name: 'Webhook Notification',
        description: 'Notification payload for webhooks',
        body: JSON.stringify({
          event: '{{ event }}',
          data: {
            id: '{{ id }}',
            title: '{{ title }}',
            description: '{{ description }}',
            url: '{{ url }}'
          },
          metadata: {
            source: 'n8n-sidebar-extension',
            timestamp: '{{ timestamp }}'
          }
        }, null, 2),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        tags: ['webhook', 'notification']
      },
      {
        id: 'form-data',
        name: 'Form Data',
        description: 'Form-style data payload',
        body: JSON.stringify({
          firstName: '{{ firstName }}',
          lastName: '{{ lastName }}',
          email: '{{ email }}',
          phone: '{{ phone }}',
          message: '{{ message }}'
        }, null, 2),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        tags: ['form', 'contact']
      },
      {
        id: 'api-test',
        name: 'API Test',
        description: 'Simple API test payload',
        body: JSON.stringify({
          test: true,
          timestamp: '{{ timestamp }}',
          uuid: '{{ uuid }}',
          environment: '{{ environment }}',
          version: '1.0.0'
        }, null, 2),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        tags: ['test', 'api']
      }
    ]
  }

  // Storage
  private async loadTemplates(): Promise<void> {
    try {
      const data = await chrome.storage.local.get(this.storageKey)
      const stored = data[this.storageKey]
      
      if (stored && Array.isArray(stored)) {
        for (const template of stored) {
          this.templates.set(template.id, template)
        }
      }
    } catch (error) {
      console.error('Failed to load payload templates:', error)
    }
  }

  private async persistTemplates(): Promise<void> {
    try {
      const templates = Array.from(this.templates.values())
      await chrome.storage.local.set({ [this.storageKey]: templates })
    } catch (error) {
      console.error('Failed to persist payload templates:', error)
    }
  }

  // Import/Export
  async exportTemplates(): Promise<string> {
    const templates = this.getAllTemplates()
    const exportData = {
      version: 1,
      exportedAt: new Date().toISOString(),
      templates
    }
    return JSON.stringify(exportData, null, 2)
  }

  async importTemplates(jsonData: string, replaceExisting = false): Promise<{ imported: number, errors: string[] }> {
    const errors: string[] = []
    let imported = 0

    try {
      const importData = JSON.parse(jsonData)
      
      if (!importData.templates || !Array.isArray(importData.templates)) {
        throw new Error('Invalid import format: missing templates array')
      }

      if (replaceExisting) {
        this.templates.clear()
      }

      for (const templateData of importData.templates) {
        try {
          const template: PayloadTemplate = {
            ...templateData,
            id: crypto.randomUUID(), // Generate new ID to avoid conflicts
            createdAt: Date.now(),
            updatedAt: Date.now()
          }

          this.templates.set(template.id, template)
          imported++
        } catch (error) {
          errors.push(`Failed to import template "${templateData.name}": ${error instanceof Error ? error.message : 'Unknown error'}`)
        }
      }

      await this.persistTemplates()

    } catch (error) {
      errors.push(`Failed to parse import data: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }

    return { imported, errors }
  }
}