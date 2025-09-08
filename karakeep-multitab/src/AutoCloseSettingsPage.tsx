import { useEffect, useState } from "react";
import { Button } from "./components/ui/button";
import { TabAutoCloseManager, AutoCloseSettings } from "./utils/tabAutoClose";
import Spinner from "./Spinner";

export default function AutoCloseSettingsPage() {
  const [settings, setSettings] = useState<AutoCloseSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const currentSettings = await TabAutoCloseManager.getSettings();
      setSettings(currentSettings);
    } catch (error) {
      console.error('Failed to load settings:', error);
    } finally {
      setLoading(false);
    }
  };

  const updateSetting = (key: keyof AutoCloseSettings, value: boolean | string[]) => {
    if (!settings) return;
    setSettings({ ...settings, [key]: value });
  };

  const saveSettings = async () => {
    if (!settings) return;
    
    setSaving(true);
    setSaved(false);
    
    try {
      await TabAutoCloseManager.updateSettings(settings);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (error) {
      console.error('Failed to save settings:', error);
    } finally {
      setSaving(false);
    }
  };

  const resetToDefaults = async () => {
    setSaving(true);
    try {
      await TabAutoCloseManager.resetToDefaults();
      await loadSettings();
    } catch (error) {
      console.error('Failed to reset settings:', error);
    } finally {
      setSaving(false);
    }
  };

  const addExcludePattern = () => {
    if (!settings) return;
    const pattern = prompt('Enter URL pattern to exclude (use * for wildcards):');
    if (pattern && pattern.trim()) {
      updateSetting('excludePatterns', [...settings.excludePatterns, pattern.trim()]);
    }
  };

  const removeExcludePattern = (index: number) => {
    if (!settings) return;
    const newPatterns = settings.excludePatterns.filter((_, i) => i !== index);
    updateSetting('excludePatterns', newPatterns);
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center py-8">
        <Spinner />
      </div>
    );
  }

  if (!settings) {
    return <div className="text-red-500">Failed to load settings</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-semibold">Auto-Close Settings</h2>
        {saved && (
          <div className="text-green-600 text-sm flex items-center gap-1">
            <span>✓</span>
            <span>Saved</span>
          </div>
        )}
      </div>

      <div className="space-y-4">
        {/* Main Toggle */}
        <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
          <div>
            <div className="font-medium">Enable Auto-Close</div>
            <div className="text-sm text-gray-600">
              Automatically close tabs after they&apos;re successfully saved to Karakeep
            </div>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(e) => updateSetting('enabled', e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
          </label>
        </div>

        {/* Save Type Options */}
        {settings.enabled && (
          <div className="space-y-3">
            <h3 className="font-medium">Close Behavior</h3>
            
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={settings.closeOnSingleSave}
                onChange={(e) => updateSetting('closeOnSingleSave', e.target.checked)}
                className="rounded"
              />
              <div>
                <div className="text-sm font-medium">Close on Single Tab Save</div>
                <div className="text-xs text-gray-600">
                  Close tabs when saving via single tab mode
                </div>
              </div>
            </label>

            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={settings.closeOnMultiSave}
                onChange={(e) => updateSetting('closeOnMultiSave', e.target.checked)}
                className="rounded"
              />
              <div>
                <div className="text-sm font-medium">Close on Multi-Tab Save</div>
                <div className="text-xs text-gray-600">
                  Close tabs when saving via multi-tab mode
                </div>
              </div>
            </label>
          </div>
        )}

        {/* Extension Behavior Options */}
        <div className="space-y-3">
          <h3 className="font-medium">Extension Behavior</h3>
          
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={settings.keepExtensionOpenAfterMultiSave}
              onChange={(e) => updateSetting('keepExtensionOpenAfterMultiSave', e.target.checked)}
              className="rounded"
            />
            <div>
              <div className="text-sm font-medium">Keep Extension Open After Multi-Tab Save</div>
              <div className="text-xs text-gray-600">
                Stay in multi-tab view after saves instead of showing single bookmark view
              </div>
            </div>
          </label>
        </div>

        {/* Protection Options */}
        {settings.enabled && (
          <div className="space-y-3">
            <h3 className="font-medium">Protection Settings</h3>
            
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={settings.protectPinnedTabs}
                onChange={(e) => updateSetting('protectPinnedTabs', e.target.checked)}
                className="rounded"
              />
              <div>
                <div className="text-sm font-medium">Protect Pinned Tabs</div>
                <div className="text-xs text-gray-600">
                  Never close pinned tabs
                </div>
              </div>
            </label>

            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={settings.protectActiveTab}
                onChange={(e) => updateSetting('protectActiveTab', e.target.checked)}
                className="rounded"
              />
              <div>
                <div className="text-sm font-medium">Protect Active Tab</div>
                <div className="text-xs text-gray-600">
                  Never close the currently active tab
                </div>
              </div>
            </label>
          </div>
        )}

        {/* URL Exclusions */}
        {settings.enabled && (
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-medium">URL Exclusions</h3>
              <Button variant="outline" size="sm" onClick={addExcludePattern}>
                Add Pattern
              </Button>
            </div>
            
            <div className="text-xs text-gray-600 mb-2">
              Tabs matching these patterns will never be closed
            </div>

            <div className="space-y-2">
              {settings.excludePatterns.map((pattern, index) => (
                <div key={index} className="flex items-center gap-2 p-2 bg-gray-50 rounded text-sm">
                  <code className="flex-1 text-xs">{pattern}</code>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeExcludePattern(index)}
                    className="text-red-600 hover:text-red-700 px-2 py-1 text-xs"
                  >
                    Remove
                  </Button>
                </div>
              ))}
              {settings.excludePatterns.length === 0 && (
                <div className="text-xs text-gray-500 italic">
                  No exclusion patterns added
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex gap-2 pt-4 border-t">
        <Button 
          onClick={saveSettings}
          disabled={saving}
          className="flex-1"
        >
          {saving ? (
            <>
              <Spinner /> Saving...
            </>
          ) : (
            'Save Settings'
          )}
        </Button>
        <Button 
          onClick={resetToDefaults}
          disabled={saving}
          variant="outline"
        >
          Reset to Defaults
        </Button>
      </div>

      <div className="bg-blue-50 p-4 rounded-lg">
        <h3 className="font-medium mb-2 text-blue-800">How Auto-Close Works</h3>
        <div className="text-xs text-blue-700 space-y-1">
          <p>• Tabs are closed only after successfully saving to Karakeep</p>
          <p>• Protected tabs (pinned, active, etc.) are never closed</p>
          <p>• The last tab in a window is never closed to prevent window closure</p>
          <p>• Chrome system pages and extension pages are automatically protected</p>
          <p>• You can add custom URL patterns to protect specific sites</p>
        </div>
      </div>
    </div>
  );
}