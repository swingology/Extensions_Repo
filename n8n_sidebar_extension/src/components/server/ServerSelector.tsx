import { useExtensionStore } from '@/store/useExtensionStore'
import { ServerStatusIndicator } from './ServerStatusIndicator'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Server, ExternalLink } from 'lucide-react'

interface ServerSelectorProps {
  size?: 'sm' | 'md'
  showStatus?: boolean
}

export function ServerSelector({ size = 'md', showStatus = false }: ServerSelectorProps) {
  const { servers, currentServerId, setCurrentServerId } = useExtensionStore()
  
  const handleOpenServer = (baseUrl: string) => {
    chrome.tabs.create({ url: baseUrl })
  }
  
  if (servers.length === 0) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Server className="h-4 w-4" />
        <span className={size === 'sm' ? 'text-xs' : 'text-sm'}>No servers</span>
      </div>
    )
  }

  const currentServer = servers.find(s => s.id === currentServerId) || servers[0]

  return (
    <div className="flex items-center gap-2">
      <Select 
        value={currentServer?.id || servers[0]?.id} 
        onValueChange={setCurrentServerId}
      >
        <SelectTrigger className={`${size === 'sm' ? 'h-8 text-xs' : 'h-9 text-sm'} min-w-32`}>
          <div className="flex items-center gap-2 truncate">
            <Server className={size === 'sm' ? 'h-3 w-3' : 'h-4 w-4'} />
            <SelectValue placeholder="Select server">
              {currentServer?.name}
            </SelectValue>
          </div>
        </SelectTrigger>
        <SelectContent>
          {servers.map((server) => (
            <SelectItem key={server.id} value={server.id}>
              <div className="flex items-center justify-between w-full">
                <div className="flex flex-col">
                  <span className="font-medium">{server.name}</span>
                  <span className="text-xs text-muted-foreground truncate max-w-48">
                    {server.baseUrl}
                  </span>
                  {server.environment && (
                    <span className="text-xs bg-secondary px-1 rounded mt-1 w-fit">
                      {server.environment}
                    </span>
                  )}
                </div>
                {showStatus && (
                  <div className="ml-2">
                    <ServerStatusIndicator server={server} size="sm" />
                  </div>
                )}
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      
      {currentServer && (
        <Button
          size="icon"
          variant="outline"
          className={`${size === 'sm' ? 'h-8 w-8' : 'h-9 w-9'} bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-600 hover:text-blue-700`}
          onClick={() => handleOpenServer(currentServer.baseUrl)}
          title={`Open ${currentServer.name} in new tab`}
        >
          <ExternalLink className={size === 'sm' ? 'h-3 w-3' : 'h-4 w-4'} />
        </Button>
      )}
      
      {currentServer && showStatus && (
        <ServerStatusIndicator server={currentServer} size="sm" />
      )}
    </div>
  )
}