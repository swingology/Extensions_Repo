import { useState } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'
import { ConversationList } from './ConversationList'
import { ConversationSearch } from './ConversationSearch'
import { ConversationFilters } from './ConversationFilters'
import { NewConversationButton } from './NewConversationButton'
import { CollapsedConversationList } from './CollapsedConversationList'

export interface ChatSidebarProps {
  className?: string
  isCollapsed?: boolean
  onToggleCollapse?: () => void
}

export function ChatSidebar({ className = '', isCollapsed = false, onToggleCollapse }: ChatSidebarProps) {
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [isFiltersOpen, setIsFiltersOpen] = useState(false)
  
  const {
    chatState,
    setViewMode,
    setSortBy,
    setSortOrder,
    createNewConversation
  } = useExtensionStore()

  const handleNewChat = async () => {
    try {
      await createNewConversation()
    } catch (error) {
      console.error('Failed to create new conversation:', error)
    }
  }

  if (isCollapsed) {
    return (
      <div className={`flex flex-col h-full bg-white dark:bg-gray-800 ${className}`}>
        {/* Collapsed Header */}
        <div className="flex-shrink-0 p-2 border-b border-gray-200 dark:border-gray-700 flex flex-col items-center">
          {/* Collapse Toggle */}
          <button
            onClick={onToggleCollapse}
            className="p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors duration-200 mb-2"
            title="Expand sidebar"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
            </svg>
          </button>

          {/* New Chat Button - Collapsed */}
          <button
            onClick={handleNewChat}
            className="p-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors duration-200 mb-4"
            title="New conversation"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>

        {/* Collapsed Conversation List */}
        <div className="flex-1 overflow-y-auto">
          <CollapsedConversationList />
        </div>

        {/* Footer Stats - Collapsed */}
        <div className="flex-shrink-0 p-2 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
          <div className="text-center">
            <div className="text-xs font-medium text-gray-900 dark:text-white">
              {Object.keys(chatState.conversations).length}
            </div>
            <div className="text-xs text-gray-500 dark:text-gray-400">
              chats
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={`flex flex-col h-full bg-white dark:bg-gray-800 ${className}`}>
      {/* Expanded Header */}
      <div className="flex-shrink-0 p-4 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
            Conversations
          </h2>
          
          <div className="flex items-center space-x-2">
            {/* Collapse Toggle */}
            <button
              onClick={onToggleCollapse}
              className="p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors duration-200"
              title="Collapse sidebar"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
              </svg>
            </button>

            {/* Search Toggle */}
            <button
              onClick={() => setIsSearchOpen(!isSearchOpen)}
              className={`p-2 rounded-lg transition-colors duration-200 ${
                isSearchOpen 
                  ? 'bg-blue-100 dark:bg-blue-900 text-blue-600 dark:text-blue-400'
                  : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
              }`}
              title="Search conversations"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </button>

            {/* Filters Toggle */}
            <button
              onClick={() => setIsFiltersOpen(!isFiltersOpen)}
              className={`p-2 rounded-lg transition-colors duration-200 ${
                isFiltersOpen 
                  ? 'bg-blue-100 dark:bg-blue-900 text-blue-600 dark:text-blue-400'
                  : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
              }`}
              title="Filter conversations"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.707A1 1 0 013 7V4z" />
              </svg>
            </button>

            {/* View Mode Toggle */}
            <button
              onClick={() => setViewMode(chatState.viewMode === 'list' ? 'compact' : 'list')}
              className="p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors duration-200"
              title={`Switch to ${chatState.viewMode === 'list' ? 'compact' : 'list'} view`}
            >
              {chatState.viewMode === 'list' ? (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                </svg>
              ) : (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* New Conversation Button */}
        <NewConversationButton />
      </div>

      {/* Search */}
      {isSearchOpen && (
        <div className="flex-shrink-0 border-b border-gray-200 dark:border-gray-700">
          <ConversationSearch />
        </div>
      )}

      {/* Filters */}
      {isFiltersOpen && (
        <div className="flex-shrink-0 border-b border-gray-200 dark:border-gray-700">
          <ConversationFilters />
        </div>
      )}

      {/* Sort Controls */}
      <div className="flex-shrink-0 px-4 py-2 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <label className="text-xs font-medium text-gray-500 dark:text-gray-400">
              Sort by:
            </label>
            <select
              value={chatState.sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="text-xs border-0 bg-transparent text-gray-600 dark:text-gray-300 focus:ring-0"
            >
              <option value="recent">Recent</option>
              <option value="alphabetical">Alphabetical</option>
              <option value="created">Created</option>
              <option value="tokens">Token Usage</option>
            </select>
          </div>

          <button
            onClick={() => setSortOrder(chatState.sortOrder === 'asc' ? 'desc' : 'asc')}
            className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            title={`Sort ${chatState.sortOrder === 'asc' ? 'descending' : 'ascending'}`}
          >
            {chatState.sortOrder === 'asc' ? (
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12" />
              </svg>
            ) : (
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4h13M3 8h9m-9 4h9m5-4v12m0 0l-4-4m4 4l4-4" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Conversation List */}
      <div className="flex-1 overflow-hidden">
        <ConversationList />
      </div>

      {/* Footer Stats */}
      <div className="flex-shrink-0 p-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
        <div className="text-xs text-gray-500 dark:text-gray-400">
          {Object.keys(chatState.conversations).length} conversations
          {chatState.searchQuery && (
            <span> • Filtered</span>
          )}
        </div>
      </div>
    </div>
  )
}