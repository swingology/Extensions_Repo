import { useState, useRef, useCallback, useEffect, ReactNode } from 'react'

export interface ResizablePanelProps {
  children: ReactNode
  defaultWidth: number
  minWidth?: number
  maxWidth?: number
  onWidthChange?: (width: number) => void
  className?: string
  resizeHandle?: 'right' | 'left'
}

export function ResizablePanel({
  children,
  defaultWidth,
  minWidth = 200,
  maxWidth = 600,
  onWidthChange,
  className = '',
  resizeHandle = 'right'
}: ResizablePanelProps) {
  const [width, setWidth] = useState(defaultWidth)
  const [isResizing, setIsResizing] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)

  // Update width when defaultWidth changes (for collapsed state)
  useEffect(() => {
    setWidth(defaultWidth)
  }, [defaultWidth])

  const startResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    setIsResizing(true)

    const startX = e.clientX
    const startWidth = width

    const handleMouseMove = (e: MouseEvent) => {
      const deltaX = resizeHandle === 'right' ? e.clientX - startX : startX - e.clientX
      const newWidth = Math.min(Math.max(startWidth + deltaX, minWidth), maxWidth)
      
      setWidth(newWidth)
      onWidthChange?.(newWidth)
    }

    const handleMouseUp = () => {
      setIsResizing(false)
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
  }, [width, minWidth, maxWidth, onWidthChange, resizeHandle])

  const handleStyle = resizeHandle === 'right' ? 'right-0' : 'left-0'

  return (
    <div
      ref={panelRef}
      className={`relative ${className}`}
      style={{ width: `${width}px` }}
    >
      {children}
      
      {/* Resize Handle - Only show if not at minimum width */}
      {width > minWidth && (
        <div
          className={`absolute top-0 ${handleStyle} w-1 h-full cursor-ew-resize hover:bg-blue-500 transition-colors duration-200 ${
            isResizing ? 'bg-blue-500' : 'bg-transparent hover:bg-blue-300'
          }`}
          onMouseDown={startResize}
        >
          <div className="absolute inset-y-0 -inset-x-2" />
        </div>
      )}

      {/* Resize Indicator */}
      {isResizing && (
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute inset-0 bg-blue-50 dark:bg-blue-900 opacity-20" />
          <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 bg-blue-500 text-white px-2 py-1 rounded text-xs font-medium">
            {width}px
          </div>
        </div>
      )}
    </div>
  )
}