import { useExtensionStore } from '@/store/useExtensionStore'

export function ConversationFilters() {
  const { chatState, setChatFilters, setSelectedFolderId, conversationFolders } = useExtensionStore()
  
  const folders = Object.values(conversationFolders)
  const providers = ['openai', 'anthropic'] as const

  const handleProviderToggle = (provider: 'openai' | 'anthropic') => {
    const currentProviders = chatState.filters.providers
    const newProviders = currentProviders.includes(provider)
      ? currentProviders.filter(p => p !== provider)
      : [...currentProviders, provider]
    
    setChatFilters({ providers: newProviders })
  }

  const handleFilterToggle = (filterKey: keyof typeof chatState.filters, value: any) => {
    setChatFilters({ [filterKey]: value })
  }

  const clearAllFilters = () => {
    setChatFilters({
      providers: [],
      tags: [],
      hasWorkflows: false,
      hasTools: false
    })
    setSelectedFolderId(null)
  }

  const hasActiveFilters = 
    chatState.filters.providers.length > 0 ||
    chatState.filters.tags.length > 0 ||
    chatState.filters.hasWorkflows ||
    chatState.filters.hasTools ||
    chatState.selectedFolderId

  return (
    <div className="p-4 space-y-4">
      {/* Folder Filter */}
      {folders.length > 0 && (
        <div>
          <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">
            Folder
          </label>
          <select
            value={chatState.selectedFolderId || ''}
            onChange={(e) => setSelectedFolderId(e.target.value || null)}
            className="w-full text-sm border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          >
            <option value="">All folders</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Provider Filter */}
      <div>
        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">
          AI Provider
        </label>
        <div className="space-y-2">
          {providers.map((provider) => (
            <label key={provider} className="flex items-center">
              <input
                type="checkbox"
                checked={chatState.filters.providers.includes(provider)}
                onChange={() => handleProviderToggle(provider)}
                className="h-4 w-4 text-blue-600 border-gray-300 dark:border-gray-600 rounded focus:ring-blue-500"
              />
              <span className="ml-2 text-sm text-gray-700 dark:text-gray-300 capitalize">
                {provider === 'openai' ? 'OpenAI' : 'Anthropic'}
              </span>
            </label>
          ))}
        </div>
      </div>

      {/* Feature Filters */}
      <div>
        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">
          Features
        </label>
        <div className="space-y-2">
          <label className="flex items-center">
            <input
              type="checkbox"
              checked={chatState.filters.hasWorkflows}
              onChange={(e) => handleFilterToggle('hasWorkflows', e.target.checked)}
              className="h-4 w-4 text-blue-600 border-gray-300 dark:border-gray-600 rounded focus:ring-blue-500"
            />
            <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
              Has workflows
            </span>
          </label>
          
          <label className="flex items-center">
            <input
              type="checkbox"
              checked={chatState.filters.hasTools}
              onChange={(e) => handleFilterToggle('hasTools', e.target.checked)}
              className="h-4 w-4 text-blue-600 border-gray-300 dark:border-gray-600 rounded focus:ring-blue-500"
            />
            <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
              Used tools
            </span>
          </label>
        </div>
      </div>

      {/* Clear Filters */}
      {hasActiveFilters && (
        <button
          onClick={clearAllFilters}
          className="w-full px-3 py-1.5 text-xs text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 border border-gray-300 dark:border-gray-600 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors duration-200"
        >
          Clear all filters
        </button>
      )}
    </div>
  )
}