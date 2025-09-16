// Simple toast utility for displaying notifications

export interface Toast {
  id: string
  title?: string
  description?: string
  variant?: 'default' | 'destructive'
  duration?: number
}

export function toast(props: Omit<Toast, 'id'>) {
  
  // For now, we'll use browser notifications or console
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(props.title || 'n8n Extension', {
      body: props.description,
      icon: '/icons/icon-48.png'
    })
  } else {
    console.log(`[${props.variant === 'destructive' ? 'ERROR' : 'INFO'}] ${props.title}: ${props.description}`)
  }
}

export function useToast() {
  return {
    toast
  }
}