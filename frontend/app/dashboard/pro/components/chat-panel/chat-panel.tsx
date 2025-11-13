/** @format */

"use client"

import { CompactConversationStream } from "./compact-conversation-stream"
import { ProjectHeader } from "./project-header"
import { EnhancedInputController } from "./enhanced-input-controller"
import { WorkflowStepper } from "../workflow/workflow-stepper"

export function ChatPanel({ onToggleCockpit }: { onToggleCockpit?: () => void }) {
	return (
		<div className='h-screen flex justify-center bg-gradient-to-b from-background to-muted/10 overflow-hidden'>
			<div className='relative h-full w-full max-w-[50vw] flex flex-col overflow-hidden'>
				<div className='flex-shrink-0 w-full bg-background/95 px-4 pt-4 pb-3 backdrop-blur supports-[backdrop-filter]:bg-background/75'>
					<ProjectHeader onToggleCockpit={onToggleCockpit} />
				</div>
				<div className='flex-1 min-h-0 overflow-y-auto overscroll-contain'>
					<CompactConversationStream />
				</div>
				<div className='flex-shrink-0 w-full space-y-4 px-4 pb-6 pt-4 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/75 border-t border-border/50'>
					<WorkflowStepper />
					<EnhancedInputController />
				</div>
			</div>
		</div>
	)
}
