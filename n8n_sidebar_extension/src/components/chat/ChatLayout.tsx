import { useState, useEffect } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'
// import { ConversationList } from './ConversationList'
import { ChatArea } from './ChatArea'
import { ChatSidebar } from './ChatSidebar'
import { ResizablePanel } from '../ui/ResizablePanel'

export interface ChatLayoutProps {
  className?: string
}

export function ChatLayout({ className = '' }: ChatLayoutProps) {
  const {
    activeConversationId,
    getActiveConversation,
    loadConversations,
    createNewConversation
  } = useExtensionStore()

  const [sidebarWidth, setSidebarWidth] = useState(320)
  const [isLoading, setIsLoading] = useState(true)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(true)

  const collapsedWidth = 60
  const currentSidebarWidth = isSidebarCollapsed ? collapsedWidth : sidebarWidth

  // Load conversations on mount
  useEffect(() => {
    const initializeChat = async () => {
      try {
        await loadConversations()
        
        // If no active conversation, create a new one
        if (!activeConversationId) {
          await createNewConversation('New Chat')
        }
      } catch (error) {
        console.error('Failed to initialize chat:', error)
      } finally {
        setIsLoading(false)
      }
    }

    initializeChat()
  }, [])

  const activeConversation = getActiveConversation()

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="flex flex-col items-center space-y-2">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
          <p className="text-sm text-gray-500">Loading conversations...</p>
        </div>
      </div>
    )
  }

  return (
    <div className={`flex h-full bg-gray-50 dark:bg-gray-900 ${className}`}>
      {/* Left Sidebar - Conversation List */}
      <ResizablePanel
        defaultWidth={currentSidebarWidth}
        minWidth={isSidebarCollapsed ? collapsedWidth : 280}
        maxWidth={isSidebarCollapsed ? collapsedWidth : 480}
        onWidthChange={isSidebarCollapsed ? undefined : setSidebarWidth}
        className="border-r border-gray-200 dark:border-gray-700"
      >
        <ChatSidebar 
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        />
      </ResizablePanel>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {activeConversation ? (
          <ChatArea conversation={activeConversation} />
        ) : (
          <EmptyState />
        )}
      </div>
    </div>
  )
}

function EmptyState() {
  const { createNewConversation } = useExtensionStore()

  const handleStartChat = async () => {
    try {
      await createNewConversation('New Chat')
    } catch (error) {
      console.error('Failed to create new conversation:', error)
    }
  }

  return (
    <div className="flex-1 flex items-center justify-center">
      <div className="text-center space-y-6 max-w-md">
        <div className="w-16 h-16 mx-auto bg-blue-100 dark:bg-blue-900 rounded-full flex items-center justify-center">
          <svg className="w-8 h-8 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
          </svg>
        </div>
        
        <div className="space-y-2">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
            Start a Conversation
          </h3>
          <p className="text-gray-500 dark:text-gray-400">
            Begin chatting with AI using OpenAI or Anthropic models. Your conversations will be saved and searchable.
          </p>
        </div>

        <button
          onClick={handleStartChat}
          className="inline-flex items-center px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition-colors duration-200"
        >
          <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          New Conversation
        </button>

        <div className="text-xs text-gray-400 dark:text-gray-500 space-y-1">
          <p>Features include:</p>
          <ul className="space-y-1">
            <li>• Conversation history & search</li>
            <li>• OpenAI & Anthropic API support</li>
            <li>• Workflow generation</li>
            <li>• Tool integration ready</li>
          </ul>
        </div>
      </div>
    </div>
  )
}