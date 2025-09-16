import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { Server, ExtensionSettings, QuickSlot, Schedule, AsyncJob } from '@/types'
import { 
  Conversation, 
  ConversationFolder, 
  ConversationTemplate, 
  ChatState, 
  ChatSettings,
  ChatFilters,
  ChatMessage 
} from '@/types/chat'
import { StorageManager } from '@/lib/storage'
import { ConversationManager } from '@/lib/services/conversation-manager'

interface ExtensionStore {
  // UI State
  currentTab: string
  setCurrentTab: (tab: string) => void
  currentServerId: string
  setCurrentServerId: (serverId: string) => void
  mode: 'workflow' | 'chat'
  setMode: (mode: 'workflow' | 'chat') => void
  
  // Servers
  servers: Server[]
  setServers: (servers: Server[]) => void
  addServer: (server: Server) => void
  updateServer: (serverId: string, updates: Partial<Server>) => void
  removeServer: (serverId: string) => void
  getCurrentServer: () => Server | null
  
  // Quick Slots
  quickSlots: QuickSlot[]
  setQuickSlots: (slots: QuickSlot[]) => void
  updateQuickSlot: (slotId: number, updates: Partial<QuickSlot>) => void
  reorderQuickSlots: (fromSlotId: number, toSlotId: number) => void
  resetQuickSlots: () => void
  pinWorkflowToQuickSlot: (workflowId: string, serverId: string, workflowRef: any) => Promise<number | null>
  unpinWorkflowFromQuickSlot: (workflowId: string) => Promise<void>
  isWorkflowPinned: (workflowId: string) => boolean
  
  // Schedules
  schedules: Schedule[]
  setSchedules: (schedules: Schedule[]) => void
  addSchedule: (schedule: Schedule) => void
  updateSchedule: (scheduleId: string, updates: Partial<Schedule>) => void
  removeSchedule: (scheduleId: string) => void
  
  // Async Jobs
  asyncJobs: AsyncJob[]
  setAsyncJobs: (jobs: AsyncJob[]) => void
  addAsyncJob: (job: AsyncJob) => void
  updateAsyncJob: (jobId: string, updates: Partial<AsyncJob>) => void
  removeAsyncJob: (jobId: string) => void
  
  // Settings
  settings: ExtensionSettings
  setSettings: (settings: ExtensionSettings) => void
  updateSettings: (updates: Partial<ExtensionSettings>) => void
  
  // Loading states
  loading: Record<string, boolean>
  setLoading: (key: string, loading: boolean) => void
  
  // Error states
  errors: Record<string, string | null>
  setError: (key: string, error: string | null) => void
  
  // Chat State
  chatState: ChatState
  setChatState: (state: Partial<ChatState>) => void
  
  // Chat Settings
  chatSettings: ChatSettings
  updateChatSettings: (updates: Partial<ChatSettings>) => void
  
  // Conversation Management
  conversations: Record<string, Conversation>
  setConversations: (conversations: Record<string, Conversation>) => void
  addConversation: (conversation: Conversation) => void
  updateConversation: (id: string, updates: Partial<Conversation>) => void
  removeConversation: (id: string) => void
  getConversation: (id: string) => Conversation | null
  
  // Active Conversation
  activeConversationId: string | null
  setActiveConversation: (id: string | null) => void
  getActiveConversation: () => Conversation | null
  
  // Folders
  conversationFolders: Record<string, ConversationFolder>
  setConversationFolders: (folders: Record<string, ConversationFolder>) => void
  addConversationFolder: (folder: ConversationFolder) => void
  updateConversationFolder: (id: string, updates: Partial<ConversationFolder>) => void
  removeConversationFolder: (id: string) => void
  
  // Templates
  conversationTemplates: Record<string, ConversationTemplate>
  setConversationTemplates: (templates: Record<string, ConversationTemplate>) => void
  addConversationTemplate: (template: ConversationTemplate) => void
  removeConversationTemplate: (id: string) => void
  
  // Chat Actions
  createNewConversation: (title?: string, templateId?: string) => Promise<string>
  deleteConversation: (id: string) => Promise<void>
  duplicateConversation: (id: string) => Promise<string>
  addMessageToConversation: (conversationId: string, message: Partial<ChatMessage>) => Promise<ChatMessage>
  searchConversations: (query: string) => Promise<void>
  
  // Chat Filters and Search
  setChatFilters: (filters: Partial<ChatFilters>) => void
  setSearchQuery: (query: string) => void
  setSelectedFolderId: (folderId: string | null) => void
  setSortBy: (sortBy: ChatState['sortBy']) => void
  setSortOrder: (order: 'asc' | 'desc') => void
  setViewMode: (mode: 'list' | 'grid' | 'compact') => void
  
  // Async Chat Operations
  loadConversations: () => Promise<void>
  loadConversation: (id: string) => Promise<Conversation | null>
  syncConversations: () => Promise<void>
}

const defaultSettings: ExtensionSettings = {
  theme: 'system',
  telemetryEnabled: false,
  asyncExecutionMode: 'foreground',
  stallThresholdMinutes: 5,
  maxConcurrentJobs: 2,
  secretsStorageMode: 'session',
  networkTimeoutMs: 30000,
  enforceTlsOnly: true,
  enableRateLimiting: true,
  maxApiRequestsPerMinute: 60,
  enableDataDeletion: true,
  piiRedactionEnabled: true
}

const defaultQuickSlots: QuickSlot[] = Array.from({ length: 6 }, (_, i) => ({
  id: i + 1,
  title: `Quick Action ${i + 1}`,
  serverId: '',
  workflowRef: {},
  method: 'POST'
}))

const defaultChatSettings: ChatSettings = {
  defaultProvider: 'anthropic',
  defaultModel: 'claude-sonnet-4-20250514',
  defaultTemperature: 0.7,
  defaultMaxTokens: 2048,
  autoSave: true,
  showTokenUsage: true,
  showCosts: true,
  enableMarkdown: true,
  enableCodeHighlighting: true,
  enableAutoComplete: true,
  messagePageSize: 50,
  exportFormat: 'json',
  backupFrequency: 'weekly',
  retentionDays: 365,
  enableAnalytics: true
}

const defaultChatState: ChatState = {
  conversations: {},
  folders: {},
  templates: {},
  activeConversationId: undefined,
  searchQuery: '',
  selectedFolderId: undefined,
  viewMode: 'list',
  sortBy: 'recent',
  sortOrder: 'desc',
  filters: {
    providers: [],
    tags: [],
    hasWorkflows: false,
    hasTools: false
  },
  isLoading: false
}

export const useExtensionStore = create<ExtensionStore>()(
  persist(
    (set, get) => ({
      // UI State
      currentTab: 'workflows',
      setCurrentTab: (tab) => set({ currentTab: tab }),
      currentServerId: '',
      setCurrentServerId: (serverId) => set({ currentServerId: serverId }),
      mode: 'workflow',
      setMode: (mode) => set({ mode, currentTab: mode === 'workflow' ? 'workflows' : 'chat' }),
      
      // Servers
      servers: [],
      setServers: (servers) => set({ servers }),
      addServer: (server) => set((state) => ({ servers: [...state.servers, server] })),
      updateServer: (serverId, updates) => set((state) => ({
        servers: state.servers.map(s => s.id === serverId ? { ...s, ...updates } : s)
      })),
      removeServer: (serverId) => set((state) => ({
        servers: state.servers.filter(s => s.id !== serverId)
      })),
      getCurrentServer: () => {
        const { servers, currentServerId } = get()
        return servers.find(s => s.id === currentServerId) || servers[0] || null
      },
      
      // Quick Slots
      quickSlots: defaultQuickSlots,
      setQuickSlots: (slots) => set({ quickSlots: slots }),
      updateQuickSlot: (slotId, updates) => set((state) => ({
        quickSlots: state.quickSlots.map(slot => 
          slot.id === slotId ? { ...slot, ...updates } : slot
        )
      })),
      reorderQuickSlots: (fromSlotId, toSlotId) => set((state) => {
        const slots = [...state.quickSlots]
        const fromIndex = slots.findIndex(s => s.id === fromSlotId)
        const toIndex = slots.findIndex(s => s.id === toSlotId)
        
        if (fromIndex === -1 || toIndex === -1) return state
        
        // Swap the slot configurations but keep the IDs
        const fromSlot = { ...slots[fromIndex] }
        const toSlot = { ...slots[toIndex] }
        
        // Swap everything except the id
        const { id: fromId, ...fromRest } = fromSlot
        const { id: toId, ...toRest } = toSlot
        
        slots[fromIndex] = { id: fromId, ...toRest }
        slots[toIndex] = { id: toId, ...fromRest }
        
        return { quickSlots: slots }
      }),
      resetQuickSlots: () => set({ quickSlots: defaultQuickSlots }),
      pinWorkflowToQuickSlot: async (workflowId, serverId, workflowRef) => {
        const storageManager = StorageManager.getInstance()
        const slotId = await storageManager.pinWorkflowToQuickSlot(workflowId, serverId, workflowRef)
        if (slotId) {
          const updatedSlots = await storageManager.getQuickSlots()
          set({ quickSlots: updatedSlots })
        }
        return slotId
      },
      unpinWorkflowFromQuickSlot: async (workflowId) => {
        const storageManager = StorageManager.getInstance()
        await storageManager.unpinWorkflowFromQuickSlot(workflowId)
        const updatedSlots = await storageManager.getQuickSlots()
        set({ quickSlots: updatedSlots })
      },
      isWorkflowPinned: (workflowId) => {
        const { quickSlots } = get()
        return quickSlots.some(slot => slot.workflowId === workflowId && slot.isPinned)
      },
      
      // Schedules
      schedules: [],
      setSchedules: (schedules) => set({ schedules }),
      addSchedule: (schedule) => set((state) => ({ schedules: [...state.schedules, schedule] })),
      updateSchedule: (scheduleId, updates) => set((state) => ({
        schedules: state.schedules.map(s => s.id === scheduleId ? { ...s, ...updates } : s)
      })),
      removeSchedule: (scheduleId) => set((state) => ({
        schedules: state.schedules.filter(s => s.id !== scheduleId)
      })),
      
      // Async Jobs
      asyncJobs: [],
      setAsyncJobs: (jobs) => set({ asyncJobs: jobs }),
      addAsyncJob: (job) => set((state) => ({ asyncJobs: [...state.asyncJobs, job] })),
      updateAsyncJob: (jobId, updates) => set((state) => ({
        asyncJobs: state.asyncJobs.map(job => 
          job.id === jobId ? { ...job, ...updates } : job
        )
      })),
      removeAsyncJob: (jobId) => set((state) => ({
        asyncJobs: state.asyncJobs.filter(job => job.id !== jobId)
      })),
      
      // Settings
      settings: defaultSettings,
      setSettings: (settings) => set({ settings }),
      updateSettings: (updates) => set((state) => ({
        settings: { ...state.settings, ...updates }
      })),
      
      // Loading states
      loading: {},
      setLoading: (key, loading) => set((state) => ({
        loading: { ...state.loading, [key]: loading }
      })),
      
      // Error states
      errors: {},
      setError: (key, error) => set((state) => ({
        errors: { ...state.errors, [key]: error }
      })),
      
      // Chat State
      chatState: defaultChatState,
      setChatState: (updates) => set((state) => ({
        chatState: { ...state.chatState, ...updates }
      })),
      
      // Chat Settings
      chatSettings: defaultChatSettings,
      updateChatSettings: (updates) => set((state) => ({
        chatSettings: { ...state.chatSettings, ...updates }
      })),
      
      // Conversation Management
      conversations: {},
      setConversations: (conversations) => set({ conversations }),
      addConversation: (conversation) => set((state) => ({
        conversations: { ...state.conversations, [conversation.id]: conversation },
        chatState: { ...state.chatState, activeConversationId: conversation.id }
      })),
      updateConversation: (id, updates) => set((state) => ({
        conversations: {
          ...state.conversations,
          [id]: state.conversations[id] ? { ...state.conversations[id], ...updates } : state.conversations[id]
        }
      })),
      removeConversation: (id) => set((state) => {
        const { [id]: removed, ...remaining } = state.conversations
        return {
          conversations: remaining,
          chatState: {
            ...state.chatState,
            activeConversationId: state.chatState.activeConversationId === id ? undefined : state.chatState.activeConversationId
          }
        }
      }),
      getConversation: (id) => {
        const { conversations } = get()
        return conversations[id] || null
      },
      
      // Active Conversation
      activeConversationId: null,
      setActiveConversation: (id) => set((state) => ({
        activeConversationId: id,
        chatState: { ...state.chatState, activeConversationId: id || undefined }
      })),
      getActiveConversation: () => {
        const { conversations, activeConversationId } = get()
        return activeConversationId ? conversations[activeConversationId] || null : null
      },
      
      // Folders
      conversationFolders: {},
      setConversationFolders: (folders) => set({ conversationFolders: folders }),
      addConversationFolder: (folder) => set((state) => ({
        conversationFolders: { ...state.conversationFolders, [folder.id]: folder }
      })),
      updateConversationFolder: (id, updates) => set((state) => ({
        conversationFolders: {
          ...state.conversationFolders,
          [id]: state.conversationFolders[id] ? { ...state.conversationFolders[id], ...updates } : state.conversationFolders[id]
        }
      })),
      removeConversationFolder: (id) => set((state) => {
        const { [id]: removed, ...remaining } = state.conversationFolders
        return { conversationFolders: remaining }
      }),
      
      // Templates
      conversationTemplates: {},
      setConversationTemplates: (templates) => set({ conversationTemplates: templates }),
      addConversationTemplate: (template) => set((state) => ({
        conversationTemplates: { ...state.conversationTemplates, [template.id]: template }
      })),
      removeConversationTemplate: (id) => set((state) => {
        const { [id]: removed, ...remaining } = state.conversationTemplates
        return { conversationTemplates: remaining }
      }),
      
      // Chat Actions
      createNewConversation: async (title, templateId) => {
        const { chatSettings } = get()
        const conversationManager = ConversationManager.getInstance()
        const conversation = await conversationManager.createConversation({
          title,
          templateId,
          provider: chatSettings.defaultProvider,
          model: chatSettings.defaultModel
        })
        
        set((state) => ({
          conversations: { ...state.conversations, [conversation.id]: conversation },
          activeConversationId: conversation.id,
          chatState: { ...state.chatState, activeConversationId: conversation.id }
        }))
        
        return conversation.id
      },
      
      deleteConversation: async (id) => {
        const conversationManager = ConversationManager.getInstance()
        await conversationManager.deleteConversation(id)
        
        set((state) => {
          const { [id]: removed, ...remaining } = state.conversations
          return {
            conversations: remaining,
            activeConversationId: state.activeConversationId === id ? null : state.activeConversationId,
            chatState: {
              ...state.chatState,
              activeConversationId: state.chatState.activeConversationId === id ? undefined : state.chatState.activeConversationId
            }
          }
        })
      },
      
      duplicateConversation: async (id) => {
        const conversationManager = ConversationManager.getInstance()
        const newConversation = await conversationManager.duplicateConversation(id)
        
        set((state) => ({
          conversations: { ...state.conversations, [newConversation.id]: newConversation },
          activeConversationId: newConversation.id,
          chatState: { ...state.chatState, activeConversationId: newConversation.id }
        }))
        
        return newConversation.id
      },
      
      addMessageToConversation: async (conversationId, message) => {
        const conversationManager = ConversationManager.getInstance()
        const newMessage = await conversationManager.addMessage(conversationId, message)
        
        // Update the conversation in store
        const conversation = await conversationManager.getConversation(conversationId)
        if (conversation) {
          set((state) => ({
            conversations: { ...state.conversations, [conversationId]: conversation }
          }))
        }
        
        return newMessage
      },
      
      searchConversations: async (query) => {
        set((state) => ({
          chatState: { ...state.chatState, searchQuery: query, isLoading: true }
        }))
        
        try {
          const conversationManager = ConversationManager.getInstance()
          await conversationManager.searchConversations(query)
          
          // For now, just update the search query - results could be stored separately
          set((state) => ({
            chatState: { ...state.chatState, searchQuery: query, isLoading: false }
          }))
        } catch (error) {
          set((state) => ({
            chatState: { ...state.chatState, isLoading: false, error: 'Search failed' }
          }))
        }
      },
      
      // Chat Filters and Search
      setChatFilters: (filters) => set((state) => ({
        chatState: { ...state.chatState, filters: { ...state.chatState.filters, ...filters } }
      })),
      
      setSearchQuery: (query) => set((state) => ({
        chatState: { ...state.chatState, searchQuery: query }
      })),
      
      setSelectedFolderId: (folderId) => set((state) => ({
        chatState: { ...state.chatState, selectedFolderId: folderId || undefined }
      })),
      
      setSortBy: (sortBy) => set((state) => ({
        chatState: { ...state.chatState, sortBy }
      })),
      
      setSortOrder: (sortOrder) => set((state) => ({
        chatState: { ...state.chatState, sortOrder }
      })),
      
      setViewMode: (viewMode) => set((state) => ({
        chatState: { ...state.chatState, viewMode }
      })),
      
      // Async Chat Operations
      loadConversations: async () => {
        set((state) => ({
          chatState: { ...state.chatState, isLoading: true }
        }))
        
        try {
          const conversationManager = ConversationManager.getInstance()
          const conversations = await conversationManager.listConversations()
          const folders = await conversationManager.getFolders()
          const templates = await conversationManager.getTemplates()
          
          const conversationsMap = conversations.reduce((acc, conv) => {
            acc[conv.id] = conv
            return acc
          }, {} as Record<string, Conversation>)
          
          const foldersMap = folders.reduce((acc, folder) => {
            acc[folder.id] = folder
            return acc
          }, {} as Record<string, ConversationFolder>)
          
          const templatesMap = templates.reduce((acc, template) => {
            acc[template.id] = template
            return acc
          }, {} as Record<string, ConversationTemplate>)
          
          set((state) => ({
            conversations: conversationsMap,
            conversationFolders: foldersMap,
            conversationTemplates: templatesMap,
            chatState: { ...state.chatState, isLoading: false }
          }))
        } catch (error) {
          set((state) => ({
            chatState: { ...state.chatState, isLoading: false, error: 'Failed to load conversations' }
          }))
        }
      },
      
      loadConversation: async (id) => {
        try {
          const conversationManager = ConversationManager.getInstance()
          const conversation = await conversationManager.getConversation(id)
          
          if (conversation) {
            set((state) => ({
              conversations: { ...state.conversations, [id]: conversation }
            }))
          }
          
          return conversation
        } catch (error) {
          console.error('Failed to load conversation:', error)
          return null
        }
      },
      
      syncConversations: async () => {
        // Sync conversations with storage
        await get().loadConversations()
      }
    }),
    {
      name: 'n8n-extension-store',
      partialize: (state) => ({
        currentTab: state.currentTab,
        currentServerId: state.currentServerId,
        mode: state.mode,
        servers: state.servers,
        quickSlots: state.quickSlots,
        schedules: state.schedules,
        settings: state.settings,
        // Chat state - persist chat settings and UI state, but not conversations (handled by ConversationStorage)
        chatSettings: state.chatSettings,
        activeConversationId: state.activeConversationId,
        chatState: {
          ...state.chatState,
          // Don't persist the actual conversations, folders, templates - they're handled by storage service
          conversations: {},
          folders: {},
          templates: {},
          isLoading: false,
          error: undefined
        }
        // Don't persist asyncJobs, loading, errors, or conversation data
      })
    }
  )
)