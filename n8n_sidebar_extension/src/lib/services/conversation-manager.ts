import { 
  Conversation, 
  ConversationFolder, 
  ConversationTemplate, 
  ChatMessage,
  ConversationSettings,
  ConversationSearchResult,
  ConversationAnalytics
} from '@/types/chat'
import { ConversationStorageService } from './conversation-storage'
import { AuditService } from './audit-service'
// import { TelemetryService } from './telemetry-service'

export interface ConversationCreateOptions {
  title?: string
  templateId?: string
  systemPrompt?: string
  folderId?: string
  tags?: string[]
  settings?: Partial<ConversationSettings>
  provider?: 'openai' | 'anthropic'
  model?: string
}

export interface ConversationListOptions {
  folderId?: string
  tags?: string[]
  provider?: 'openai' | 'anthropic'
  sortBy?: 'recent' | 'alphabetical' | 'created' | 'tokens'
  sortOrder?: 'asc' | 'desc'
  limit?: number
  offset?: number
  includeArchived?: boolean
}

export interface ConversationUpdateOptions {
  title?: string
  tags?: string[]
  folderId?: string
  isArchived?: boolean
  isFavorite?: boolean
  settings?: Partial<ConversationSettings>
}

export class ConversationManager {
  private static instance: ConversationManager
  private storage: ConversationStorageService
  private audit: AuditService
  // private telemetry: TelemetryService
  
  static getInstance(): ConversationManager {
    if (!ConversationManager.instance) {
      ConversationManager.instance = new ConversationManager()
    }
    return ConversationManager.instance
  }

  private constructor() {
    this.storage = ConversationStorageService.getInstance()
    this.audit = AuditService.getInstance()
    // this.telemetry = TelemetryService.getInstance()
  }

  // Conversation Management
  async createConversation(options: ConversationCreateOptions = {}): Promise<Conversation> {
    try {
      const conversationId = crypto.randomUUID()
      const now = Date.now()

      // Get template if specified
      let initialMessages: ChatMessage[] = []
      let templateSettings: Partial<ConversationSettings> = {}
      
      if (options.templateId) {
        const template = await this.getTemplate(options.templateId)
        if (template) {
          initialMessages = template.initialMessages.map((msg, index) => ({
            id: crypto.randomUUID(),
            role: msg.role || 'system',
            content: msg.content || '',
            timestamp: now + index,
            metadata: {
              conversationId,
              isRegenerating: false,
              regenerationCount: 0
            }
          })) as ChatMessage[]
          
          templateSettings = template.settings
          await this.updateTemplateUsage(options.templateId)
        }
      }

      // Add system prompt if provided
      if (options.systemPrompt) {
        initialMessages.unshift({
          id: crypto.randomUUID(),
          role: 'system',
          content: options.systemPrompt,
          timestamp: now,
          metadata: {
            conversationId,
            isRegenerating: false,
            regenerationCount: 0
          }
        })
      }

      const conversation: Conversation = {
        id: conversationId,
        title: options.title || 'New Conversation',
        messages: initialMessages,
        createdAt: now,
        updatedAt: now,
        provider: options.provider || 'anthropic', // Use provided or default provider
        model: options.model || 'claude-sonnet-4-20250514', // Use provided or default model
        metadata: {
          messageCount: initialMessages.length,
          totalTokens: 0,
          estimatedCost: 0,
          lastActivity: now,
          workflowsGenerated: 0,
          toolCallsExecuted: 0,
          averageResponseTime: 0,
          mostUsedModel: options.model || 'claude-sonnet-4-20250514',
          topics: [],
          complexity: 'simple'
        },
        settings: {
          temperature: 0.7,
          maxTokens: 2048,
          autoSave: true,
          enableTools: true,
          enableWorkflowGeneration: true,
          ...templateSettings,
          ...options.settings
        },
        tags: options.tags || [],
        folderId: options.folderId,
        isArchived: false,
        isFavorite: false
      }

      await this.storage.saveConversation(conversation)
      
      // Audit logging
      await this.audit.logDataEvent('conversation_created', {
        conversationId,
        templateId: options.templateId,
        folderId: options.folderId,
        messageCount: initialMessages.length
      })

      // Telemetry - placeholder for now
      // await this.telemetry.trackConversationCreated(conversationId, !!options.templateId, initialMessages.length)

      return conversation
    } catch (error) {
      console.error('Failed to create conversation:', error)
      throw new Error(`Failed to create conversation: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  async getConversation(id: string): Promise<Conversation | null> {
    try {
      const conversation = await this.storage.getConversation(id)
      
      if (conversation) {
        // Update last activity
        conversation.metadata.lastActivity = Date.now()
        await this.storage.saveConversation(conversation)
      }
      
      return conversation
    } catch (error) {
      console.error('Failed to get conversation:', error)
      throw error
    }
  }

  async listConversations(options: ConversationListOptions = {}): Promise<Conversation[]> {
    try {
      let conversations = await this.storage.getAllConversations()

      // Apply filters
      if (!options.includeArchived) {
        conversations = conversations.filter(conv => !conv.isArchived)
      }

      if (options.folderId) {
        conversations = conversations.filter(conv => conv.folderId === options.folderId)
      }

      if (options.tags && options.tags.length > 0) {
        conversations = conversations.filter(conv => 
          options.tags!.some(tag => conv.tags.includes(tag))
        )
      }

      if (options.provider) {
        conversations = conversations.filter(conv => conv.provider === options.provider)
      }

      // Sort
      const sortBy = options.sortBy || 'recent'
      const sortOrder = options.sortOrder || 'desc'
      
      conversations.sort((a, b) => {
        let comparison = 0
        
        switch (sortBy) {
          case 'alphabetical':
            comparison = a.title.localeCompare(b.title)
            break
          case 'created':
            comparison = a.createdAt - b.createdAt
            break
          case 'tokens':
            comparison = a.metadata.totalTokens - b.metadata.totalTokens
            break
          case 'recent':
          default:
            comparison = a.updatedAt - b.updatedAt
            break
        }
        
        return sortOrder === 'asc' ? comparison : -comparison
      })

      // Apply pagination
      if (options.offset || options.limit) {
        const start = options.offset || 0
        const end = options.limit ? start + options.limit : undefined
        conversations = conversations.slice(start, end)
      }

      return conversations
    } catch (error) {
      console.error('Failed to list conversations:', error)
      throw error
    }
  }

  async updateConversation(id: string, options: ConversationUpdateOptions): Promise<void> {
    try {
      const updates: Partial<Conversation> = {
        title: options.title,
        tags: options.tags,
        folderId: options.folderId,
        isArchived: options.isArchived,
        isFavorite: options.isFavorite,
        settings: options.settings ? { ...options.settings } as ConversationSettings : undefined,
        updatedAt: Date.now()
      }

      await this.storage.updateConversation(id, updates)
      
      // Audit logging
      await this.audit.logDataEvent('conversation_updated', {
        conversationId: id,
        updates: Object.keys(options)
      })
    } catch (error) {
      console.error('Failed to update conversation:', error)
      throw error
    }
  }

  async deleteConversation(id: string): Promise<void> {
    try {
      await this.storage.deleteConversation(id)
      
      // Audit logging
      await this.audit.logDataEvent('conversation_deleted', {
        conversationId: id.substring(0, 8) + '...'
      })

      // Telemetry - placeholder for now
      // await this.telemetry.trackConversationDeleted(id)
    } catch (error) {
      console.error('Failed to delete conversation:', error)
      throw error
    }
  }

  async duplicateConversation(id: string): Promise<Conversation> {
    try {
      const original = await this.getConversation(id)
      if (!original) {
        throw new Error('Conversation not found')
      }

      const duplicate = await this.createConversation({
        title: `${original.title} (Copy)`,
        folderId: original.folderId,
        tags: [...original.tags],
        settings: { ...original.settings }
      })

      // Copy messages (excluding system messages)
      const messagesToCopy = original.messages.filter(msg => msg.role !== 'system')
      for (const message of messagesToCopy) {
        await this.addMessage(duplicate.id, {
          role: message.role,
          content: message.content,
          attachments: message.attachments ? [...message.attachments] : undefined
        })
      }

      return duplicate
    } catch (error) {
      console.error('Failed to duplicate conversation:', error)
      throw error
    }
  }

  // Message Management
  async addMessage(conversationId: string, message: Partial<ChatMessage>): Promise<ChatMessage> {
    try {
      const conversation = await this.getConversation(conversationId)
      if (!conversation) {
        throw new Error('Conversation not found')
      }

      const newMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: message.role || 'user',
        content: message.content || '',
        timestamp: Date.now(),
        metadata: {
          conversationId,
          isRegenerating: false,
          regenerationCount: 0,
          ...message.metadata
        },
        attachments: message.attachments || [],
        workflow: message.workflow,
        toolCalls: message.toolCalls || [],
        editHistory: []
      }

      conversation.messages.push(newMessage)
      conversation.updatedAt = Date.now()
      conversation.metadata.messageCount = conversation.messages.length
      
      // Update topics based on message content
      await this.updateConversationTopics(conversation, newMessage.content)

      await this.storage.saveConversation(conversation)
      
      return newMessage
    } catch (error) {
      console.error('Failed to add message:', error)
      throw error
    }
  }

  async editMessage(conversationId: string, messageId: string, newContent: string, reason?: string): Promise<void> {
    try {
      const conversation = await this.getConversation(conversationId)
      if (!conversation) {
        throw new Error('Conversation not found')
      }

      const message = conversation.messages.find(msg => msg.id === messageId)
      if (!message) {
        throw new Error('Message not found')
      }

      // Save edit history
      if (!message.editHistory) {
        message.editHistory = []
      }
      
      message.editHistory.push({
        id: crypto.randomUUID(),
        timestamp: Date.now(),
        previousContent: message.content,
        newContent,
        reason
      })

      message.content = newContent
      conversation.updatedAt = Date.now()

      await this.storage.saveConversation(conversation)
    } catch (error) {
      console.error('Failed to edit message:', error)
      throw error
    }
  }

  async deleteMessage(conversationId: string, messageId: string): Promise<void> {
    try {
      const conversation = await this.getConversation(conversationId)
      if (!conversation) {
        throw new Error('Conversation not found')
      }

      conversation.messages = conversation.messages.filter(msg => msg.id !== messageId)
      conversation.updatedAt = Date.now()
      conversation.metadata.messageCount = conversation.messages.length

      await this.storage.saveConversation(conversation)
    } catch (error) {
      console.error('Failed to delete message:', error)
      throw error
    }
  }

  // Folder Management
  async createFolder(name: string, parentId?: string, color?: string): Promise<ConversationFolder> {
    try {
      const folder: ConversationFolder = {
        id: crypto.randomUUID(),
        name,
        parentId,
        color,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        conversationIds: [],
        isExpanded: true,
        sortOrder: Date.now()
      }

      await this.storage.saveFolder(folder)
      
      // Audit logging
      await this.audit.logDataEvent('folder_created', {
        folderId: folder.id,
        name,
        parentId
      })

      return folder
    } catch (error) {
      console.error('Failed to create folder:', error)
      throw error
    }
  }

  async getFolders(): Promise<ConversationFolder[]> {
    return this.storage.getAllFolders()
  }

  async moveConversationToFolder(conversationId: string, folderId?: string): Promise<void> {
    await this.updateConversation(conversationId, { folderId })
  }

  async deleteFolder(id: string): Promise<void> {
    await this.storage.deleteFolder(id)
  }

  // Template Management
  async createTemplate(name: string, conversation: Conversation): Promise<ConversationTemplate> {
    try {
      const template: ConversationTemplate = {
        id: crypto.randomUUID(),
        name,
        description: `Template based on "${conversation.title}"`,
        category: 'custom',
        systemPrompt: conversation.messages.find(m => m.role === 'system')?.content || '',
        initialMessages: conversation.messages.slice(0, 3).map(msg => ({
          role: msg.role,
          content: msg.content
        })),
        settings: { ...conversation.settings },
        tags: [...conversation.tags],
        isBuiltIn: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        usageCount: 0,
        rating: 0
      }

      await this.storage.saveTemplate(template)
      return template
    } catch (error) {
      console.error('Failed to create template:', error)
      throw error
    }
  }

  async getTemplates(): Promise<ConversationTemplate[]> {
    return this.storage.getAllTemplates()
  }

  async getTemplate(id: string): Promise<ConversationTemplate | null> {
    const templates = await this.getTemplates()
    return templates.find(t => t.id === id) || null
  }

  async deleteTemplate(id: string): Promise<void> {
    const template = await this.getTemplate(id)
    if (template?.isBuiltIn) {
      throw new Error('Cannot delete built-in template')
    }
    await this.storage.deleteTemplate(id)
  }

  // Search and Analytics
  async searchConversations(query: string): Promise<ConversationSearchResult[]> {
    return this.storage.searchConversations(query)
  }

  async getAnalytics(): Promise<ConversationAnalytics> {
    return this.storage.getAnalytics()
  }

  // Import/Export
  async exportConversation(id: string, format: 'json' | 'markdown' | 'txt' = 'json'): Promise<string> {
    const exportData = await this.storage.exportConversation(id, format)
    
    if (format === 'markdown') {
      return this.convertToMarkdown(exportData.conversation)
    } else if (format === 'txt') {
      return this.convertToText(exportData.conversation)
    }
    
    return JSON.stringify(exportData, null, 2)
  }

  async importConversation(data: string, options = { preserveIds: false, mergeWithExisting: false }): Promise<string> {
    try {
      const importData = JSON.parse(data)
      return await this.storage.importConversation({
        data: importData,
        options: {
          mergeWithExisting: options.mergeWithExisting,
          preserveIds: options.preserveIds,
          updateExisting: false,
          importAttachments: true
        }
      })
    } catch (error) {
      console.error('Failed to import conversation:', error)
      throw error
    }
  }

  // Utility Methods
  async getConversationsByTag(tag: string): Promise<Conversation[]> {
    const conversations = await this.listConversations()
    return conversations.filter(conv => conv.tags.includes(tag))
  }

  async getRecentConversations(limit = 10): Promise<Conversation[]> {
    return this.listConversations({ 
      sortBy: 'recent', 
      limit,
      includeArchived: false 
    })
  }

  async getFavoriteConversations(): Promise<Conversation[]> {
    const conversations = await this.storage.getAllConversations()
    return conversations.filter(conv => conv.isFavorite)
  }

  async archiveOldConversations(daysOld = 90): Promise<number> {
    const cutoffDate = Date.now() - (daysOld * 24 * 60 * 60 * 1000)
    const conversations = await this.storage.getAllConversations()
    
    let archivedCount = 0
    for (const conversation of conversations) {
      if (conversation.updatedAt < cutoffDate && !conversation.isFavorite) {
        await this.updateConversation(conversation.id, { isArchived: true })
        archivedCount++
      }
    }
    
    return archivedCount
  }

  // Private Helper Methods
  private async updateTemplateUsage(templateId: string): Promise<void> {
    try {
      const template = await this.getTemplate(templateId)
      if (template) {
        template.usageCount++
        template.updatedAt = Date.now()
        await this.storage.saveTemplate(template)
      }
    } catch (error) {
      console.error('Failed to update template usage:', error)
    }
  }

  private async updateConversationTopics(conversation: Conversation, content: string): Promise<void> {
    // Simple topic extraction - could be enhanced with NLP
    const words = content.toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter(word => word.length > 3)

    const commonWords = ['this', 'that', 'with', 'have', 'will', 'from', 'they', 'know', 'want', 'been', 'good', 'much', 'some', 'time', 'very', 'when', 'come', 'here', 'just', 'like', 'long', 'make', 'many', 'over', 'such', 'take', 'than', 'them', 'well', 'were']
    
    const topics = words
      .filter(word => !commonWords.includes(word))
      .reduce((acc, word) => {
        acc[word] = (acc[word] || 0) + 1
        return acc
      }, {} as Record<string, number>)

    const topTopics = Object.entries(topics)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 5)
      .map(([word]) => word)

    // Merge with existing topics
    const existingTopics = new Set(conversation.metadata.topics)
    topTopics.forEach(topic => existingTopics.add(topic))
    
    conversation.metadata.topics = Array.from(existingTopics).slice(0, 10)
  }

  private convertToMarkdown(conversation: Conversation): string {
    let markdown = `# ${conversation.title}\n\n`
    markdown += `**Created:** ${new Date(conversation.createdAt).toLocaleString()}\n`
    markdown += `**Updated:** ${new Date(conversation.updatedAt).toLocaleString()}\n`
    markdown += `**Provider:** ${conversation.provider}\n`
    markdown += `**Model:** ${conversation.model}\n\n`

    if (conversation.tags.length > 0) {
      markdown += `**Tags:** ${conversation.tags.join(', ')}\n\n`
    }

    markdown += '---\n\n'

    for (const message of conversation.messages) {
      markdown += `## ${message.role.charAt(0).toUpperCase() + message.role.slice(1)}\n\n`
      markdown += `${message.content}\n\n`
      
      if (message.tokenUsage) {
        markdown += `*Tokens: ${message.tokenUsage.total}*\n\n`
      }
      
      markdown += '---\n\n'
    }

    return markdown
  }

  private convertToText(conversation: Conversation): string {
    let text = `${conversation.title}\n`
    text += `${'='.repeat(conversation.title.length)}\n\n`
    text += `Created: ${new Date(conversation.createdAt).toLocaleString()}\n`
    text += `Updated: ${new Date(conversation.updatedAt).toLocaleString()}\n`
    text += `Provider: ${conversation.provider}\n`
    text += `Model: ${conversation.model}\n\n`

    if (conversation.tags.length > 0) {
      text += `Tags: ${conversation.tags.join(', ')}\n\n`
    }

    for (const message of conversation.messages) {
      text += `${message.role.toUpperCase()}: ${message.content}\n\n`
    }

    return text
  }
}