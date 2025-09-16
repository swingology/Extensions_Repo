import { useExtensionStore } from '@/store/useExtensionStore'
import { ServerSelector } from '@/components/server/ServerSelector'

export function Header() {
  const { servers } = useExtensionStore()

  return (
    <div className="border-b border-border p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-md bg-primary flex items-center justify-center">
            <span className="text-primary-foreground text-xs font-bold">n8n</span>
          </div>
          <h1 className="font-semibold text-sm">Workflow Runner</h1>
        </div>
        
        <div className="flex items-center gap-4">
          <ServerSelector size="sm" showStatus />
          
          <div className="text-xs text-muted-foreground">
            {servers.length} server{servers.length !== 1 ? 's' : ''}
          </div>
        </div>
      </div>
    </div>
  )
}