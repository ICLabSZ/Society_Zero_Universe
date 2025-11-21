"use client"

import { createContext, useContext, useCallback, useRef, type ReactNode } from "react"

type EventCallback = (data: any) => void
type EventMap = Record<string, EventCallback[]>

interface EventBus {
  emit: (event: string, data?: any) => void
  on: (event: string, callback: EventCallback) => () => void
  off: (event: string, callback: EventCallback) => void
}

const EventBusContext = createContext<EventBus | null>(null)

export function EventBusProvider({ children }: { children: ReactNode }) {
  const eventsRef = useRef<EventMap>({})

  const emit = useCallback((event: string, data?: any) => {
    try {
      const callbacks = eventsRef.current[event] || []
      callbacks.forEach((callback) => {
        try {
          callback(data)
        } catch (error) {
          console.error(`EventBus: Error in callback for event "${event}":`, error)
        }
      })
    } catch (error) {
      console.error(`EventBus: Error emitting event "${event}":`, error)
    }
  }, [])

  const on = useCallback((event: string, callback: EventCallback) => {
    if (!eventsRef.current[event]) {
      eventsRef.current[event] = []
    }
    eventsRef.current[event].push(callback)

    return () => {
      eventsRef.current[event] = eventsRef.current[event].filter((cb) => cb !== callback)
    }
  }, [])

  const off = useCallback((event: string, callback: EventCallback) => {
    if (eventsRef.current[event]) {
      eventsRef.current[event] = eventsRef.current[event].filter((cb) => cb !== callback)
    }
  }, [])

  const eventBus: EventBus = { emit, on, off }

  return <EventBusContext.Provider value={eventBus}>{children}</EventBusContext.Provider>
}

export function useEventBus() {
  const context = useContext(EventBusContext)
  if (!context) {
    throw new Error("useEventBus must be used within EventBusProvider")
  }
  return context
}
