import { useState } from 'react'
import { Conversation } from '@/types/chat'
import { useExtensionStore } from '@/store/useExtensionStore'
import { EnhancedLLMService } from '@/lib/services/enhanced-llm-service'
import { MessageList } from './MessageList'
import { MessageInput } from './MessageInput'
import { ChatHeader } from './ChatHeader'

export interface ChatAreaProps {
  conversation: Conversation
}

export function ChatArea({ conversation }: ChatAreaProps) {
  const [isStreaming, setIsStreaming] = useState(false)
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null)
  
  const {
    addMessageToConversation,
    chatSettings
  } = useExtensionStore()

  const llmService = EnhancedLLMService.getInstance()

  const handleSendMessage = async (content: string, attachments?: any[]) => {
    try {
      // Add user message
      await addMessageToConversation(conversation.id, {
        role: 'user',
        content,
        attachments
      })

      setIsStreaming(true)
      setStreamingMessageId(crypto.randomUUID())

      // Use the real LLM service
      const response = await llmService.sendMessage(conversation.id, content, {
        provider: chatSettings.defaultProvider,
        model: chatSettings.defaultModel,
        temperature: chatSettings.defaultTemperature,
        maxTokens: chatSettings.defaultMaxTokens,
        generateWorkflow: true,
        enableTools: true
      })

      // Add assistant response (this is already handled in the service, but we can add UI feedback)
      console.log('LLM Response:', response)
      
      setIsStreaming(false)
      setStreamingMessageId(null)

    } catch (error) {
      console.error('Failed to send message:', error)
      
      // Add error message to conversation
      await addMessageToConversation(conversation.id, {
        role: 'assistant',
        content: `❌ **Error**: ${error instanceof Error ? error.message : 'An unexpected error occurred'}\n\nPlease check your API keys in the settings and try again.`
      })
      
      setIsStreaming(false)
      setStreamingMessageId(null)
    }
  }

  const handleRegenerateMessage = async (messageId: string) => {
    try {
      setIsStreaming(true)
      setStreamingMessageId(messageId)
      
      const response = await llmService.regenerateResponse(conversation.id, messageId, {
        provider: chatSettings.defaultProvider,
        model: chatSettings.defaultModel,
        temperature: chatSettings.defaultTemperature + 0.1, // Slight temperature boost for variation
        maxTokens: chatSettings.defaultMaxTokens,
        generateWorkflow: true,
        enableTools: true
      })
      
      console.log('Regenerated response:', response)
      
      setIsStreaming(false)
      setStreamingMessageId(null)
    } catch (error) {
      console.error('Failed to regenerate message:', error)
      setIsStreaming(false)
      setStreamingMessageId(null)
    }
  }

  const handleEditMessage = async (messageId: string, newContent: string) => {
    try {
      // Implementation for editing messages
      console.log('Editing message:', messageId, newContent)
    } catch (error) {
      console.error('Failed to edit message:', error)
    }
  }

  const canSendMessage = !isStreaming && !!chatSettings.defaultProvider

  return (
    <div className="flex flex-col h-full bg-white dark:bg-gray-800">
      {/* Chat Header */}
      <ChatHeader conversation={conversation} />

      {/* Message List */}
      <div className="flex-1 overflow-hidden">
        <MessageList
          conversation={conversation}
          isStreaming={isStreaming}
          streamingMessageId={streamingMessageId}
          onRegenerateMessage={handleRegenerateMessage}
          onEditMessage={handleEditMessage}
        />
      </div>

      {/* Message Input */}
      <div className="flex-shrink-0 border-t border-gray-200 dark:border-gray-700">
        <MessageInput
          onSendMessage={handleSendMessage}
          disabled={!canSendMessage}
          placeholder={
            !chatSettings.defaultProvider 
              ? 'Please configure API keys in settings to start chatting'
              : isStreaming 
                ? 'AI is thinking...'
                : 'Type your message...'
          }
          conversation={conversation}
        />
      </div>

      {/* Connection Status */}
      {!chatSettings.defaultProvider && (
        <div className="flex-shrink-0 bg-yellow-50 dark:bg-yellow-900 border-t border-yellow-200 dark:border-yellow-700 px-4 py-2">
          <div className="flex items-center space-x-2 text-yellow-800 dark:text-yellow-200">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
            <span className="text-sm">
              No API provider configured. Go to Settings to add your OpenAI or Anthropic API key.
            </span>
          </div>
        </div>
      )}
    </div>
  )
}