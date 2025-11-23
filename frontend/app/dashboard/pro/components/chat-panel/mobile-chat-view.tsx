/** @format */

"use client"

import { CompactConversationStream } from "./compact-conversation-stream"
import { ConversationHeader } from "./conversation-header"
import { EnhancedInputController } from "./enhanced-input-controller"
import { Button } from "@/components/ui/button"
import { FlaskConical, FolderOpen, ListTodo } from "lucide-react"
import { useEventBus } from "../core/event-bus"
import { useCurrentConversation } from "@/app/dashboard/pro/components/contexts/app-state-context"

interface MobileChatViewProps {
	onShowAssets: () => void
	onShowExperiments: () => void
}

export function MobileChatView({ onShowAssets, onShowExperiments }: MobileChatViewProps) {
	const eventBus = useEventBus()
	const conversation = useCurrentConversation()

	return (
		<div className="h-screen w-full max-w-full flex flex-col bg-background overflow-hidden" style={{ height: '100dvh' }}>
			{/* 头部 - 使用sticky定位确保始终可见 */}
			<div className="sticky top-0 z-30 flex-shrink-0 w-full bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/75 border-b border-border/20 px-2 py-3 safe-area-inset-top">
				<ConversationHeader />
			</div>

			{/* 对话内容区域 - 使用overflow-auto确保正确滚动 */}
			<div className="flex-1 min-h-0 overflow-auto px-2 py-2">
				<CompactConversationStream />
			</div>

			{/* 底部操作区域 - 更紧凑的布局 */}
			<div
				className="flex-shrink-0 space-y-3 px-3 pt-4 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/75 border-t border-border/20 safe-area-inset-bottom"
				style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 32px)" }}
			>
				{/* 操作按钮区域 */}
				<div className="flex justify-center">
					<div className="inline-flex items-center justify-center rounded-full border border-primary/10 shadow-xs bg-background/80 backdrop-blur-sm">
						{/* 资产按钮 */}
						<Button
							variant="ghost"
							size="sm"
							onClick={onShowAssets}
							className="gap-1 text-primary hover:bg-primary/10 hover:text-primary transition-all duration-200 rounded-l-full rounded-r-none px-2.5 py-1.5 text-xs font-medium h-6 min-h-6 border-r border-primary/10"
						>
							<FolderOpen className="w-3 h-3" />
							<span className="font-medium">资产</span>
						</Button>

						{/* 创建实验按钮 */}
						<Button
							variant="ghost"
							size="sm"
							className="gap-1 bg-primary hover:bg-primary/90 text-primary-foreground transition-all duration-200 rounded-none px-3 py-1.5 text-xs font-semibold h-6 min-h-6"
							onClick={() => eventBus.emit("experiments:open-workflow")}
						>
							<FlaskConical className="w-3 h-3" />
							<span className="font-semibold">创建</span>
						</Button>

						{/* 实验按钮 */}
						<Button
							variant="ghost"
							size="sm"
							onClick={onShowExperiments}
							className="gap-1 text-primary hover:bg-primary/10 hover:text-primary transition-all duration-200 rounded-r-full rounded-l-none px-2.5 py-1.5 text-xs font-medium h-6 min-h-6"
						>
							<ListTodo className="w-3 h-3" />
							<span className="font-medium">实验</span>
						</Button>
					</div>
				</div>

				<EnhancedInputController />
			</div>
		</div>
	)
}
