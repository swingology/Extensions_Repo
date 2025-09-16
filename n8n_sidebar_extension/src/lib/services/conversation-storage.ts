import { 
  Conversation, 
  ConversationFolder, 
  ConversationTemplate, 
  ConversationExport, 
  ConversationImport,
  ConversationSearchResult,
  ConversationAnalytics
} from '@/types/chat'

export interface ConversationStorageConfig {
  enableFullTextSearch: boolean
  maxConversations: number
  maxMessagesPerConversation: number
  retentionDays: number
  enableCompression: boolean
  enableEncryption: boolean
  backupFrequency: 'never' | 'daily' | 'weekly' | 'monthly'
  enableAnalytics: boolean
}

export class ConversationStorageService {
  private static instance: ConversationStorageService
  private config: ConversationStorageConfig
  private searchIndex: Map<string, Set<string>> = new Map()
  private conversationCache: Map<string, Conversation> = new Map()
  
  static getInstance(): ConversationStorageService {
    if (!ConversationStorageService.instance) {
      ConversationStorageService.instance = new ConversationStorageService()
    }
    return ConversationStorageService.instance
  }

  private constructor() {
    this.config = {
      enableFullTextSearch: true,
      maxConversations: 1000,
      maxMessagesPerConversation: 500,
      retentionDays: 365,
      enableCompression: false,
      enableEncryption: false,
      backupFrequency: 'weekly',
      enableAnalytics: true
    }
    this.initializeStorage()
  }

  private async initializeStorage(): Promise<void> {
    // Initialize storage structure and build search index
    await this.buildSearchIndex()
    await this.performMaintenance()
  }

  // Conversation CRUD Operations
  async saveConversation(conversation: Conversation): Promise<void> {
    try {
      // Validate conversation
      this.validateConversation(conversation)
      
      // Apply retention policy
      if (conversation.messages.length > this.config.maxMessagesPerConversation) {
        conversation.messages = conversation.messages.slice(-this.config.maxMessagesPerConversation)
      }

      // Update metadata
      conversation.updatedAt = Date.now()
      conversation.metadata.messageCount = conversation.messages.length
      conversation.metadata.totalTokens = this.calculateTotalTokens(conversation)
      conversation.metadata.lastActivity = Date.now()

      // Cache the conversation
      this.conversationCache.set(conversation.id, conversation)

      // Store in Chrome storage
      const { conversations = {} } = await chrome.storage.local.get('conversations')
      conversations[conversation.id] = this.config.enableCompression 
        ? this.compressConversation(conversation) 
        : conversation
      
      await chrome.storage.local.set({ conversations })

      // Update search index
      if (this.config.enableFullTextSearch) {
        this.updateSearchIndex(conversation)
      }

      // Update analytics
      if (this.config.enableAnalytics) {
        await this.updateAnalytics(conversation)
      }

    } catch (error) {
      console.error('Failed to save conversation:', error)
      throw new Error(`Failed to save conversation: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  async getConversation(id: string): Promise<Conversation | null> {
    try {
      // Check cache first
      if (this.conversationCache.has(id)) {
        return this.conversationCache.get(id)!
      }

      // Load from storage
      const { conversations = {} } = await chrome.storage.local.get('conversations')
      const storedConversation = conversations[id]
      
      if (!storedConversation) {
        return null
      }

      // Decompress if needed
      const conversation = this.config.enableCompression
        ? this.decompressConversation(storedConversation)
        : storedConversation

      // Cache the conversation
      this.conversationCache.set(id, conversation)
      
      return conversation
    } catch (error) {
      console.error('Failed to get conversation:', error)
      throw new Error(`Failed to get conversation: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  async getAllConversations(): Promise<Conversation[]> {
    try {
      const { conversations = {} } = await chrome.storage.local.get('conversations')
      const conversationList: Conversation[] = []

      for (const [id, storedConversation] of Object.entries(conversations)) {
        const conversation = this.config.enableCompression
          ? this.decompressConversation(storedConversation)
          : storedConversation as Conversation

        conversationList.push(conversation)
        
        // Update cache
        this.conversationCache.set(id, conversation)
      }

      return conversationList.sort((a, b) => b.updatedAt - a.updatedAt)
    } catch (error) {
      console.error('Failed to get all conversations:', error)
      throw new Error(`Failed to get conversations: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  async deleteConversation(id: string): Promise<void> {
    try {
      const { conversations = {} } = await chrome.storage.local.get('conversations')
      delete conversations[id]
      
      await chrome.storage.local.set({ conversations })
      
      // Remove from cache
      this.conversationCache.delete(id)
      
      // Remove from search index
      this.removeFromSearchIndex(id)
      
      // Update analytics
      if (this.config.enableAnalytics) {
        await this.decrementAnalyticsCount()
      }
    } catch (error) {
      console.error('Failed to delete conversation:', error)
      throw new Error(`Failed to delete conversation: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  async updateConversation(id: string, updates: Partial<Conversation>): Promise<void> {
    try {
      const conversation = await this.getConversation(id)
      if (!conversation) {
        throw new Error('Conversation not found')
      }

      const updatedConversation = { ...conversation, ...updates, updatedAt: Date.now() }
      await this.saveConversation(updatedConversation)
    } catch (error) {
      console.error('Failed to update conversation:', error)
      throw new Error(`Failed to update conversation: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  // Folder Management
  async saveFolder(folder: ConversationFolder): Promise<void> {
    try {
      const { folders = {} } = await chrome.storage.local.get('folders')
      folders[folder.id] = folder
      await chrome.storage.local.set({ folders })
    } catch (error) {
      console.error('Failed to save folder:', error)
      throw error
    }
  }

  async getAllFolders(): Promise<ConversationFolder[]> {
    try {
      const { folders = {} } = await chrome.storage.local.get('folders')
      return Object.values(folders) as ConversationFolder[]
    } catch (error) {
      console.error('Failed to get folders:', error)
      throw error
    }
  }

  async deleteFolder(id: string): Promise<void> {
    try {
      const { folders = {} } = await chrome.storage.local.get('folders')
      delete folders[id]
      await chrome.storage.local.set({ folders })

      // Move conversations out of the deleted folder
      const conversations = await this.getAllConversations()
      const updates = conversations
        .filter(conv => conv.folderId === id)
        .map(conv => this.updateConversation(conv.id, { folderId: undefined }))
      
      await Promise.all(updates)
    } catch (error) {
      console.error('Failed to delete folder:', error)
      throw error
    }
  }

  // Template Management
  async saveTemplate(template: ConversationTemplate): Promise<void> {
    try {
      const { templates = {} } = await chrome.storage.local.get('templates')
      templates[template.id] = template
      await chrome.storage.local.set({ templates })
    } catch (error) {
      console.error('Failed to save template:', error)
      throw error
    }
  }

  async getAllTemplates(): Promise<ConversationTemplate[]> {
    try {
      const { templates = {} } = await chrome.storage.local.get('templates')
      return Object.values(templates) as ConversationTemplate[]
    } catch (error) {
      console.error('Failed to get templates:', error)
      throw error
    }
  }

  async deleteTemplate(id: string): Promise<void> {
    try {
      const { templates = {} } = await chrome.storage.local.get('templates')
      delete templates[id]
      await chrome.storage.local.set({ templates })
    } catch (error) {
      console.error('Failed to delete template:', error)
      throw error
    }
  }

  // Search and Filtering
  async searchConversations(query: string): Promise<ConversationSearchResult[]> {
    if (!this.config.enableFullTextSearch) {
      return this.basicSearch(query)
    }

    try {
      const results: ConversationSearchResult[] = []
      const queryTerms = query.toLowerCase().split(' ').filter(term => term.length > 0)
      
      for (const [term, conversationIds] of this.searchIndex) {
        if (queryTerms.some(queryTerm => term.includes(queryTerm))) {
          for (const conversationId of conversationIds) {
            const conversation = await this.getConversation(conversationId)
            if (conversation) {
              const score = this.calculateSearchScore(conversation, queryTerms)
              const snippet = this.extractSnippet(conversation, queryTerms)
              
              results.push({
                conversationId: conversation.id,
                title: conversation.title,
                snippet,
                score,
                highlightedText: this.highlightText(snippet, queryTerms),
                matchType: this.getMatchType(conversation, queryTerms)
              })
            }
          }
        }
      }

      return results
        .sort((a, b) => b.score - a.score)
        .slice(0, 50) // Limit results
    } catch (error) {
      console.error('Search failed:', error)
      return []
    }
  }

  private async basicSearch(query: string): Promise<ConversationSearchResult[]> {
    const conversations = await this.getAllConversations()
    const results: ConversationSearchResult[] = []
    const queryLower = query.toLowerCase()

    for (const conversation of conversations) {
      let score = 0
      let matchType: ConversationSearchResult['matchType'] = 'content'

      // Check title
      if (conversation.title.toLowerCase().includes(queryLower)) {
        score += 10
        matchType = 'title'
      }

      // Check message content
      for (const message of conversation.messages) {
        if (message.content.toLowerCase().includes(queryLower)) {
          score += 1
        }
      }

      // Check tags
      if (conversation.tags.some(tag => tag.toLowerCase().includes(queryLower))) {
        score += 5
        matchType = 'tags'
      }

      if (score > 0) {
        results.push({
          conversationId: conversation.id,
          title: conversation.title,
          snippet: this.extractSnippet(conversation, [queryLower]),
          score,
          matchType
        })
      }
    }

    return results.sort((a, b) => b.score - a.score).slice(0, 50)
  }

  // Export and Import
  async exportConversation(id: string, format: 'json' | 'markdown' | 'txt' = 'json'): Promise<ConversationExport> {
    const conversation = await this.getConversation(id)
    if (!conversation) {
      throw new Error('Conversation not found')
    }

    return {
      version: '1.0',
      exportedAt: Date.now(),
      conversation,
      includeAttachments: true,
      includeMetadata: true,
      format,
      checksum: this.calculateChecksum(conversation)
    }
  }

  async importConversation(importData: ConversationImport): Promise<string> {
    try {
      const { data, options } = importData
      let conversation = data.conversation

      // Validate checksum if present
      if (data.checksum && this.calculateChecksum(conversation) !== data.checksum) {
        throw new Error('Import data integrity check failed')
      }

      // Handle ID conflicts
      if (!options.preserveIds || await this.getConversation(conversation.id)) {
        conversation.id = crypto.randomUUID()
      }

      // Update timestamps if needed
      if (!options.updateExisting) {
        conversation.createdAt = Date.now()
        conversation.updatedAt = Date.now()
      }

      await this.saveConversation(conversation)
      return conversation.id
    } catch (error) {
      console.error('Failed to import conversation:', error)
      throw new Error(`Import failed: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  // Analytics
  async getAnalytics(): Promise<ConversationAnalytics> {
    try {
      const conversations = await this.getAllConversations()
      const totalMessages = conversations.reduce((sum, conv) => sum + conv.messages.length, 0)
      const totalTokens = conversations.reduce((sum, conv) => sum + conv.metadata.totalTokens, 0)

      const providerUsage = conversations.reduce((acc, conv) => {
        acc[conv.provider] = (acc[conv.provider] || 0) + 1
        return acc
      }, {} as Record<string, number>)

      const mostUsedProvider = Object.entries(providerUsage)
        .sort(([,a], [,b]) => b - a)[0]?.[0] || 'none'

      return {
        totalConversations: conversations.length,
        totalMessages,
        totalTokens,
        totalCost: this.estimateTotalCost(conversations),
        averageConversationLength: totalMessages / conversations.length || 0,
        mostUsedProvider,
        mostUsedModel: this.getMostUsedModel(conversations),
        topTopics: this.getTopTopics(conversations),
        usageByDay: this.getUsageByDay(conversations),
        costByProvider: this.getCostByProvider(conversations),
        workflowsGenerated: this.countWorkflowsGenerated(conversations),
        toolCallsExecuted: this.countToolCallsExecuted(conversations),
        averageResponseTime: this.calculateAverageResponseTime(conversations)
      }
    } catch (error) {
      console.error('Failed to get analytics:', error)
      throw error
    }
  }

  // Maintenance and Optimization
  async performMaintenance(): Promise<void> {
    try {
      await this.cleanupExpiredConversations()
      await this.optimizeStorage()
      await this.backupIfNeeded()
    } catch (error) {
      console.error('Maintenance failed:', error)
    }
  }

  async clearAllData(): Promise<void> {
    try {
      await chrome.storage.local.remove(['conversations', 'folders', 'templates', 'analytics'])
      this.conversationCache.clear()
      this.searchIndex.clear()
    } catch (error) {
      console.error('Failed to clear all data:', error)
      throw error
    }
  }

  // Private helper methods
  private validateConversation(conversation: Conversation): void {
    if (!conversation.id || !conversation.title || !Array.isArray(conversation.messages)) {
      throw new Error('Invalid conversation format')
    }
  }

  private calculateTotalTokens(conversation: Conversation): number {
    return conversation.messages.reduce((total, message) => {
      return total + (message.tokenUsage?.total || 0)
    }, 0)
  }

  private compressConversation(conversation: Conversation): any {
    // Simple compression placeholder - could implement actual compression
    return conversation
  }

  private decompressConversation(data: any): Conversation {
    // Simple decompression placeholder - could implement actual decompression
    return data as Conversation
  }

  private async buildSearchIndex(): Promise<void> {
    if (!this.config.enableFullTextSearch) return

    const conversations = await this.getAllConversations()
    this.searchIndex.clear()

    for (const conversation of conversations) {
      this.updateSearchIndex(conversation)
    }
  }

  private updateSearchIndex(conversation: Conversation): void {
    if (!this.config.enableFullTextSearch) return

    const terms = new Set<string>()
    
    // Index title
    conversation.title.toLowerCase().split(' ').forEach(term => terms.add(term))
    
    // Index message content
    conversation.messages.forEach(message => {
      message.content.toLowerCase().split(' ').forEach(term => {
        if (term.length > 2) terms.add(term)
      })
    })
    
    // Index tags
    conversation.tags.forEach(tag => terms.add(tag.toLowerCase()))

    // Update search index
    for (const term of terms) {
      if (!this.searchIndex.has(term)) {
        this.searchIndex.set(term, new Set())
      }
      this.searchIndex.get(term)!.add(conversation.id)
    }
  }

  private removeFromSearchIndex(conversationId: string): void {
    for (const [term, conversationIds] of this.searchIndex) {
      conversationIds.delete(conversationId)
      if (conversationIds.size === 0) {
        this.searchIndex.delete(term)
      }
    }
  }

  private calculateSearchScore(conversation: Conversation, queryTerms: string[]): number {
    let score = 0
    
    // Title matches get higher score
    const titleLower = conversation.title.toLowerCase()
    for (const term of queryTerms) {
      if (titleLower.includes(term)) {
        score += 10
      }
    }

    // Message content matches
    for (const message of conversation.messages) {
      const contentLower = message.content.toLowerCase()
      for (const term of queryTerms) {
        const matches = (contentLower.match(new RegExp(term, 'g')) || []).length
        score += matches
      }
    }

    // Recent conversations get slight boost
    const daysSinceUpdate = (Date.now() - conversation.updatedAt) / (1000 * 60 * 60 * 24)
    score += Math.max(0, 5 - daysSinceUpdate)

    return score
  }

  private extractSnippet(conversation: Conversation, queryTerms: string[]): string {
    // Find the first message containing a query term
    for (const message of conversation.messages) {
      const contentLower = message.content.toLowerCase()
      if (queryTerms.some(term => contentLower.includes(term))) {
        return message.content.slice(0, 200) + (message.content.length > 200 ? '...' : '')
      }
    }
    
    // Fallback to conversation title or first message
    return conversation.messages[0]?.content.slice(0, 200) || conversation.title
  }

  private highlightText(text: string, queryTerms: string[]): string {
    let highlighted = text
    for (const term of queryTerms) {
      const regex = new RegExp(`(${term})`, 'gi')
      highlighted = highlighted.replace(regex, '<mark>$1</mark>')
    }
    return highlighted
  }

  private getMatchType(conversation: Conversation, queryTerms: string[]): ConversationSearchResult['matchType'] {
    const titleLower = conversation.title.toLowerCase()
    if (queryTerms.some(term => titleLower.includes(term))) {
      return 'title'
    }
    
    if (queryTerms.some(term => conversation.tags.some(tag => tag.toLowerCase().includes(term)))) {
      return 'tags'
    }
    
    return 'content'
  }

  private calculateChecksum(conversation: Conversation): string {
    // Simple checksum - could use a proper hashing algorithm
    return btoa(JSON.stringify(conversation)).slice(0, 16)
  }

  private async updateAnalytics(_conversation: Conversation): Promise<void> {
    // Placeholder for analytics updates
    const { analytics = {} } = await chrome.storage.local.get('analytics')
    analytics.lastUpdated = Date.now()
    await chrome.storage.local.set({ analytics })
  }

  private async decrementAnalyticsCount(): Promise<void> {
    // Placeholder for analytics decrements
  }

  private async cleanupExpiredConversations(): Promise<void> {
    if (this.config.retentionDays <= 0) return

    const conversations = await this.getAllConversations()
    const cutoffDate = Date.now() - (this.config.retentionDays * 24 * 60 * 60 * 1000)
    
    const expiredIds = conversations
      .filter(conv => conv.updatedAt < cutoffDate)
      .map(conv => conv.id)

    for (const id of expiredIds) {
      await this.deleteConversation(id)
    }
  }

  private async optimizeStorage(): Promise<void> {
    // Placeholder for storage optimization
  }

  private async backupIfNeeded(): Promise<void> {
    // Placeholder for backup functionality
  }

  private estimateTotalCost(conversations: Conversation[]): number {
    // Placeholder cost estimation
    return conversations.reduce((total, conv) => 
      total + conv.metadata.estimatedCost, 0)
  }

  private getMostUsedModel(conversations: Conversation[]): string {
    const modelUsage: Record<string, number> = {}
    conversations.forEach(conv => {
      modelUsage[conv.model] = (modelUsage[conv.model] || 0) + 1
    })
    return Object.entries(modelUsage)
      .sort(([,a], [,b]) => b - a)[0]?.[0] || 'none'
  }

  private getTopTopics(conversations: Conversation[]): Array<{ topic: string; count: number }> {
    const topicCounts: Record<string, number> = {}
    conversations.forEach(conv => {
      conv.metadata.topics.forEach(topic => {
        topicCounts[topic] = (topicCounts[topic] || 0) + 1
      })
    })
    return Object.entries(topicCounts)
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10)
  }

  private getUsageByDay(_conversations: Conversation[]): Array<{ date: string; messages: number; tokens: number }> {
    // Placeholder implementation
    return []
  }

  private getCostByProvider(conversations: Conversation[]): Record<string, number> {
    const costs: Record<string, number> = {}
    conversations.forEach(conv => {
      costs[conv.provider] = (costs[conv.provider] || 0) + conv.metadata.estimatedCost
    })
    return costs
  }

  private countWorkflowsGenerated(conversations: Conversation[]): number {
    return conversations.reduce((total, conv) => 
      total + conv.metadata.workflowsGenerated, 0)
  }

  private countToolCallsExecuted(conversations: Conversation[]): number {
    return conversations.reduce((total, conv) => 
      total + conv.metadata.toolCallsExecuted, 0)
  }

  private calculateAverageResponseTime(conversations: Conversation[]): number {
    const responseTimes = conversations.map(conv => conv.metadata.averageResponseTime)
      .filter(time => time > 0)
    return responseTimes.length > 0 
      ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length 
      : 0
  }
}