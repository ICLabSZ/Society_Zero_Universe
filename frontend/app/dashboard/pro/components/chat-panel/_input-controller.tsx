/** @format */
"use client"

// 已经没有意义
import type React from "react"
import { useState, useRef, useEffect } from "react"
import { Send, Paperclip, Mic, Command, File } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useEventBus } from "../core/event-bus"

interface Suggestion {
	type: "command" | "file"
	value: string
	description: string
}

export function InputController() {
	const [input, setInput] = useState("")
	const [history, setHistory] = useState<string[]>([])
	const [historyIndex, setHistoryIndex] = useState(-1)
	const [suggestions, setSuggestions] = useState<Suggestion[]>([])
	const [showSuggestions, setShowSuggestions] = useState(false)
	const [isDragging, setIsDragging] = useState(false)
	const textareaRef = useRef<HTMLTextAreaElement>(null)
	const eventBus = useEventBus()

	const commands = [
		{ value: "/run_tests", description: "Run all tests in the project" },
		{ value: "/deploy", description: "Deploy the application" },
		{
			value: "/create_component",
			description: "Create a new React component",
		},
		{
			value: "/analyze_code",
			description: "Analyze code quality and suggest improvements",
		},
		{
			value: "/generate_docs",
			description: "Generate documentation for the project",
		},
	]

	const files = [
		{
			value: "src/components/LoginForm.tsx",
			description: "Login form component",
		},
		{ value: "src/pages/index.tsx", description: "Main page component" },
		{ value: "package.json", description: "Package configuration" },
		{ value: "README.md", description: "Project documentation" },
	]

	useEffect(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			if (e.key === "ArrowUp" && e.ctrlKey) {
				e.preventDefault()
				if (historyIndex < history.length - 1) {
					const newIndex = historyIndex + 1
					setHistoryIndex(newIndex)
					setInput(history[history.length - 1 - newIndex])
				}
			} else if (e.key === "ArrowDown" && e.ctrlKey) {
				e.preventDefault()
				if (historyIndex > 0) {
					const newIndex = historyIndex - 1
					setHistoryIndex(newIndex)
					setInput(history[history.length - 1 - newIndex])
				} else if (historyIndex === 0) {
					setHistoryIndex(-1)
					setInput("")
				}
			}
		}

		document.addEventListener("keydown", handleKeyDown)
		return () => document.removeEventListener("keydown", handleKeyDown)
	}, [history, historyIndex])

	const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
		const value = e.target.value
		setInput(value)

		// Smart suggestions
		const cursorPos = e.target.selectionStart
		const textBeforeCursor = value.slice(0, cursorPos)
		const lastWord = textBeforeCursor.split(/\s/).pop() || ""

		if (lastWord.startsWith("/")) {
			const matchingCommands = commands
				.filter((cmd) =>
					cmd.value
						.toLowerCase()
						.includes(lastWord.slice(1).toLowerCase())
				)
				.map((cmd) => ({ ...cmd, type: "command" as const }))
			setSuggestions(matchingCommands)
			setShowSuggestions(true)
		} else if (lastWord.startsWith("@")) {
			const matchingFiles = files
				.filter((file) =>
					file.value
						.toLowerCase()
						.includes(lastWord.slice(1).toLowerCase())
				)
				.map((file) => ({ ...file, type: "file" as const }))
			setSuggestions(matchingFiles)
			setShowSuggestions(true)
		} else {
			setShowSuggestions(false)
		}
	}

	const handleSuggestionSelect = (suggestion: Suggestion) => {
		const textarea = textareaRef.current
		if (!textarea) return

		const cursorPos = textarea.selectionStart
		const textBeforeCursor = input.slice(0, cursorPos)
		const textAfterCursor = input.slice(cursorPos)
		const words = textBeforeCursor.split(/\s/)
		words[words.length - 1] = suggestion.value

		const newInput = words.join(" ") + textAfterCursor
		setInput(newInput)
		setShowSuggestions(false)

		// Focus back to textarea
		setTimeout(() => textarea.focus(), 0)
	}

	const handleSend = () => {
		if (input.trim()) {
			// Add to history
			setHistory((prev) => [input, ...prev.slice(0, 49)]) // Keep last 50
			setHistoryIndex(-1)

			// Send message
			eventBus.emit("chat:send-message", { content: input })
			setInput("")
		}
	}

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault()
			handleSend()
		}
	}

	const handleDragOver = (e: React.DragEvent) => {
		e.preventDefault()
		setIsDragging(true)
	}

	const handleDragLeave = (e: React.DragEvent) => {
		e.preventDefault()
		setIsDragging(false)
	}

	const handleDrop = (e: React.DragEvent) => {
		e.preventDefault()
		setIsDragging(false)

		const files = Array.from(e.dataTransfer.files)
		if (files.length > 0) {
			eventBus.emit("chat:files-uploaded", { files })
			setInput(
				(prev) =>
					prev +
					`\n\n[Uploaded ${files.length} file(s): ${files
						.map((f) => f.name)
						.join(", ")}]`
			)
		}
	}

	return (
		<div className='border-t border-border p-4'>
			{showSuggestions && suggestions.length > 0 && (
				<div className='mb-2 bg-card border border-border rounded-lg max-h-40 overflow-y-auto'>
					{suggestions.map((suggestion, index) => (
						<div
							key={index}
							className='flex items-center gap-2 px-3 py-2 hover:bg-accent cursor-pointer text-sm'
							onClick={() => handleSuggestionSelect(suggestion)}
						>
							{suggestion.type === "command" ? (
								<Command className='w-4 h-4 text-primary' />
							) : (
								<File className='w-4 h-4 text-green-500' />
							)}
							<div className='flex-1'>
								<div className='text-foreground font-mono'>
									{suggestion.value}
								</div>
								<div className='text-muted-foreground text-xs'>
									{suggestion.description}
								</div>
							</div>
						</div>
					))}
				</div>
			)}

			<div className='flex gap-2'>
				<div
					className={`flex-1 relative ${
						isDragging ? "ring-2 ring-primary rounded-lg" : ""
					}`}
					onDragOver={handleDragOver}
					onDragLeave={handleDragLeave}
					onDrop={handleDrop}
				>
					<Textarea
						ref={textareaRef}
						value={input}
						onChange={handleInputChange}
						onKeyDown={handleKeyDown}
						placeholder='和 Society Zero Universe 一起创建模拟实验吧'
						className='min-h-[44px] max-h-32 resize-none bg-card border-border text-foreground placeholder-muted-foreground focus:border-primary pr-20 pl-3 pt-2'
					/>
					<div className='absolute right-2 bottom-2 flex gap-1'>
						<Button
							variant='ghost'
							size='sm'
							className='h-7 w-7 p-0 text-muted-foreground hover:text-foreground'
						>
							<Paperclip className='w-3 h-3' />
						</Button>
						<Button
							variant='ghost'
							size='sm'
							className='h-7 w-7 p-0 text-muted-foreground hover:text-foreground'
						>
							<Mic className='w-3 h-3' />
						</Button>
					</div>
					{isDragging && (
						<div className='absolute inset-0 bg-primary/10 border-2 border-dashed border-primary rounded-lg flex items-center justify-center'>
							<div className='text-primary font-medium'>
								Drop files here to upload
							</div>
						</div>
					)}
				</div>
				<Button
					onClick={handleSend}
					disabled={!input.trim()}
					className='bg-primary hover:bg-primary/90 text-primary-foreground disabled:opacity-50'
				>
					<Send className='w-4 h-4' />
				</Button>
			</div>

			<div className='mt-2 text-xs text-muted-foreground'>
				Tip: Use Ctrl+↑/↓ for history, Shift+Enter for new line
			</div>
		</div>
	)
}
