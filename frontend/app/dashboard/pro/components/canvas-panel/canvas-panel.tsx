/** @format */

"use client";

import { useState, useEffect } from "react";
import { EnhancedTabBar } from "./enhanced-tab-bar";
import { TabContent } from "./tab-content";
import { useEventBus } from "../core/event-bus";
import { useTabHistory } from "./tab-history-manager";
import { useViewRegistry, type ViewContainer } from "../core/view-registry";

export function CanvasPanel() {
  const [activeView, setActiveView] = useState<ViewContainer | null>(null);
  const eventBus = useEventBus();
  const { history, currentIndex, projectId } = useTabHistory();
  const registry = useViewRegistry();

  useEffect(() => {
    let nextView: ViewContainer = { type: "ProjectAssets", props: {} };

    if (history.length > 0 && currentIndex >= 0 && currentIndex < history.length) {
      const lastView = history[currentIndex];
      if (lastView) {
        const registered = registry.get(lastView.viewType);
        if (registered) {
          nextView = { type: lastView.viewType, props: lastView.props || {} };
        } else {
          nextView = { type: "EmptyCanvas", props: {} };
        }
      }
    }

    setActiveView(nextView);
  }, [history, currentIndex, registry, projectId]);

  // Listen for view switch events
  useEffect(() => {
    const unsubscribe = eventBus.on("canvas:switch-view", (data) => {
      if (registry.get(data.type)) {
        setActiveView({ type: data.type, props: data.props || {} });
      } else {
        setActiveView({ type: "EmptyCanvas", props: {} });
      }
    });
    return () => {
      unsubscribe?.();
    };
  }, [eventBus, registry]);

  return (
    <div className="h-full flex flex-col">
      <EnhancedTabBar />
      <div className="flex-1 min-h-0 overflow-y-auto">
        <TabContent activeView={activeView} />
      </div>
    </div>
  );
}
