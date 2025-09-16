/**
 * Date utility functions for the n8n extension
 */

/**
 * Format a timestamp as a relative time string
 */
export function formatDistanceToNow(timestamp: number): string {
  const now = Date.now()
  const diff = now - timestamp
  
  if (diff < 1000) return 'just now'
  if (diff < 60000) return `${Math.floor(diff / 1000)}s`
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m`
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h`
  if (diff < 604800000) return `${Math.floor(diff / 86400000)}d`
  return `${Math.floor(diff / 604800000)}w`
}

/**
 * Format a duration in milliseconds to a human readable string
 */
export function formatDuration(duration: number): string {
  if (duration < 1000) return `${duration}ms`
  if (duration < 60000) return `${(duration / 1000).toFixed(1)}s`
  if (duration < 3600000) return `${Math.floor(duration / 60000)}m ${Math.floor((duration % 60000) / 1000)}s`
  return `${Math.floor(duration / 3600000)}h ${Math.floor((duration % 3600000) / 60000)}m`
}

/**
 * Format a timestamp to a localized date string
 */
export function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString()
}

/**
 * Format a timestamp to a short time string
 */
export function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], { 
    hour: '2-digit', 
    minute: '2-digit' 
  })
}