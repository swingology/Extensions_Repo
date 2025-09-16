import { useExtensionStore } from '@/store/useExtensionStore'
import { Button } from '@/components/ui/button'
import { Workflow, MessageCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

export function ModeToggle() {
  const { mode, setMode } = useExtensionStore()

  return (
    <div className="flex items-center bg-muted rounded-lg p-1">
      <Button
        variant={mode === 'workflow' ? 'default' : 'ghost'}
        size="sm"
        onClick={() => setMode('workflow')}
        className={cn(
          "flex items-center gap-2 px-3 py-1.5 text-xs font-medium transition-all",
          mode === 'workflow' 
            ? "bg-background text-foreground shadow-sm" 
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        <Workflow className="h-3.5 w-3.5" />
        Workflows
      </Button>
      <Button
        variant={mode === 'chat' ? 'default' : 'ghost'}
        size="sm"
        onClick={() => setMode('chat')}
        className={cn(
          "flex items-center gap-2 px-3 py-1.5 text-xs font-medium transition-all",
          mode === 'chat' 
            ? "bg-background text-foreground shadow-sm" 
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        <MessageCircle className="h-3.5 w-3.5" />
        Chat
      </Button>
    </div>
  )
}