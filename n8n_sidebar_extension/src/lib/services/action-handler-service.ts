import { ExtensionActions, NotificationAction, BrowserAction } from './workflow/execution-service'

export class ActionHandlerService {
  async handleExtensionActions(actions: ExtensionActions): Promise<void> {
    // Handle notifications first
    if (actions.notifications) {
      await this.handleNotifications(actions.notifications)
    }

    // Then handle browser actions
    if (actions.browserActions) {
      await this.handleBrowserActions(actions.browserActions)
    }
  }

  private async handleNotifications(notifications: NotificationAction[]): Promise<void> {
    for (const notification of notifications) {
      await this.showNotification(notification)
    }
  }

  private async showNotification(notification: NotificationAction): Promise<void> {
    try {
      // Try Chrome notifications API first
      if (chrome.notifications) {
        const notificationId = `n8n-ext-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
        
        await chrome.notifications.create(notificationId, {
          type: 'basic',
          iconUrl: this.getNotificationIcon(notification.type),
          title: notification.title || this.getDefaultTitle(notification.type),
          message: notification.message
        })

        // Auto-clear notification after duration
        if (notification.duration && notification.duration > 0) {
          setTimeout(() => {
            chrome.notifications.clear(notificationId)
          }, notification.duration)
        }
      } else if ('Notification' in window && Notification.permission === 'granted') {
        // Fallback to browser notifications
        new Notification(notification.title || this.getDefaultTitle(notification.type), {
          body: notification.message,
          icon: '/icons/icon-48.png'
        })
      } else {
        // Fallback to console
        console.log(`[${notification.type.toUpperCase()}] ${notification.title || 'n8n Extension'}: ${notification.message}`)
      }
    } catch (error) {
      console.error('Failed to show notification:', error)
    }
  }

  private async handleBrowserActions(actions: BrowserAction[]): Promise<void> {
    for (const action of actions) {
      await this.executeBrowserAction(action)
    }
  }

  private async executeBrowserAction(action: BrowserAction): Promise<void> {
    try {
      switch (action.type) {
        case 'openTab':
          if (action.params.url) {
            await chrome.tabs.create({
              url: action.params.url,
              active: true
            })
          }
          break

        case 'closeTab':
          if (action.params.tabId) {
            await chrome.tabs.remove(action.params.tabId)
          } else if (action.params.url) {
            // Find tabs by URL and close them
            const tabs = await chrome.tabs.query({ url: action.params.url })
            if (tabs.length > 0) {
              await chrome.tabs.remove(tabs.map(tab => tab.id!))
            }
          }
          break

        case 'notification':
          await this.showNotification({
            type: 'info',
            title: action.params.title,
            message: action.params.text || 'Browser action executed'
          })
          break

        case 'badge':
          if (chrome.action && action.params.badgeText !== undefined) {
            await chrome.action.setBadgeText({
              text: action.params.badgeText
            })
            
            if (action.params.badgeColor) {
              await chrome.action.setBadgeBackgroundColor({
                color: action.params.badgeColor
              })
            }
          }
          break

        case 'bookmark':
          if (action.params.url && chrome.bookmarks) {
            await chrome.bookmarks.create({
              title: action.params.title || action.params.url,
              url: action.params.url
            })
          }
          break

        default:
          console.warn('Unknown browser action type:', action.type)
      }
    } catch (error) {
      console.error(`Failed to execute browser action ${action.type}:`, error)
    }
  }

  private getNotificationIcon(type: NotificationAction['type']): string {
    switch (type) {
      case 'success':
        return '/icons/icon-48.png' // Could use different icons for different types
      case 'error':
        return '/icons/icon-48.png'
      case 'warning':
        return '/icons/icon-48.png'
      case 'info':
      default:
        return '/icons/icon-48.png'
    }
  }

  private getDefaultTitle(type: NotificationAction['type']): string {
    switch (type) {
      case 'success':
        return 'Success'
      case 'error':
        return 'Error'
      case 'warning':
        return 'Warning'
      case 'info':
      default:
        return 'n8n Extension'
    }
  }
}