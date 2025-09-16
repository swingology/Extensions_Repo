import { useState } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'

export function NewConversationButton() {
  const [isCreating, setIsCreating] = useState(false)
  const { createNewConversation, conversationTemplates } = useExtensionStore()

  const handleCreateConversation = async (templateId?: string) => {
    setIsCreating(true)
    try {
      await createNewConversation('New Chat', templateId)
    } catch (error) {
      console.error('Failed to create conversation:', error)
    } finally {
      setIsCreating(false)
    }
  }

  const templates = Object.values(conversationTemplates)

  return (
    <div className="relative group">
      <button
        onClick={() => handleCreateConversation()}
        disabled={isCreating}
        className="w-full flex items-center justify-center px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-medium rounded-lg transition-colors duration-200"
      >
        {isCreating ? (
          <>
            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
            Creating...
          </>
        ) : (
          <>
            <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            New Chat
          </>
        )}
      </button>

      {/* Template Dropdown */}
      {templates.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-10">
          <div className="py-1">
            <div className="px-3 py-2 text-xs font-medium text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
              Templates
            </div>
            {templates.slice(0, 5).map((template) => (
              <button
                key={template.id}
                onClick={() => handleCreateConversation(template.id)}
                className="w-full text-left px-3 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors duration-150"
              >
                <div className="font-medium">{template.name}</div>
                {template.description && (
                  <div className="text-xs text-gray-500 dark:text-gray-400 truncate">
                    {template.description}
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}