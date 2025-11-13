/** @format */

"use client"

import type React from "react"

import { useState, useEffect, useRef } from "react"
import { Terminal, Play, Square, RefreshCw } from "lucide-react"
import { useAppState } from "@/hooks/use-app-state"
import {
	getSandboxService,
	type CommandResponse,
	type SandboxStatus,
} from "@/app/dashboard/pro/lib/sandbox-service"
import { Button } from "@/components/ui/button"

export function TerminalView() {
	const [appState] = useAppState()
	const currentProject = appState.projects.find(
		(project) => project.id === appState.currentProjectId
	) ?? null
	const [history, setHistory] = useState([
		"🚀 Society0 Sandbox Terminal",
		"💡 Type commands to interact with your project sandbox",
		"📁 Working directory: /workspace",
		"",
	])
	const [input, setInput] = useState("")
	const [isExecuting, setIsExecuting] = useState(false)
	const [sandboxStatus, setSandboxStatus] = useState<SandboxStatus | null>(
		null
	)
	const terminalEndRef = useRef<HTMLDivElement>(null)
	const inputRef = useRef<HTMLInputElement>(null)

	// 获取沙箱服务
	const sandboxService = currentProject
		? getSandboxService(currentProject.id)
		: null

	// 自动滚动到底部
	const scrollToBottom = () => {
		terminalEndRef.current?.scrollIntoView({ behavior: "smooth" })
	}

	useEffect(() => {
		scrollToBottom()
	}, [history])

	// 检查沙箱状态
	const checkSandboxStatus = async () => {
		if (!sandboxService) return

		try {
			const status = await sandboxService.getStatus()
			setSandboxStatus(status)
		} catch (error) {
			console.error("Failed to check sandbox status:", error)
		}
	}

	useEffect(() => {
		checkSandboxStatus()
		// 定期检查状态
		const interval = setInterval(checkSandboxStatus, 10000) // 每10秒检查一次
		return () => clearInterval(interval)
	}, [sandboxService])

	// 执行命令
	const executeCommand = async (command: string) => {
		if (!sandboxService || !command.trim()) return

		setIsExecuting(true)
		setHistory((prev) => [...prev, `$ ${command}`])

		try {
			const response: CommandResponse =
				await sandboxService.executeCommand(command)

			const outputLines = response.output
				.split("\n")
				.filter((line) => line.trim() !== "")
			const statusIcon = response.success ? "✅" : "❌"

			setHistory((prev) => [
				...prev,
				`${statusIcon} Exit Code: ${response.exit_code}`,
				...outputLines,
				"",
			])
		} catch (error) {
			setHistory((prev) => [
				...prev,
				`❌ Error: ${
					error instanceof Error ? error.message : "Unknown error"
				}`,
				"",
			])
		} finally {
			setIsExecuting(false)
		}
	}

	const handleCommand = async (e: React.KeyboardEvent) => {
		if (e.key === "Enter" && !isExecuting) {
			const command = input.trim()
			if (command) {
				setInput("")
				await executeCommand(command)
			}
		}
	}

	// 创建沙箱
	const createSandbox = async () => {
		if (!sandboxService) return

		setHistory((prev) => [...prev, "🔧 Creating sandbox...", ""])

		try {
			const result = await sandboxService.createSandbox()
			if (result.success) {
				setHistory((prev) => [
					...prev,
					"✅ Sandbox created successfully!",
					"",
				])
				await checkSandboxStatus()
			} else {
				setHistory((prev) => [
					...prev,
					`❌ Failed to create sandbox: ${result.message}`,
					"",
				])
			}
		} catch (error) {
			setHistory((prev) => [
				...prev,
				`❌ Error creating sandbox: ${error}`,
				"",
			])
		}
	}

	return (
		<div className='h-full flex flex-col bg-[#1A1A1A]'>
			{/* 终端头部 */}
			<div className='h-12 border-b border-[#333] flex items-center justify-between px-4 bg-[#252525]'>
				<div className='flex items-center'>
					<Terminal className='w-4 h-4 text-[#10B981] mr-2' />
					<span className='text-sm text-[#E0E0E0]'>
						Sandbox Terminal
					</span>
					{sandboxStatus && (
						<span
							className={`ml-3 px-2 py-1 rounded text-xs ${
								sandboxStatus.is_running
									? "bg-green-900 text-green-300"
									: "bg-red-900 text-red-300"
							}`}
						>
							{sandboxStatus.is_running
								? "🟢 Running"
								: "🔴 Stopped"}
						</span>
					)}
				</div>

				<div className='flex items-center gap-2'>
					<Button
						size='sm'
						variant='outline'
						onClick={checkSandboxStatus}
						className='h-7 px-2 text-xs'
					>
						<RefreshCw className='w-3 h-3' />
					</Button>

					{!sandboxStatus?.is_running && (
						<Button
							size='sm'
							onClick={createSandbox}
							className='h-7 px-2 text-xs bg-green-600 hover:bg-green-700'
						>
							<Play className='w-3 h-3 mr-1' />
							Start
						</Button>
					)}
				</div>
			</div>

			{/* 终端内容 */}
			<div className='flex-1 p-4 font-mono text-sm overflow-y-auto'>
				{history.map((line, index) => (
					<div
						key={index}
						className='text-[#E0E0E0] leading-relaxed whitespace-pre-wrap'
					>
						{line}
					</div>
				))}

				{/* 命令输入行 */}
				<div className='flex items-center mt-2'>
					<span className='text-[#10B981] mr-2'>$</span>
					<input
						ref={inputRef}
						type='text'
						value={input}
						onChange={(e) => setInput(e.target.value)}
						onKeyDown={handleCommand}
						disabled={isExecuting || !sandboxStatus?.is_running}
						className='flex-1 bg-transparent text-[#E0E0E0] outline-none disabled:opacity-50'
						placeholder={
							!sandboxStatus?.is_running
								? "Sandbox not running..."
								: isExecuting
								? "Executing..."
								: "Enter command..."
						}
					/>
					{isExecuting && (
						<div className='ml-2 text-yellow-400'>
							<RefreshCw className='w-4 h-4 animate-spin' />
						</div>
					)}
				</div>

				{/* 自动滚动锚点 */}
				<div ref={terminalEndRef} />
			</div>
		</div>
	)
}
