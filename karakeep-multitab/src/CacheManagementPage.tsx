import { useEffect, useState } from "react";
import { Button } from "./components/ui/button";
import { TabCacheManager } from "./utils/asyncTabCache";
import Spinner from "./Spinner";

export default function CacheManagementPage() {
  const [stats, setStats] = useState({
    totalTabs: 0,
    totalWindows: 0,
    lastSync: null as Date | null,
    cacheSize: 0,
    queueSize: 0,
    isProcessing: false,
  });
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    loadStats();
    
    // Auto-refresh stats every 2 seconds for real-time updates
    const interval = setInterval(loadStats, 2000);
    return () => clearInterval(interval);
  }, []);

  const loadStats = async () => {
    setLoading(true);
    try {
      const cacheStats = await TabCacheManager.getCacheStats();
      setStats(cacheStats);
    } catch (error) {
      console.error('Failed to load cache stats:', error);
    }
    setLoading(false);
  };

  const clearCache = async () => {
    setClearing(true);
    try {
      await TabCacheManager.clearCache();
      await loadStats();
    } catch (error) {
      console.error('Failed to clear cache:', error);
    }
    setClearing(false);
  };

  const refreshCache = async () => {
    setRefreshing(true);
    try {
      await TabCacheManager.cacheAllTabs();
      await loadStats();
    } catch (error) {
      console.error('Failed to refresh cache:', error);
    }
    setRefreshing(false);
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center py-8">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-semibold">Tab Cache Management</h2>
      </div>

      <div className="bg-gray-50 p-4 rounded-lg">
        <h3 className="font-medium mb-3">Cache Statistics</h3>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <span className="text-gray-600">Total Tabs:</span>
            <div className="font-medium">{stats.totalTabs}</div>
          </div>
          <div>
            <span className="text-gray-600">Windows:</span>
            <div className="font-medium">{stats.totalWindows}</div>
          </div>
          <div>
            <span className="text-gray-600">Cache Size:</span>
            <div className="font-medium">{formatBytes(stats.cacheSize)}</div>
          </div>
          <div>
            <span className="text-gray-600">Last Updated:</span>
            <div className="font-medium">
              {stats.lastSync ? stats.lastSync.toLocaleString() : 'Never'}
            </div>
          </div>
          <div>
            <span className="text-gray-600">Queue Size:</span>
            <div className={`font-medium ${stats.queueSize > 0 ? 'text-blue-600' : ''}`}>
              {stats.queueSize} operations
            </div>
          </div>
          <div>
            <span className="text-gray-600">Processing:</span>
            <div className={`font-medium flex items-center gap-1 ${stats.isProcessing ? 'text-green-600' : ''}`}>
              {stats.isProcessing && <Spinner />}
              {stats.isProcessing ? 'Active' : 'Idle'}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex gap-2">
          <Button 
            onClick={refreshCache}
            disabled={refreshing}
            variant="default"
            size="sm"
          >
            {refreshing ? (
              <>
                <Spinner /> Refreshing...
              </>
            ) : (
              '🔄 Refresh Cache'
            )}
          </Button>
          <Button 
            onClick={clearCache}
            disabled={clearing}
            variant="destructive"
            size="sm"
          >
            {clearing ? (
              <>
                <Spinner /> Clearing...
              </>
            ) : (
              '🗑️ Clear Cache'
            )}
          </Button>
        </div>
        
        <div className="text-xs text-gray-600 space-y-1">
          <p><strong>Refresh Cache:</strong> Update the cache with current tabs from all windows</p>
          <p><strong>Clear Cache:</strong> Remove all cached tab data (will be rebuilt automatically)</p>
        </div>
      </div>

      <div className="bg-blue-50 p-4 rounded-lg">
        <h3 className="font-medium mb-2 text-blue-800">How Tab Caching Works</h3>
        <div className="text-xs text-blue-700 space-y-1">
          <p>• Tabs are automatically cached every time you open, close, or modify them</p>
          <p>• Cache includes tabs from all windows, including recently closed ones</p>
          <p>• Cache is updated every 5 minutes and persists across browser sessions</p>
          <p>• Use &quot;Show All Cached&quot; in the save page to access tabs from all windows</p>
          <p>• Cached data is stored locally and never leaves your browser</p>
        </div>
      </div>
    </div>
  );
}