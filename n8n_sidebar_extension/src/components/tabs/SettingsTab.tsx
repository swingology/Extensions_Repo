import { useState } from 'react'
import { useExtensionStore } from '@/store/useExtensionStore'
import { 
  Settings, 
  Palette, 
  Shield, 
  Download, 
  Upload, 
  Trash2,
  Globe 
} from 'lucide-react'
import { SettingsSecrets } from '@/components/settings/SettingsSecrets'
import { ChatSettings } from '@/components/settings/ChatSettings'
import { useToast } from '@/components/ui/use-toast'
import { ExportImportService } from '@/lib/services/export-import-service'

export function SettingsTab() {
  const { settings, updateSettings } = useExtensionStore()
  const { toast } = useToast()
  const [exportImportService] = useState(() => ExportImportService.getInstance())
  
  const [showExportDialog, setShowExportDialog] = useState(false)
  const [showImportDialog, setShowImportDialog] = useState(false)
  const [includeSecrets, setIncludeSecrets] = useState(false)
  const [exportPassphrase, setExportPassphrase] = useState('')
  const [importPassphrase, setImportPassphrase] = useState('')
  const [importFile, setImportFile] = useState<File | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [isImporting, setIsImporting] = useState(false)

  const handleThemeChange = (theme: 'system' | 'light' | 'dark') => {
    updateSettings({ theme })
  }

  const handleExportData = async () => {
    setIsExporting(true)
    try {
      const exportedData = await exportImportService.exportData(includeSecrets, exportPassphrase || undefined)
      
      const blob = new Blob([exportedData], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `n8n-extension-backup-${new Date().toISOString().split('T')[0]}.json`
      a.click()
      URL.revokeObjectURL(url)
      
      setShowExportDialog(false)
      setExportPassphrase('')
      
      toast({
        title: 'Export successful',
        description: 'Your data has been exported successfully'
      })
    } catch (error) {
      toast({
        title: 'Export failed',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive'
      })
    } finally {
      setIsExporting(false)
    }
  }

  const handleImportData = async () => {
    if (!importFile) return
    
    setIsImporting(true)
    try {
      const fileContent = await importFile.text()
      
      const validation = await exportImportService.validateImportData(fileContent)
      if (!validation.valid) {
        throw new Error(validation.errors.map(e => e.message).join(', '))
      }
      
      await exportImportService.importData(fileContent, {
        mergeSettings: true,
        overwriteServers: false,
        importSecrets: includeSecrets,
        secretsPassphrase: importPassphrase || undefined
      })
      
      setShowImportDialog(false)
      setImportFile(null)
      setImportPassphrase('')
      
      toast({
        title: 'Import successful',
        description: 'Your data has been imported successfully. Please refresh to see changes.'
      })
    } catch (error) {
      toast({
        title: 'Import failed',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive'
      })
    } finally {
      setIsImporting(false)
    }
  }

  const handleClearData = () => {
    console.log('Clear all data')
  }

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold">Settings</h2>

      {/* Theme Settings */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Palette className="h-4 w-4" />
          <h3 className="font-medium">Theme</h3>
        </div>
        <div className="pl-6 space-y-2">
          {[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' }
          ].map((option) => (
            <label key={option.value} className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="theme"
                value={option.value}
                checked={settings.theme === option.value}
                onChange={() => handleThemeChange(option.value as any)}
                className="w-4 h-4"
              />
              <span className="text-sm">{option.label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Chat Settings */}
      <ChatSettings />

      {/* Execution Settings */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Settings className="h-4 w-4" />
          <h3 className="font-medium">Execution</h3>
        </div>
        <div className="pl-6 space-y-4">
          <div>
            <label className="text-sm font-medium">Default Execution Mode</label>
            <select 
              value={settings.asyncExecutionMode}
              onChange={(e) => updateSettings({ asyncExecutionMode: e.target.value as any })}
              className="w-full mt-1 p-2 border border-border rounded-md bg-background text-sm"
            >
              <option value="foreground">Foreground (wait for response)</option>
              <option value="background">Background (async queue)</option>
            </select>
          </div>
          
          <div>
            <label className="text-sm font-medium">Max Concurrent Jobs</label>
            <input
              type="number"
              min="1"
              max="10"
              value={settings.maxConcurrentJobs}
              onChange={(e) => updateSettings({ maxConcurrentJobs: parseInt(e.target.value) })}
              className="w-full mt-1 p-2 border border-border rounded-md bg-background text-sm"
            />
          </div>
          
          <div>
            <label className="text-sm font-medium">Stall Threshold (minutes)</label>
            <input
              type="number"
              min="1"
              max="60"
              value={settings.stallThresholdMinutes}
              onChange={(e) => updateSettings({ stallThresholdMinutes: parseInt(e.target.value) })}
              className="w-full mt-1 p-2 border border-border rounded-md bg-background text-sm"
            />
          </div>
        </div>
      </div>

      {/* Secrets & Environment */}
      <SettingsSecrets 
        storageMode={settings.secretsStorageMode}
        onStorageModeChange={(mode) => updateSettings({ secretsStorageMode: mode })}
      />

      {/* Network Security */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4" />
          <h3 className="font-medium">Network Security</h3>
        </div>
        <div className="pl-6 space-y-4">
          <div>
            <label className="text-sm font-medium">Request Timeout (ms)</label>
            <input
              type="number"
              min="5000"
              max="120000"
              step="1000"
              value={settings.networkTimeoutMs}
              onChange={(e) => updateSettings({ networkTimeoutMs: parseInt(e.target.value) })}
              className="w-full mt-1 p-2 border border-border rounded-md bg-background text-sm"
            />
          </div>
          
          <div className="space-y-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enforceTlsOnly}
                onChange={(e) => updateSettings({ enforceTlsOnly: e.target.checked })}
                className="w-4 h-4"
              />
              <div>
                <div className="text-sm">Enforce TLS-only connections</div>
                <div className="text-xs text-muted-foreground">
                  Block non-HTTPS requests for security
                </div>
              </div>
            </label>
            
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enableRateLimiting}
                onChange={(e) => updateSettings({ enableRateLimiting: e.target.checked })}
                className="w-4 h-4"
              />
              <div>
                <div className="text-sm">Enable rate limiting</div>
                <div className="text-xs text-muted-foreground">
                  Limit API requests to prevent abuse
                </div>
              </div>
            </label>
          </div>
          
          {settings.enableRateLimiting && (
            <div>
              <label className="text-sm font-medium">Max requests per minute</label>
              <input
                type="number"
                min="10"
                max="300"
                value={settings.maxApiRequestsPerMinute}
                onChange={(e) => updateSettings({ maxApiRequestsPerMinute: parseInt(e.target.value) })}
                className="w-full mt-1 p-2 border border-border rounded-md bg-background text-sm"
              />
            </div>
          )}
        </div>
      </div>

      {/* Privacy */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4" />
          <h3 className="font-medium">Privacy & Data Protection</h3>
        </div>
        <div className="pl-6 space-y-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.telemetryEnabled}
              onChange={(e) => updateSettings({ telemetryEnabled: e.target.checked })}
              className="w-4 h-4"
            />
            <div>
              <div className="text-sm">Enable anonymous telemetry</div>
              <div className="text-xs text-muted-foreground">
                Help improve the extension by sharing usage statistics
              </div>
            </div>
          </label>
          
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.piiRedactionEnabled}
              onChange={(e) => updateSettings({ piiRedactionEnabled: e.target.checked })}
              className="w-4 h-4"
            />
            <div>
              <div className="text-sm">Enable PII redaction</div>
              <div className="text-xs text-muted-foreground">
                Automatically redact personal information from logs
              </div>
            </div>
          </label>
          
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.enableDataDeletion}
              onChange={(e) => updateSettings({ enableDataDeletion: e.target.checked })}
              className="w-4 h-4"
            />
            <div>
              <div className="text-sm">Enable data deletion</div>
              <div className="text-xs text-muted-foreground">
                Allow users to delete their data permanently
              </div>
            </div>
          </label>
        </div>
      </div>

      {/* Data Management */}
      <div className="space-y-3">
        <h3 className="font-medium">Data Management</h3>
        <div className="pl-6 space-y-2">
          <div className="flex gap-2">
            <button
              onClick={() => setShowExportDialog(true)}
              className="flex items-center gap-1 px-3 py-2 border border-border rounded-md hover:bg-accent text-sm"
            >
              <Download className="h-3 w-3" />
              Export Data
            </button>
            
            <button
              onClick={() => setShowImportDialog(true)}
              className="flex items-center gap-1 px-3 py-2 border border-border rounded-md hover:bg-accent text-sm"
            >
              <Upload className="h-3 w-3" />
              Import Data
            </button>
          </div>
          
          <button
            onClick={handleClearData}
            className="flex items-center gap-1 px-3 py-2 border border-destructive text-destructive rounded-md hover:bg-destructive/10 text-sm"
          >
            <Trash2 className="h-3 w-3" />
            Clear All Data
          </button>
        </div>
      </div>

      {/* Export Dialog */}
      {showExportDialog && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-background border border-border rounded-lg p-6 w-96">
            <h3 className="font-medium mb-4">Export Data</h3>
            <div className="space-y-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSecrets}
                  onChange={(e) => setIncludeSecrets(e.target.checked)}
                  className="w-4 h-4"
                />
                <span className="text-sm">Include encrypted secrets</span>
              </label>
              
              {includeSecrets && (
                <div>
                  <label className="text-sm font-medium">Secrets passphrase</label>
                  <input
                    type="password"
                    value={exportPassphrase}
                    onChange={(e) => setExportPassphrase(e.target.value)}
                    placeholder="Enter passphrase to encrypt secrets"
                    className="w-full mt-1 p-2 border border-border rounded-md bg-background text-sm"
                  />
                </div>
              )}
              
              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => {
                    setShowExportDialog(false)
                    setExportPassphrase('')
                    setIncludeSecrets(false)
                  }}
                  className="px-3 py-2 border border-border rounded-md hover:bg-accent text-sm"
                  disabled={isExporting}
                >
                  Cancel
                </button>
                <button
                  onClick={handleExportData}
                  disabled={isExporting || (includeSecrets && !exportPassphrase)}
                  className="px-3 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 text-sm flex items-center gap-1"
                >
                  {isExporting ? (
                    <>
                      <div className="animate-spin h-3 w-3 border border-current border-t-transparent rounded-full" />
                      Exporting...
                    </>
                  ) : (
                    <>
                      <Download className="h-3 w-3" />
                      Export
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Import Dialog */}
      {showImportDialog && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-background border border-border rounded-lg p-6 w-96">
            <h3 className="font-medium mb-4">Import Data</h3>
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium">Select backup file</label>
                <input
                  type="file"
                  accept=".json"
                  onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                  className="w-full mt-1 p-2 border border-border rounded-md bg-background text-sm"
                />
              </div>
              
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSecrets}
                  onChange={(e) => setIncludeSecrets(e.target.checked)}
                  className="w-4 h-4"
                />
                <span className="text-sm">Import encrypted secrets</span>
              </label>
              
              {includeSecrets && (
                <div>
                  <label className="text-sm font-medium">Secrets passphrase</label>
                  <input
                    type="password"
                    value={importPassphrase}
                    onChange={(e) => setImportPassphrase(e.target.value)}
                    placeholder="Enter passphrase to decrypt secrets"
                    className="w-full mt-1 p-2 border border-border rounded-md bg-background text-sm"
                  />
                </div>
              )}
              
              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => {
                    setShowImportDialog(false)
                    setImportFile(null)
                    setImportPassphrase('')
                    setIncludeSecrets(false)
                  }}
                  className="px-3 py-2 border border-border rounded-md hover:bg-accent text-sm"
                  disabled={isImporting}
                >
                  Cancel
                </button>
                <button
                  onClick={handleImportData}
                  disabled={isImporting || !importFile || (includeSecrets && !importPassphrase)}
                  className="px-3 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 text-sm flex items-center gap-1"
                >
                  {isImporting ? (
                    <>
                      <div className="animate-spin h-3 w-3 border border-current border-t-transparent rounded-full" />
                      Importing...
                    </>
                  ) : (
                    <>
                      <Upload className="h-3 w-3" />
                      Import
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Extension Info */}
      <div className="border-t border-border pt-4">
        <div className="text-xs text-muted-foreground space-y-1">
          <div>n8n Sidebar Extension v0.1.0</div>
          <div>Chrome MV3 • React • TypeScript</div>
          <div className="text-xs">
            <a href="#" className="hover:text-foreground">Privacy Policy</a> • 
            <a href="#" className="hover:text-foreground"> GitHub</a> • 
            <a href="#" className="hover:text-foreground"> Support</a>
          </div>
        </div>
      </div>
    </div>
  )
}