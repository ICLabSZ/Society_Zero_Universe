"use client"

import { AppStateProvider } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { EventBusProvider } from "@/app/dashboard/pro/components/core/event-bus"
import { BackendStatusProvider } from "@/app/dashboard/pro/components/contexts/backend-status-context"
import { ResourceProcessProvider } from "@/app/dashboard/pro/components/contexts/resource-process-context"
import { ViewRegistryProvider } from "@/app/dashboard/pro/components/core/view-registry"
import { ComponentRegistryProvider } from "@/app/dashboard/pro/components/core/component-registry"

export default function ProLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <BackendStatusProvider>
      <EventBusProvider>
        <AppStateProvider>
          <ResourceProcessProvider>
            <ViewRegistryProvider>
              <ComponentRegistryProvider>
                {children}
              </ComponentRegistryProvider>
            </ViewRegistryProvider>
          </ResourceProcessProvider>
        </AppStateProvider>
      </EventBusProvider>
    </BackendStatusProvider>
  )
}