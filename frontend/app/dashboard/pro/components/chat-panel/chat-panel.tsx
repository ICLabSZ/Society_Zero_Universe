/** @format */

"use client"

import { CompactConversationStream } from "./compact-conversation-stream"
import { ProjectHeader } from "./project-header"
import { EnhancedInputController } from "./enhanced-input-controller"
import { WorkflowStepper } from "../workflow/workflow-stepper"
import { Button } from "@/components/ui/button"
import { FlaskConical, FolderOpen } from "lucide-react"
import { useEventBus } from "../core/event-bus"
import { useAppStateContext } from "@/app/dashboard/pro/components/contexts/app-state-context"

export function ChatPanel({ onToggleCockpit }: { onToggleCockpit?: () => void }) {
	const eventBus = useEventBus()
	const { state } = useAppStateContext()

	return (
		<div className='h-screen flex justify-center bg-background overflow-hidden'>
			<div className='relative h-full w-full max-w-[50vw] flex flex-col overflow-hidden'>
				<div className='flex-shrink-0 w-full bg-background/95 px-4 pt-4 pb-3 backdrop-blur supports-[backdrop-filter]:bg-background/75'>
					<ProjectHeader />
				</div>
				<div className='flex-1 min-h-0 overflow-y-auto overscroll-contain'>
					<CompactConversationStream />
				</div>
				<div className='flex-shrink-0 w-full space-y-3 px-4 pb-6 pt-4 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/75 border-t border-border/50'>
					{/* 操作按钮区域 */}
					<div className='flex items-center justify-between'>
						{/* 查看资产/实验按钮 */}
						<Button
							variant='outline'
							size='default'
							onClick={() => onToggleCockpit && onToggleCockpit()}
							className='gap-2 border-primary/20 text-primary hover:bg-primary/10 hover:border-primary/40 transition-all duration-200'
						>
							<FolderOpen className='w-4 h-4' />
							<span>{state.isCockpitVisible ? '隐藏资产面板' : '查看项目资产'}</span>
						</Button>

						{/* 创建实验按钮 */}
						<Button
							variant='default'
							size='default'
							className='gap-2 bg-[#61CBF4] hover:bg-[#4BB5E3] text-primary-foreground shadow-lg transition-all duration-200 hover:shadow-xl'
							onClick={() => eventBus.emit("experiments:open-workflow")}
						>
							<FlaskConical className='w-4 h-4' />
							<span>创建实验</span>
						</Button>
					</div>

					{/* WorkflowStepper 暂时注释掉 */}
					{/* <WorkflowStepper /> */}

					<EnhancedInputController />
				</div>
			</div>
		</div>
	)
}
