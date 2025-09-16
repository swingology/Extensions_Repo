import { useState } from 'react'
import { Server } from '@/types'
import { useExtensionStore } from '@/store/useExtensionStore'
import { ServerManager } from '@/lib/services/server-manager'
import { ServerForm } from './ServerForm'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'

interface ServerModalProps {
  isOpen: boolean
  onClose: () => void
  server?: Server
}

export function ServerModal({ isOpen, onClose, server }: ServerModalProps) {
  const { addServer, updateServer, setError } = useExtensionStore()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const serverManager = new ServerManager()

  const handleSubmit = async (serverData: Omit<Server, 'id' | 'createdAt' | 'updatedAt'>) => {
    setIsSubmitting(true)
    setError('serverForm', null)

    try {
      if (server) {
        // Update existing server
        await serverManager.updateServer(server.id, serverData)
        updateServer(server.id, { ...serverData, updatedAt: Date.now() })
      } else {
        // Create new server
        const newServer = await serverManager.createServer(serverData)
        addServer(newServer)
      }
      
      onClose()
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to save server'
      setError('serverForm', errorMessage)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {server ? 'Edit Server' : 'Add New Server'}
          </DialogTitle>
          <DialogDescription>
            {server 
              ? 'Update the server configuration and test the connection.'
              : 'Add a new n8n server to manage workflows and execute webhooks.'
            }
          </DialogDescription>
        </DialogHeader>

        <ServerForm
          server={server}
          onSubmit={handleSubmit}
          onCancel={onClose}
          isSubmitting={isSubmitting}
        />
      </DialogContent>
    </Dialog>
  )
}