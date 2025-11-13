/** @format */

"use client"

import type React from "react"
import { useState, useRef, useEffect } from "react"
import { Send, ChevronDown, Square } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useEventBus } from "../core/event-bus"
import { useCurrentProject } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { DEFAULT_MODEL_PRESETS, type ModelPreset } from "@/app/dashboard/pro/lib/model-presets"
import { getStoredModelSelection, setStoredModelSelection } from "@/app/dashboard/pro/lib/project-preferences"
import { useResourceProcess } from "@/app/dashboard/pro/components/contexts/resource-process-context"

const models = DEFAULT_MODEL_PRESETS

export function CompactInputController() {
	const [input, setInput] = useState("")
	const [currentModel, setCurrentModel] = useState<ModelPreset>(models[0])
	const [isLoading, setIsLoading] = useState(false)

	const textareaRef = useRef<HTMLTextAreaElement>(null)
	const eventBus = useEventBus()
	const { projectId } = useCurrentProject()
	const { activeOperations: resourceOperations } = useResourceProcess()

	useEffect(() => {
		if (!projectId) return
		const stored = getStoredModelSelection(projectId)
		if (!stored) return
		const match = models.find((model) => model.id === stored)
		if (match) {
			setCurrentModel(match)
		}
	}, [projectId])

	// Auto-resize textarea
	useEffect(() => {
		const textarea = textareaRef.current
		if (textarea) {
			textarea.style.height = "auto"
			const scrollHeight = textarea.scrollHeight
			const minHeight = 32
			const maxHeight = 120

			textarea.style.height = `${Math.min(
				Math.max(scrollHeight, minHeight),
				maxHeight
			)}px`
		}
	}, [input])

	useEffect(() => {
		const unsubscribe = eventBus.on("chat:loading-changed", (data) => {
			setIsLoading(data?.isLoading || false)
		})
		return unsubscribe
	}, [eventBus])

	const hasChatResourceOperations = resourceOperations.some(
		(operation) => typeof operation.event.turn === "number"
	)
	const isBusy = isLoading || hasChatResourceOperations

	useEffect(() => {
		const unsubscribe = eventBus.on("chat:send-message-and-focus", (data) => {
			const message =
				typeof data?.message === "string" ? data.message.trim() : ""
			if (!message) {
				return
			}
			setInput("")
			eventBus.emit("chat:send-message", {
				content: message,
				model: currentModel,
			})
			setTimeout(() => textareaRef.current?.focus(), 0)
		})

		return unsubscribe
	}, [eventBus, currentModel])

	const handleSend = () => {
		if (isBusy) {
			return
		}
		if (input.trim()) {
			eventBus.emit("chat:send-message", {
				content: input,
				model: currentModel,
			})
			setInput("")
		}
	}

	const handleStop = () => {
		eventBus.emit("chat:stop-generation")
	}

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault()
			if (!isBusy) {
				handleSend()
			}
		}
	}

	const insertAtSymbol = () => {
		setInput((prev) => prev + "@")
		textareaRef.current?.focus()
	}

	const insertSlashSymbol = () => {
		setInput((prev) => prev + "/")
		textareaRef.current?.focus()
	}

	return (
		<div className='border-t border-border p-3 bg-card'>
			{/* Compact Toolbar */}
			<div className='flex items-center gap-2 mb-2'>
				{/* Quick Insert Buttons */}
				{/* <div className='flex items-center gap-1'>
					<Button
						variant='ghost'
						size='sm'
						onClick={insertAtSymbol}
						className='h-7 px-2 text-xs text-muted-foreground hover:text-foreground hover:bg-accent'
						title='Insert @ for file reference'
					>
						<AtSign className='w-3 h-3 mr-1' />@
					</Button>
					<Button
						variant='ghost'
						size='sm'
						onClick={insertSlashSymbol}
						className='h-7 px-2 text-xs text-muted-foreground hover:text-foreground hover:bg-accent'
						title='Insert / for commands'
					>
						<Command className='w-3 h-3 mr-1' />/
					</Button>
				</div> */}

				{/* Model Switcher */}
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button
							variant='ghost'
							size='sm'
							className='h-7 px-2 text-xs text-foreground hover:bg-accent border border-border hover:border-primary'
						>
							<span className='mr-1'>{currentModel.icon}</span>
							{currentModel.name}
							<ChevronDown className='w-3 h-3 ml-1' />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent className='w-48 bg-card border-border text-foreground'>
						{models.map((model) => (
					<DropdownMenuItem
						key={model.id}
						onClick={() => {
							setCurrentModel(model)
							if (projectId) {
								setStoredModelSelection(projectId, model.id)
							}
						}}
								className='flex items-center justify-between hover:bg-accent cursor-pointer'
							>
								<div className='flex items-center gap-2'>
									<span>{model.icon}</span>
									<div>
										<div className='text-sm font-medium'>
											{model.name}
										</div>
										<div className='text-xs text-muted-foreground'>
											{model.provider}
										</div>
									</div>
								</div>
								{currentModel.id === model.id && (
									<div className='w-2 h-2 bg-primary rounded-full'></div>
								)}
							</DropdownMenuItem>
						))}
					</DropdownMenuContent>
				</DropdownMenu>

				{/* Spacer */}
				<div className='flex-1'></div>

				{/* Send Button */}
				{isBusy ? (
					<Button
						onClick={handleStop}
						size='sm'
						className='h-7 px-3 bg-red-500 hover:bg-red-600 text-white disabled:opacity-50 text-xs'
					>
						<Square className='w-3 h-3 mr-1' />
						停止
					</Button>
				) : (
					<Button
						onClick={handleSend}
						disabled={!input.trim()}
						size='sm'
						className='h-7 px-3 bg-primary hover:bg-primary/90 text-primary-foreground disabled:opacity-50 text-xs'
					>
						<Send className='w-3 h-3 mr-1' />
						发送
					</Button>
				)}
			</div>

			{/* Input Area */}
			<div className='relative'>
				<textarea
					ref={textareaRef}
					value={input}
					onChange={(e) => setInput(e.target.value)}
					onKeyDown={handleKeyDown}
					placeholder='Type your message...'
					className='w-full resize-none bg-background border border-border text-foreground placeholder-muted-foreground rounded-md px-3 py-2 text-sm focus:border-primary focus:outline-none transition-colors'
					style={{ minHeight: "32px" }}
				/>
			</div>
		</div>
	)
}
