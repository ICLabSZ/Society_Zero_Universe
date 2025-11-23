"use client";

import { useViewRegistry, type ViewContainer } from "../core/view-registry";
import { PageTransition } from "@/app/dashboard/pro/components/page-transition";

interface TabContentProps {
  activeView: ViewContainer | null;
}

export function TabContent({ activeView }: TabContentProps) {
  const registry = useViewRegistry();

  if (!activeView) {
    // Render a loading state or nothing until the view is determined by the parent
    return <div className="flex-1 overflow-y-auto canvas-background" />;
  }

  const primaryIdentifier =
    activeView.props?.viewId ??
    activeView.props?.tabId ??
    activeView.props?.id ??
    activeView.props?.experimentId ??
    activeView.props?.filename ??
    activeView.props?.resourceId ??
    activeView.props?.uniqueId ??
    activeView.props?.instanceId;
  const viewKey =
    primaryIdentifier !== undefined && primaryIdentifier !== null
      ? `${activeView.type}:${String(primaryIdentifier)}`
      : activeView.type;

	return (
		<div className="flex-1 flex min-h-0 flex-col overflow-hidden canvas-background">
			<div className="flex-1 overflow-hidden">
				<PageTransition pathname={viewKey}>
					{registry.render(activeView)}
				</PageTransition>
			</div>
			{/* 为移动端底部添加额外空白 */}
			<div className="h-16 md:hidden flex-shrink-0"></div>
		</div>
	);
}
