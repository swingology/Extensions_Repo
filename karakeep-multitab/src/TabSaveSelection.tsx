import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "./components/ui/button";

export default function TabSaveSelection() {
  const navigate = useNavigate();

  useEffect(() => {
    async function checkMultitabMode() {
      const { "multitab-mode": multitabMode } = await chrome.storage.session.get("multitab-mode");
      if (multitabMode) {
        // Clear the flag and navigate to multi-tab page
        await chrome.storage.session.remove("multitab-mode");
        navigate("/save-multiple");
      }
    }
    checkMultitabMode();
  }, [navigate]);

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-center">Choose Save Mode</h2>
      
      <div className="space-y-3">
        <Button 
          onClick={() => navigate("/save-single")}
          className="w-full"
          variant="default"
        >
          Save Current Tab
        </Button>
        
        <Button 
          onClick={() => navigate("/save-multiple")}
          className="w-full"
          variant="outline"
        >
          Save Multiple Tabs
        </Button>
      </div>

      <div className="border-t pt-3 space-y-2">
        <Button 
          onClick={() => navigate("/cache")}
          className="w-full"
          variant="ghost"
          size="sm"
        >
          💾 Manage Tab Cache
        </Button>
        <Button 
          onClick={() => navigate("/auto-close-settings")}
          className="w-full"
          variant="ghost"
          size="sm"
        >
          🔧 Auto-Close Settings
        </Button>
      </div>

      <div className="text-xs text-gray-600 text-center mt-4 space-y-1">
        <p><strong>Single Tab:</strong> Save the currently active tab</p>
        <p><strong>Multiple Tabs:</strong> Choose which tabs to save from the current window</p>
        <p className="text-amber-600">💡 Tabs automatically close after successful saves (configurable)</p>
      </div>
    </div>
  );
}