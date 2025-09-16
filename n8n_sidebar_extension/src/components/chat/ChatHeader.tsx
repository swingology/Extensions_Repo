import { useState, useEffect } from 'react'
import { Conversation } from '@/types/chat'
import { useExtensionStore } from '@/store/useExtensionStore'
import { LLMService } from '@/lib/services/llm-service'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export interface ChatHeaderProps {
  conversation: Conversation
}

export function ChatHeader({ conversation }: ChatHeaderProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [editedTitle, setEditedTitle] = useState(conversation.title)
  const [showDropdown, setShowDropdown] = useState(false)
  const [availableModels, setAvailableModels] = useState<string[]>([])
  const [isLoadingModels, setIsLoadingModels] = useState(false)

  const {
    updateConversation,
    deleteConversation,
    duplicateConversation
  } = useExtensionStore()

  const llmService = LLMService.getInstance()
  const providers = llmService.getProviders()
  
  // Get available models for current provider
  const currentProvider = providers.find(p => p.id === conversation.provider)

  // Load available models on component mount and when provider changes
  useEffect(() => {
    const loadAvailableModels = async () => {
      setIsLoadingModels(true)
      try {
        const models = await llmService.getAvailableModels(conversation.provider)
        setAvailableModels(models)
      } catch (error) {
        console.error('Failed to load available models:', error)
        // Fall back to static models if API call fails
        setAvailableModels(currentProvider?.models || [])
      } finally {
        setIsLoadingModels(false)
      }
    }

    loadAvailableModels()
  }, [conversation.provider, llmService, currentProvider])

  // Function to shorten model names by removing version numbers and long identifiers
  const getShortModelName = (model: string) => {
    if (model.startsWith('gpt-4')) return 'GPT-4'
    if (model.startsWith('gpt-3.5')) return 'GPT-3.5'
    if (model.includes('claude-3-5-sonnet')) return 'Claude 3.5 Sonnet'
    if (model.includes('claude-3-5-haiku')) return 'Claude 3.5 Haiku'
    if (model.includes('claude-3-haiku')) return 'Claude 3 Haiku'
    if (model.includes('claude-3-opus')) return 'Claude 3 Opus'
    return model
  }

  const handleModelChange = async (newModel: string) => {
    try {
      await updateConversation(conversation.id, { model: newModel })
    } catch (error) {
      console.error('Failed to update conversation model:', error)
    }
  }

  const handleSaveTitle = async () => {
    try {
      if (editedTitle.trim() && editedTitle !== conversation.title) {
        await updateConversation(conversation.id, { title: editedTitle.trim() })
      }
      setIsEditing(false)
    } catch (error) {
      console.error('Failed to update conversation title:', error)
      setEditedTitle(conversation.title)
      setIsEditing(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSaveTitle()
    } else if (e.key === 'Escape') {
      setEditedTitle(conversation.title)
      setIsEditing(false)
    }
  }

  const handleMenuAction = async (action: string) => {
    try {
      switch (action) {
        case 'duplicate':
          await duplicateConversation(conversation.id)
          break
        case 'favorite':
          await updateConversation(conversation.id, { isFavorite: !conversation.isFavorite })
          break
        case 'archive':
          await updateConversation(conversation.id, { isArchived: !conversation.isArchived })
          break
        case 'delete':
          if (confirm('Are you sure you want to delete this conversation?')) {
            await deleteConversation(conversation.id)
          }
          break
      }
    } catch (error) {
      console.error(`Failed to ${action} conversation:`, error)
    } finally {
      setShowDropdown(false)
    }
  }

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const getProviderIcon = (provider: string) => {
    switch (provider) {
      case 'openai':
        return (
          <div className="w-5 h-5 bg-green-500 rounded flex items-center justify-center">
            <span className="text-xs font-bold text-white">AI</span>
          </div>
        )
      case 'anthropic':
        return (
          <div className="w-5 h-5 bg-orange-500 rounded flex items-center justify-center">
            <span className="text-xs font-bold text-white">A</span>
          </div>
        )
      default:
        return null
    }
  }

  return (
    <div className="flex-shrink-0 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
      <div className="px-6 py-4">
        <div className="flex items-center justify-between">
          {/* Title and Provider Info */}
          <div className="flex items-center space-x-3 min-w-0 flex-1">
            {getProviderIcon(conversation.provider)}
            
            <div className="min-w-0 flex-1">
              {isEditing ? (
                <input
                  type="text"
                  value={editedTitle}
                  onChange={(e) => setEditedTitle(e.target.value)}
                  onBlur={handleSaveTitle}
                  onKeyDown={handleKeyDown}
                  className="text-lg font-semibold bg-transparent border-0 border-b-2 border-blue-500 focus:outline-none focus:ring-0 text-gray-900 dark:text-white w-full"
                  autoFocus
                />
              ) : (
                <h1 
                  className="text-lg font-semibold text-gray-900 dark:text-white truncate cursor-pointer hover:text-blue-600 dark:hover:text-blue-400"
                  onClick={() => setIsEditing(true)}
                  title="Click to edit title"
                >
                  {conversation.title}
                </h1>
              )}
              
              <div className="flex items-center space-x-4 text-sm text-gray-500 dark:text-gray-400 mt-1">
                <span>
                  {conversation.messages.length} messages
                </span>
                
                <span>
                  {formatDate(conversation.updatedAt)}
                </span>
                
                <Select 
                  value={conversation.model} 
                  onValueChange={handleModelChange}
                  disabled={isLoadingModels}
                >
                  <SelectTrigger className="w-auto h-auto border-0 p-0 bg-transparent focus:ring-0 text-sm text-gray-500 dark:text-gray-400 disabled:opacity-50">
                    <SelectValue>
                      {isLoadingModels ? 'Loading...' : getShortModelName(conversation.model)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {isLoadingModels ? (
                      <SelectItem value="loading" disabled>
                        Loading models...
                      </SelectItem>
                    ) : availableModels.length > 0 ? (
                      availableModels.map((model) => (
                        <SelectItem key={model} value={model}>
                          {getShortModelName(model)}
                        </SelectItem>
                      ))
                    ) : (
                      <SelectItem value="no-models" disabled>
                        No models available (check API key)
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>

                {conversation.metadata.totalTokens > 0 && (
                  <span>
                    {conversation.metadata.totalTokens.toLocaleString()} tokens
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center space-x-2">
            {/* Favorite */}
            <button
              onClick={() => handleMenuAction('favorite')}
              className={`p-2 rounded-lg transition-colors duration-200 ${
                conversation.isFavorite
                  ? 'text-yellow-500 hover:bg-yellow-50 dark:hover:bg-yellow-900'
                  : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
              }`}
              title={conversation.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            >
              <svg className="w-5 h-5" fill={conversation.isFavorite ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
              </svg>
            </button>

            {/* More Actions Dropdown */}
            <div className="relative">
              <button
                onClick={() => setShowDropdown(!showDropdown)}
                className="p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors duration-200"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                </svg>
              </button>

              {showDropdown && (
                <div className="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg py-1 z-10">
                  <button
                    onClick={() => handleMenuAction('duplicate')}
                    className="w-full text-left px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center"
                  >
                    <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    Duplicate conversation
                  </button>
                  
                  <button
                    onClick={() => handleMenuAction('archive')}
                    className="w-full text-left px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 flex items-center"
                  >
                    <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                    </svg>
                    {conversation.isArchived ? 'Unarchive' : 'Archive'}
                  </button>
                  
                  <div className="border-t border-gray-200 dark:border-gray-700 mt-1 pt-1">
                    <button
                      onClick={() => handleMenuAction('delete')}
                      className="w-full text-left px-3 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900 flex items-center"
                    >
                      <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                      Delete conversation
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Tags */}
        {conversation.tags.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-3">
            {conversation.tags.map((tag) => (
              <span
                key={tag}
                className="inline-block px-2 py-1 text-xs bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 rounded-full"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}