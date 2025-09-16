import { useState, useRef, useEffect } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'

export function ConversationSearch() {
  const [localQuery, setLocalQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const searchTimeout = useRef<number>()

  const { chatState, setSearchQuery, searchConversations } = useExtensionStore()

  // Focus input when component mounts
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  // Initialize with current search query
  useEffect(() => {
    setLocalQuery(chatState.searchQuery)
  }, [chatState.searchQuery])

  const handleSearch = (query: string) => {
    setLocalQuery(query)
    
    // Clear previous timeout
    if (searchTimeout.current) {
      clearTimeout(searchTimeout.current)
    }

    // Debounce search
    searchTimeout.current = window.setTimeout(async () => {
      setSearchQuery(query)
      if (query.trim()) {
        try {
          await searchConversations(query.trim())
        } catch (error) {
          console.error('Search failed:', error)
        }
      }
    }, 300)
  }

  const handleClear = () => {
    setLocalQuery('')
    setSearchQuery('')
    inputRef.current?.focus()
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      handleClear()
    }
  }

  return (
    <div className="p-4">
      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
          <svg className="h-4 w-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
        
        <input
          ref={inputRef}
          type="text"
          value={localQuery}
          onChange={(e) => handleSearch(e.target.value)}
          onKeyDown={handleKeyDown}
          className="block w-full pl-10 pr-8 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
          placeholder="Search conversations..."
        />

        {localQuery && (
          <button
            onClick={handleClear}
            className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      {chatState.isLoading && (
        <div className="mt-2 text-center">
          <div className="inline-flex items-center text-xs text-gray-500 dark:text-gray-400">
            <div className="animate-spin rounded-full h-3 w-3 border-b border-gray-400 mr-2"></div>
            Searching...
          </div>
        </div>
      )}

      {chatState.searchQuery && !chatState.isLoading && (
        <div className="mt-2 text-xs text-gray-500 dark:text-gray-400">
          Results for "{chatState.searchQuery}"
        </div>
      )}
    </div>
  )
}