import { Server } from '@/types'
import { ConnectionTestResult } from '@/lib/services/server-manager'
import { 
  CheckCircle, 
  XCircle, 
  AlertCircle, 
  Clock, 
  Loader2,
  Shield,
  ShieldOff
} from 'lucide-react'

interface ServerStatusIndicatorProps {
  server?: Server
  connectionResult?: ConnectionTestResult
  isLoading?: boolean
  size?: 'sm' | 'md'
}

export function ServerStatusIndicator({ 
  server: _server, 
  connectionResult, 
  isLoading = false, 
  size = 'md' 
}: ServerStatusIndicatorProps) {
  const iconSize = size === 'sm' ? 'h-3 w-3' : 'h-4 w-4'

  if (isLoading) {
    return (
      <div className="flex items-center gap-2">
        <Loader2 className={`${iconSize} animate-spin text-muted-foreground`} />
        {size === 'md' && <span className="text-sm text-muted-foreground">Testing...</span>}
      </div>
    )
  }

  if (!connectionResult) {
    return (
      <div className="flex items-center gap-2">
        <Clock className={`${iconSize} text-muted-foreground`} />
        {size === 'md' && <span className="text-sm text-muted-foreground">Not tested</span>}
      </div>
    )
  }

  const getStatusDisplay = () => {
    switch (connectionResult.status) {
      case 'online':
        return {
          icon: <CheckCircle className={`${iconSize} text-green-500`} />,
          text: 'Online',
          textColor: 'text-green-600'
        }
      case 'offline':
        return {
          icon: <XCircle className={`${iconSize} text-red-500`} />,
          text: 'Offline',
          textColor: 'text-red-600'
        }
      case 'error':
        return {
          icon: <XCircle className={`${iconSize} text-red-500`} />,
          text: 'Error',
          textColor: 'text-red-600'
        }
      case 'unauthorized':
        return {
          icon: <AlertCircle className={`${iconSize} text-yellow-500`} />,
          text: 'Auth Error',
          textColor: 'text-yellow-600'
        }
      default:
        return {
          icon: <Clock className={`${iconSize} text-muted-foreground`} />,
          text: 'Unknown',
          textColor: 'text-muted-foreground'
        }
    }
  }

  const statusDisplay = getStatusDisplay()

  return (
    <div className="flex items-center gap-2">
      {statusDisplay.icon}
      
      {size === 'md' && (
        <div className="flex flex-col">
          <span className={`text-sm ${statusDisplay.textColor}`}>
            {statusDisplay.text}
          </span>
          
          {connectionResult.responseTime && (
            <span className="text-xs text-muted-foreground">
              {connectionResult.responseTime}ms
            </span>
          )}
          
          {connectionResult.errorMessage && size === 'md' && (
            <span className="text-xs text-red-500 truncate max-w-32" title={connectionResult.errorMessage}>
              {connectionResult.errorMessage}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

interface ServerSecurityIndicatorProps {
  server: Server
  size?: 'sm' | 'md'
}

export function ServerSecurityIndicator({ server, size = 'md' }: ServerSecurityIndicatorProps) {
  const iconSize = size === 'sm' ? 'h-3 w-3' : 'h-4 w-4'
  
  const isSecure = server.baseUrl?.startsWith('https://') && server.verifyTls !== false
  const hasAuth = !!server.apiToken
  
  return (
    <div className="flex items-center gap-1">
      {/* HTTPS/TLS Indicator */}
      <div title={isSecure ? "HTTPS with TLS verification" : "HTTP or TLS disabled"}>
        {isSecure ? (
          <Shield className={`${iconSize} text-green-500`} />
        ) : (
          <ShieldOff className={`${iconSize} text-yellow-500`} />
        )}
      </div>
      
      {/* Authentication Indicator */}
      {hasAuth && (
        <div title="API authentication configured">
          <div className={`w-2 h-2 rounded-full bg-blue-500`} />
        </div>
      )}
      
      {size === 'md' && (
        <div className="text-xs text-muted-foreground ml-1">
          {isSecure ? 'Secure' : 'Insecure'}
          {hasAuth && ' • Auth'}
        </div>
      )}
    </div>
  )
}