import { describe, it, expect, beforeEach, vi } from 'vitest'
import { PayloadTemplateService, PayloadTemplate } from './payload-template-service'

describe('PayloadTemplateService', () => {
  let service: PayloadTemplateService
  
  beforeEach(() => {
    service = new PayloadTemplateService()
    // Reset Chrome storage mock
    vi.mocked(chrome.storage.local.get).mockResolvedValue({})
  })

  describe('Template Processing', () => {
    it('should process template with variables', () => {
      const template = 'Hello {{name}}, your order {{orderId}} is ready!'
      const variables = { name: 'John', orderId: '12345' }
      
      const result = service.processTemplate(template, variables)
      
      expect(result).toBe('Hello John, your order 12345 is ready!')
    })

    it('should handle built-in variables', () => {
      const template = 'Generated at {{timestamp}} with ID {{uuid}}'
      
      const result = service.processTemplate(template, {})
      
      expect(result).toMatch(/Generated at \d{13} with ID test-uuid-/)
    })

    it('should handle missing variables gracefully', () => {
      const template = 'Hello {{name}}, {{missing}} value'
      const variables = { name: 'John' }
      
      const result = service.processTemplate(template, variables)
      
      expect(result).toBe('Hello John, {{missing}} value')
    })

    it('should preserve non-variable text', () => {
      const template = 'Static text with no variables'
      
      const result = service.processTemplate(template, {})
      
      expect(result).toBe('Static text with no variables')
    })
  })

  describe('Variable Extraction', () => {
    it('should extract variables from template', () => {
      const template = 'User {{username}} with email {{email}} and role {{role}}'
      
      const variables = service.extractVariables(template)
      
      expect(variables).toHaveLength(3)
      expect(variables.map(v => v.name)).toEqual(['username', 'email', 'role'])
    })

    it('should extract built-in variables', () => {
      const template = 'Generated {{timestamp}} with {{uuid}}'
      
      const variables = service.extractVariables(template)
      
      expect(variables).toHaveLength(2)
      expect(variables[0].name).toBe('timestamp')
      expect(variables[0].type).toBe('string')
    })

    it('should handle duplicate variables', () => {
      const template = 'User {{name}} says hello {{name}}'
      
      const variables = service.extractVariables(template)
      
      expect(variables).toHaveLength(1)
      expect(variables[0].name).toBe('name')
    })

    it('should return empty array for templates without variables', () => {
      const template = 'No variables here'
      
      const variables = service.extractVariables(template)
      
      expect(variables).toHaveLength(0)
    })
  })

  describe('Template Validation', () => {
    it('should validate correct template format', () => {
      const templateBody = '{"user": "{{name}}"}'
      
      const result = service.validateTemplate(templateBody)
      
      expect(result.isValid).toBe(true)
      expect(result.errors).toHaveLength(0)
    })

    it('should reject empty template body', () => {
      const templateBody = ''
      
      const result = service.validateTemplate(templateBody)
      
      expect(result.isValid).toBe(false)
      expect(result.errors).toContain('Template body cannot be empty')
    })

    it('should reject template with mismatched brackets', () => {
      const templateBody = '{"user": "{{name}"}'
      
      const result = service.validateTemplate(templateBody)
      
      expect(result.isValid).toBe(false)
      expect(result.errors).toContain('Mismatched variable brackets')
    })

    it('should reject template with nested brackets', () => {
      const templateBody = '{"user": "{{name{{inner}}}}"}'
      
      const result = service.validateTemplate(templateBody)
      
      expect(result.isValid).toBe(false)
      expect(result.errors).toContain('Nested variable brackets are not allowed')
    })
  })

  describe('Preset Templates', () => {
    it('should return preset templates', () => {
      const presets = service.getPresetTemplates()
      
      expect(presets.length).toBeGreaterThan(0)
      expect(presets[0]).toHaveProperty('id')
      expect(presets[0]).toHaveProperty('name')
      expect(presets[0]).toHaveProperty('body')
      expect(presets[0]).toHaveProperty('isDefault', true)
    })

    it('should include common HTTP patterns in presets', () => {
      const presets = service.getPresetTemplates()
      
      const names = presets.map(p => p.name.toLowerCase())
      expect(names.some(name => name.includes('json'))).toBe(true)
      expect(names.some(name => name.includes('form'))).toBe(true)
    })
  })
})