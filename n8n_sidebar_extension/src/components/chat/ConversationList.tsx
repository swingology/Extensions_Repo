import { useState, useMemo } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'
import { ConversationItem } from './ConversationItem'

export function ConversationList() {
  const {
    conversations,
    chatState,
    activeConversationId,
    setActiveConversation,
    deleteConversation,
    duplicateConversation,
    updateConversation
  } = useExtensionStore()

  const [contextMenu, setContextMenu] = useState<{
    conversationId: string
    x: number
    y: number
  } | null>(null)

  // Filter and sort conversations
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
    setContextMenu(null)
  }

  const handleContextMenu = (e: React.MouseEvent, conversationId: string) => {
    e.preventDefault()
    e.stopPropagation()
    
    setContextMenu({
      conversationId,
      x: e.clientX,
      y: e.clientY
    })
  }

  const handleContextMenuAction = async (action: string, conversationId: string) => {
    try {
      switch (action) {
        case 'duplicate':
          await duplicateConversation(conversationId)
          break
        case 'favorite':
          const conv = conversations[conversationId]
          await updateConversation(conversationId, { isFavorite: !conv.isFavorite })
          break
        case 'archive':
          const conversation = conversations[conversationId]
          await updateConversation(conversationId, { isArchived: !conversation.isArchived })
          break
        case 'delete':
          if (confirm('Are you sure you want to delete this conversation?')) {
            await deleteConversation(conversationId)
          }
          break
      }
    } catch (error) {
      console.error(`Failed to ${action} conversation:`, error)
    } finally {
      setContextMenu(null)
    }
  }

  // Close context menu when clicking outside
  const handleClickOutside = () => {
    if (contextMenu) {
      setContextMenu(null)
    }
  }

  if (chatState.isLoading) {
    return (
      <div className="flex items-center justify-center h-32">
        <div className="flex items-center space-x-2 text-gray-500 dark:text-gray-400">
          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-gray-400"></div>
          <span className="text-sm">Loading conversations...</span>
        </div>
      </div>
    )
  }

  if (filteredConversations.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-32 text-center px-4">
        <svg className="w-8 h-8 text-gray-300 dark:text-gray-600 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
        </svg>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-1">
          {chatState.searchQuery || Object.keys(chatState.filters).some(key => 
            Array.isArray(chatState.filters[key as keyof typeof chatState.filters]) 
              ? (chatState.filters[key as keyof typeof chatState.filters] as any[]).length > 0
              : chatState.filters[key as keyof typeof chatState.filters]
          ) ? 'No conversations match your filters' : 'No conversations yet'}
        </p>
        <p className="text-xs text-gray-400 dark:text-gray-500">
          {chatState.searchQuery ? 'Try adjusting your search' : 'Start a new conversation to begin'}
        </p>
      </div>
    )
  }

  return (
    <div className="relative" onClick={handleClickOutside}>
      <div className="divide-y divide-gray-200 dark:divide-gray-700">
        {filteredConversations.map((conversation) => (
          <ConversationItem
            key={conversation.id}
            conversation={conversation}
            isActive={conversation.id === activeConversationId}
            viewMode={chatState.viewMode}
            onClick={() => handleConversationClick(conversation.id)}
            onContextMenu={(e) => handleContextMenu(e, conversation.id)}
          />
        ))}
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <div
          className="fixed z-50 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg py-1 min-w-48"
          style={{ 
            left: contextMenu.x, 
            top: contextMenu.y,
            transform: 'translate(-50%, 0)'
          }}
        >
          <button
            onClick={() => handleContextMenuAction('duplicate', contextMenu.conversationId)}
            className="w-full text-left px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center"
          >
            <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
            Duplicate
          </button>
          
          <button
            onClick={() => handleContextMenuAction('favorite', contextMenu.conversationId)}
            className="w-full text-left px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center"
          >
            <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
            </svg>
            {conversations[contextMenu.conversationId]?.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          </button>
          
          <button
            onClick={() => handleContextMenuAction('archive', contextMenu.conversationId)}
            className="w-full text-left px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center"
          >
            <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
            </svg>
            {conversations[contextMenu.conversationId]?.isArchived ? 'Unarchive' : 'Archive'}
          </button>
          
          <div className="border-t border-gray-200 dark:border-gray-700 mt-1 pt-1">
            <button
              onClick={() => handleContextMenuAction('delete', contextMenu.conversationId)}
              className="w-full text-left px-3 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900 flex items-center"
            >
              <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
              Delete
            </button>
          </div>
        </div>
      )}
    </div>
  )
}