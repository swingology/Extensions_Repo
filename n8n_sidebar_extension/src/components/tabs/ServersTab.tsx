import { useState } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'
import { ServerManager } from '@/lib/services/server-manager'
import { ServerModal } from '@/components/server/ServerModal'
import { ServerStatusIndicator, ServerSecurityIndicator } from '@/components/server/ServerStatusIndicator'
import { Plus, Server, Edit, Trash2, RefreshCw, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function ServersTab() {
  const { servers, removeServer } = useExtensionStore()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingServer, setEditingServer] = useState<any>(null)
  const [connectionResults, setConnectionResults] = useState<Map<string, any>>(new Map())
  const [isTestingAll, setIsTestingAll] = useState(false)
  
  const serverManager = new ServerManager()

  const handleAddServer = () => {
    setEditingServer(null)
    setIsModalOpen(true)
  }

  const handleEditServer = (server: any) => {
    setEditingServer(server)
    setIsModalOpen(true)
  }

  const handleDeleteServer = async (serverId: string) => {
    if (confirm('Are you sure you want to delete this server?')) {
      await removeServer(serverId)
    }
  }

  const handleTestAllConnections = async () => {
    setIsTestingAll(true)
    try {
      const results = await serverManager.testAllConnections()
      setConnectionResults(results)
    } catch (error) {
      console.error('Failed to test connections:', error)
    } finally {
      setIsTestingAll(false)
    }
  }

  const handleOpenServer = (server: any) => {
    const url = server.baseUrl
    chrome.tabs.create({ url })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Servers</h2>
        <div className="flex gap-2">
          {servers.length > 0 && (
            <Button
              variant="outline" 
              size="sm"
              onClick={handleTestAllConnections}
              disabled={isTestingAll}
            >
              <RefreshCw className={`h-3 w-3 mr-1 ${isTestingAll ? 'animate-spin' : ''}`} />
              Test All
            </Button>
          )}
          <Button size="sm" onClick={handleAddServer}>
            <Plus className="h-3 w-3 mr-1" />
            Add Server
          </Button>
        </div>
      </div>

      {servers.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          <Server className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p className="text-sm">No servers configured</p>
          <p className="text-xs mt-1">Add your first n8n server to get started</p>
        </div>
      ) : (
        <div className="space-y-2">
          {servers.map((server) => (
            <div
              key={server.id}
              className="border border-border rounded-lg p-4 hover:bg-accent/50 transition-colors"
            >
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <Server className="h-4 w-4 text-muted-foreground" />
                    <h3 className="font-medium text-sm">{server.name}</h3>
                    {server.environment && (
                      <span className="px-1.5 py-0.5 bg-secondary text-secondary-foreground rounded text-xs">
                        {server.environment}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 truncate">
                    {server.baseUrl}
                  </p>
                  
                  <div className="flex items-center justify-between mt-2">
                    <ServerStatusIndicator 
                      server={server} 
                      connectionResult={connectionResults.get(server.id)}
                      size="sm"
                    />
                    <ServerSecurityIndicator server={server} size="sm" />
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {connectionResults.get(server.id)?.status === 'online' && (
                    <Button 
                      variant="ghost" 
                      size="icon"
                      onClick={() => handleOpenServer(server)}
                      className="h-8 w-8"
                      title="Open n8n in new tab"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </Button>
                  )}
                  <Button 
                    variant="ghost" 
                    size="icon"
                    onClick={() => handleEditServer(server)}
                    className="h-8 w-8"
                  >
                    <Edit className="h-3 w-3" />
                  </Button>
                  <Button 
                    variant="ghost" 
                    size="icon"
                    onClick={() => handleDeleteServer(server.id)}
                    className="h-8 w-8 text-destructive hover:text-destructive"
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="text-xs text-muted-foreground bg-muted/50 p-3 rounded-lg">
        <p className="font-medium mb-1">💡 Tips:</p>
        <ul className="space-y-1">
          <li>• Add API tokens to automatically discover workflows</li>
          <li>• Use environments to organize dev/staging/prod servers</li>
          <li>• Manual webhooks work without API tokens</li>
        </ul>
      </div>

      <ServerModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        server={editingServer}
      />
    </div>
  )
}