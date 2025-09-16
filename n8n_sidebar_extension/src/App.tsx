import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ServersTab } from '@/components/tabs/ServersTab'
import { WorkflowsTab } from '@/components/tabs/WorkflowsTab'
import { RunsTab } from '@/components/tabs/RunsTab'
import { SchedulesTab } from '@/components/tabs/SchedulesTab'
import { ProgressTab } from '@/components/tabs/ProgressTab'
import { ChatTab } from '@/components/tabs/ChatTab'
import { SettingsTab } from '@/components/tabs/SettingsTab'
import { Header } from '@/components/layout/Header'
import { ModeToggle } from '@/components/ui/mode-toggle'
import { useExtensionStore } from '@/store/useExtensionStore'
import { Server, Workflow, MessageSquare, Calendar, Settings, Play, Activity } from 'lucide-react'

function App() {
  const { currentTab, setCurrentTab, mode } = useExtensionStore()

  const workflowTabs = ['servers', 'workflows', 'runs', 'schedules', 'progress', 'settings']
  const chatTabs = ['chat', 'settings']

  const visibleTabs = mode === 'workflow' ? workflowTabs : chatTabs

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Header />
      
      {/* Mode Toggle */}
      <div className="px-4 py-3 border-b">
        <div className="flex items-center justify-center">
          <ModeToggle />
        </div>
      </div>
      
      <Tabs value={currentTab} onValueChange={setCurrentTab} className="w-full">
        <TabsList className={`grid w-full gap-1 p-1 h-12 ${
          mode === 'workflow' ? 'grid-cols-6' : 'grid-cols-2'
        }`}>
          {visibleTabs.includes('servers') && (
            <TabsTrigger value="servers" className="flex items-center gap-1 text-xs">
              <Server className="h-3 w-3" />
              <span className="hidden sm:inline">Servers</span>
            </TabsTrigger>
          )}
          {visibleTabs.includes('workflows') && (
            <TabsTrigger value="workflows" className="flex items-center gap-1 text-xs">
              <Play className="h-3 w-3" />
              <span className="hidden sm:inline">Workflows</span>
            </TabsTrigger>
          )}
          {visibleTabs.includes('runs') && (
            <TabsTrigger value="runs" className="flex items-center gap-1 text-xs">
              <Workflow className="h-3 w-3" />
              <span className="hidden sm:inline">Runs</span>
            </TabsTrigger>
          )}
          {visibleTabs.includes('schedules') && (
            <TabsTrigger value="schedules" className="flex items-center gap-1 text-xs">
              <Calendar className="h-3 w-3" />
              <span className="hidden sm:inline">Schedule</span>
            </TabsTrigger>
          )}
          {visibleTabs.includes('progress') && (
            <TabsTrigger value="progress" className="flex items-center gap-1 text-xs">
              <Activity className="h-3 w-3" />
              <span className="hidden sm:inline">Progress</span>
            </TabsTrigger>
          )}
          {visibleTabs.includes('chat') && (
            <TabsTrigger value="chat" className="flex items-center gap-1 text-xs">
              <MessageSquare className="h-3 w-3" />
              <span className="hidden sm:inline">Chat</span>
            </TabsTrigger>
          )}
          {visibleTabs.includes('settings') && (
            <TabsTrigger value="settings" className="flex items-center gap-1 text-xs">
              <Settings className="h-3 w-3" />
              <span className="hidden sm:inline">Settings</span>
            </TabsTrigger>
          )}
        </TabsList>

        <div className="mt-4 px-4 pb-4">
          <TabsContent value="servers" className="mt-0">
            <ServersTab />
          </TabsContent>

          <TabsContent value="workflows" className="mt-0">
            <WorkflowsTab />
          </TabsContent>

          <TabsContent value="runs" className="mt-0">
            <RunsTab />
          </TabsContent>

          <TabsContent value="schedules" className="mt-0">
            <SchedulesTab />
          </TabsContent>

          <TabsContent value="progress" className="mt-0">
            <ProgressTab />
          </TabsContent>

          <TabsContent value="chat" className="mt-0">
            <ChatTab />
          </TabsContent>

          <TabsContent value="settings" className="mt-0">
            <SettingsTab />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  )
}

export default App