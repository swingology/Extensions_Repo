import { useMemo } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'

export function CollapsedConversationList() {
  const {
    conversations,
    chatState,
    activeConversationId,
    setActiveConversation
  } = useExtensionStore()

  // Filter and sort conversations (same logic as ConversationList)
  const filteredConversations = useMemo(() => {
    let filtered = Object.values(conversations)

    // Apply search filter
    if (chatState.searchQuery) {
      const query = chatState.searchQuery.toLowerCase()
      filtered = filtered.filter(conv => 
        conv.title.toLowerCase().includes(query) ||
        conv.messages.some(msg => msg.content.toLowerCase().includes(query)) ||
        conv.tags.some(tag => tag.toLowerCase().includes(query))
      )
    }

    // Apply folder filter
    if (chatState.selectedFolderId) {
      filtered = filtered.filter(conv => conv.folderId === chatState.selectedFolderId)
    }

    // Apply provider filter
    if (chatState.filters.providers.length > 0) {
      filtered = filtered.filter(conv => 
        chatState.filters.providers.includes(conv.provider)
      )
    }

    // Apply feature filters
    if (chatState.filters.hasWorkflows) {
      filtered = filtered.filter(conv => 
        conv.metadata.workflowsGenerated > 0
      )
    }

    if (chatState.filters.hasTools) {
      filtered = filtered.filter(conv => 
        conv.metadata.toolCallsExecuted > 0
      )
    }

    // Sort conversations
    filtered.sort((a, b) => {
      let comparison = 0
      
      switch (chatState.sortBy) {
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
      
      return chatState.sortOrder === 'asc' ? comparison : -comparison
    })

    return filtered
  }, [conversations, chatState])

  const handleConversationClick = (conversationId: string) => {
    setActiveConversation(conversationId)
  }

  const getProviderColor = (provider: string) => {
    switch (provider) {
      case 'openai':
        return 'bg-green-500'
      case 'anthropic':
        return 'bg-orange-500'
      default:
        return 'bg-gray-500'
    }
  }

  if (filteredConversations.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-32 text-center px-2">
        <svg className="w-6 h-6 text-gray-300 dark:text-gray-600 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
        </svg>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          No chats
        </p>
      </div>
    )
  }

  return (
    <div className="px-2 py-2 space-y-1.5">
      {filteredConversations.map((conversation, index) => (
        <button
          key={conversation.id}
          onClick={() => handleConversationClick(conversation.id)}
          className={`relative w-10 h-10 rounded-lg transition-all duration-200 flex items-center justify-center text-white font-bold text-sm border-2 mx-auto ${
            conversation.id === activeConversationId
              ? 'border-blue-500 ring-2 ring-blue-200 dark:ring-blue-800 scale-105'
              : 'border-transparent hover:border-gray-300 dark:hover:border-gray-600 hover:scale-110'
          } ${getProviderColor(conversation.provider)}`}
          title={`${conversation.title} (${conversation.messages.length} messages)`}
        >
          {/* Chat Number */}
          <span className="relative z-10">
            {index + 1}
          </span>

          {/* Indicators */}
          <div className="absolute top-0.5 right-0.5 flex flex-col gap-0.5">
            {/* Favorite indicator */}
            {conversation.isFavorite && (
              <div className="w-1.5 h-1.5 bg-yellow-400 rounded-full"></div>
            )}
            
            {/* Workflow indicator */}
            {conversation.metadata.workflowsGenerated > 0 && (
              <div className="w-1.5 h-1.5 bg-green-400 rounded-full"></div>
            )}
            
            {/* Tools indicator */}
            {conversation.metadata.toolCallsExecuted > 0 && (
              <div className="w-1.5 h-1.5 bg-purple-400 rounded-full"></div>
            )}

            {/* Archive indicator */}
            {conversation.isArchived && (
              <div className="w-1.5 h-1.5 bg-gray-400 rounded-full"></div>
            )}
          </div>

          {/* Active indicator */}
          {conversation.id === activeConversationId && (
            <div className="absolute inset-0 bg-white bg-opacity-20 rounded-lg"></div>
          )}
        </button>
      ))}
    </div>
  )
}