/** @format */

"use client"

import { CompactConversationStream } from "./compact-conversation-stream"
import { ProjectHeader } from "./project-header"
import { EnhancedInputController } from "./enhanced-input-controller"
import { WorkflowStepper } from "../workflow/workflow-stepper"
import { Button } from "@/components/ui/button"
import { FlaskConical } from "lucide-react"
import { useEventBus } from "../core/event-bus"

export function ChatPanel({ onToggleCockpit }: { onToggleCockpit?: () => void }) {
	const eventBus = useEventBus()
	return (
		<div className='h-screen flex justify-center bg-background overflow-hidden'>
			<div className='relative h-full w-full max-w-[50vw] flex flex-col overflow-hidden'>
				<div className='flex-shrink-0 w-full bg-background/95 px-4 pt-4 pb-3 backdrop-blur supports-[backdrop-filter]:bg-background/75'>
					<ProjectHeader onToggleCockpit={onToggleCockpit} />
				</div>
				<div className='flex-1 min-h-0 overflow-y-auto overscroll-contain'>
					<CompactConversationStream />
				</div>
				<div className='flex-shrink-0 w-full space-y-4 px-4 pb-6 pt-4 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/75 border-t border-border/50'>
					{/* 创建实验按钮 */}
					<div className='flex justify-center'>
						<Button
							variant='default'
							size='lg'
							className='gap-2 bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg transition-all duration-200 hover:shadow-xl'
							onClick={() => eventBus.emit("experiments:open-workflow")}
						>
							<FlaskConical className='w-5 h-5' />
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
