import { Conversation } from '@/types/chat'

export interface ConversationItemProps {
  conversation: Conversation
  isActive: boolean
  viewMode: 'list' | 'grid' | 'compact'
  onClick: () => void
  onContextMenu: (e: React.MouseEvent) => void
}

export function ConversationItem({
  conversation,
  isActive,
  viewMode,
  onClick,
  onContextMenu
}: ConversationItemProps) {
  const formatDate = (timestamp: number) => {
    const now = Date.now()
    const diff = now - timestamp
    const minutes = Math.floor(diff / (1000 * 60))
    const hours = Math.floor(diff / (1000 * 60 * 60))
    const days = Math.floor(diff / (1000 * 60 * 60 * 24))

    if (minutes < 1) return 'Just now'
    if (minutes < 60) return `${minutes}m ago`
    if (hours < 24) return `${hours}h ago`
    if (days < 7) return `${days}d ago`
    
    return new Date(timestamp).toLocaleDateString()
  }

  const getLastMessage = () => {
    const userMessages = conversation.messages.filter(m => m.role === 'user')
    const lastUserMessage = userMessages[userMessages.length - 1]
    return lastUserMessage?.content || 'No messages yet'
  }

  const getProviderIcon = (provider: string) => {
    switch (provider) {
      case 'openai':
        return (
          <div className="w-4 h-4 bg-green-500 rounded-sm flex items-center justify-center">
            <span className="text-xs font-bold text-white">AI</span>
          </div>
        )
      case 'anthropic':
        return (
          <div className="w-4 h-4 bg-orange-500 rounded-sm flex items-center justify-center">
            <span className="text-xs font-bold text-white">A</span>
          </div>
        )
      default:
        return (
          <div className="w-4 h-4 bg-gray-500 rounded-sm flex items-center justify-center">
            <span className="text-xs font-bold text-white">?</span>
          </div>
        )
    }
  }

  const truncateText = (text: string, maxLength: number) => {
    if (text.length <= maxLength) return text
    return text.substring(0, maxLength).trim() + '...'
  }

  if (viewMode === 'compact') {
    return (
      <div
        onClick={onClick}
        onContextMenu={onContextMenu}
        className={`px-3 py-2 cursor-pointer transition-colors duration-150 ${
          isActive 
            ? 'bg-blue-50 dark:bg-blue-900 border-r-2 border-blue-500' 
            : 'hover:bg-gray-50 dark:hover:bg-gray-700'
        }`}
      >
        <div className="flex items-center space-x-2">
          {getProviderIcon(conversation.provider)}
          
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <span className={`text-sm font-medium truncate ${
                isActive ? 'text-blue-700 dark:text-blue-300' : 'text-gray-900 dark:text-white'
              }`}>
                {conversation.title}
              </span>
              
              <span className="text-xs text-gray-400 dark:text-gray-500 ml-2 flex-shrink-0">
                {formatDate(conversation.updatedAt)}
              </span>
            </div>
          </div>

          {conversation.isFavorite && (
            <svg className="w-3 h-3 text-yellow-500" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
            </svg>
          )}
        </div>
      </div>
    )
  }

  return (
    <div
      onClick={onClick}
      onContextMenu={onContextMenu}
      className={`px-4 py-3 cursor-pointer transition-colors duration-150 ${
        isActive 
          ? 'bg-blue-50 dark:bg-blue-900 border-r-2 border-blue-500' 
          : 'hover:bg-gray-50 dark:hover:bg-gray-700'
      }`}
    >
      <div className="flex items-start space-x-3">
        {getProviderIcon(conversation.provider)}
        
        <div className="flex-1 min-w-0">
          {/* Header */}
          <div className="flex items-center justify-between mb-1">
            <h4 className={`text-sm font-medium truncate ${
              isActive ? 'text-blue-700 dark:text-blue-300' : 'text-gray-900 dark:text-white'
            }`}>
              {conversation.title}
            </h4>
            
            <div className="flex items-center space-x-1 ml-2 flex-shrink-0">
              {conversation.isFavorite && (
                <svg className="w-3 h-3 text-yellow-500" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                </svg>
              )}
              
              {conversation.isArchived && (
                <svg className="w-3 h-3 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                </svg>
              )}
              
              <span className="text-xs text-gray-400 dark:text-gray-500">
                {formatDate(conversation.updatedAt)}
              </span>
            </div>
          </div>

          {/* Last message preview */}
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
            {truncateText(getLastMessage(), 80)}
          </p>

          {/* Footer with metadata */}
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center space-x-3 text-gray-400 dark:text-gray-500">
              <span>{conversation.messages.length} messages</span>
              
              {conversation.metadata.totalTokens > 0 && (
                <span>{conversation.metadata.totalTokens} tokens</span>
              )}
              
              <span className="capitalize text-gray-500 dark:text-gray-400">
                {conversation.model.replace(/^(gpt-|claude-)/, '')}
              </span>
            </div>

            {/* Feature indicators */}
            <div className="flex items-center space-x-1">
              {conversation.metadata.workflowsGenerated > 0 && (
                <div className="w-2 h-2 bg-green-400 rounded-full" title="Has workflows" />
              )}
              
              {conversation.metadata.toolCallsExecuted > 0 && (
                <div className="w-2 h-2 bg-purple-400 rounded-full" title="Used tools" />
              )}
            </div>
          </div>

          {/* Tags */}
          {conversation.tags.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-2">
              {conversation.tags.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="inline-block px-2 py-0.5 text-xs bg-gray-100 dark:bg-gray-600 text-gray-700 dark:text-gray-300 rounded-full"
                >
                  {tag}
                </span>
              ))}
              {conversation.tags.length > 3 && (
                <span className="inline-block px-2 py-0.5 text-xs text-gray-400 dark:text-gray-500">
                  +{conversation.tags.length - 3}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}