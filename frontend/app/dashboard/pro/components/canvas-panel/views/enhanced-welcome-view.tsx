/** @format */

"use client"

import { useState } from "react"
import {
	Plus,
	FileText,
	Clock,
	Zap,
	BarChart3,
	Settings,
	Edit3,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

interface Widget {
	id: string
	type: "recent-files" | "todos" | "quick-actions" | "performance"
	title: string
	position: { x: number; y: number }
	size: { width: number; height: number }
}

export function EnhancedWelcomeView() {
	const [isEditMode, setIsEditMode] = useState(false)
	const [widgets, setWidgets] = useState<Widget[]>([
		{
			id: "1",
			type: "recent-files",
			title: "Recent Files",
			position: { x: 0, y: 0 },
			size: { width: 300, height: 200 },
		},
		{
			id: "2",
			type: "quick-actions",
			title: "Quick Actions",
			position: { x: 320, y: 0 },
			size: { width: 280, height: 200 },
		},
		{
			id: "3",
			type: "todos",
			title: "Project Todos",
			position: { x: 0, y: 220 },
			size: { width: 300, height: 180 },
		},
	])

	const recentFiles = [
		{
			name: "LoginForm.tsx",
			path: "src/components/LoginForm.tsx",
			modified: "2 hours ago",
		},
		{
			name: "index.tsx",
			path: "src/pages/index.tsx",
			modified: "1 day ago",
		},
		{ name: "README.md", path: "README.md", modified: "3 days ago" },
	]

	const todos = [
		{ id: 1, text: "Add form validation", completed: false },
		{ id: 2, text: "Write unit tests", completed: false },
		{ id: 3, text: "Update documentation", completed: true },
	]

	const quickActions = [
		{
			icon: <Plus className='w-4 h-4' />,
			label: "New Component",
			action: "/create_component",
		},
		{
			icon: <Zap className='w-4 h-4' />,
			label: "Run Tests",
			action: "/run_tests",
		},
		{
			icon: <BarChart3 className='w-4 h-4' />,
			label: "Analyze Code",
			action: "/analyze_code",
		},
	]

	const renderWidget = (widget: Widget) => {
		const commonProps = {
			className: `absolute backdrop-blur-md bg-card/80 border border-border/50 rounded-lg shadow-xl transition-all duration-200 hover:shadow-2xl hover:border-primary/30`,
			style: {
				left: widget.position.x,
				top: widget.position.y,
				width: widget.size.width,
				height: widget.size.height,
			},
		}

		switch (widget.type) {
			case "recent-files":
				return (
					<Card
						key={widget.id}
						{...commonProps}
					>
						<CardHeader className='pb-3'>
							<CardTitle className='text-sm flex items-center gap-2'>
								<FileText className='w-4 h-4 text-primary' />
								{widget.title}
							</CardTitle>
						</CardHeader>
						<CardContent className='space-y-2'>
							{recentFiles.map((file, index) => (
								<div
									key={index}
									className='flex items-center justify-between p-2 rounded hover:bg-accent/50 cursor-pointer transition-colors'
								>
									<div>
										<div className='text-sm text-foreground font-mono'>
											{file.name}
										</div>
										<div className='text-xs text-muted-foreground'>
											{file.path}
										</div>
									</div>
									<div className='text-xs text-muted-foreground'>
										{file.modified}
									</div>
								</div>
							))}
						</CardContent>
					</Card>
				)

			case "quick-actions":
				return (
					<Card
						key={widget.id}
						{...commonProps}
					>
						<CardHeader className='pb-3'>
							<CardTitle className='text-sm flex items-center gap-2'>
								<Zap className='w-4 h-4 text-green-600 dark:text-green-400' />
								{widget.title}
							</CardTitle>
						</CardHeader>
						<CardContent className='grid grid-cols-1 gap-2'>
							{quickActions.map((action, index) => (
								<Button
									key={index}
									variant='ghost'
									className='justify-start h-auto p-3 text-left hover:bg-accent/50 transition-all duration-200 hover:scale-105'
								>
									<div className='flex items-center gap-3'>
										<div className='p-2 bg-primary/20 rounded-lg'>
											{action.icon}
										</div>
										<span className='text-sm'>
											{action.label}
										</span>
									</div>
								</Button>
							))}
						</CardContent>
					</Card>
				)

			case "todos":
				return (
					<Card
						key={widget.id}
						{...commonProps}
					>
						<CardHeader className='pb-3'>
							<CardTitle className='text-sm flex items-center gap-2'>
								<Clock className='w-4 h-4 text-yellow-600 dark:text-yellow-400' />
								{widget.title}
							</CardTitle>
						</CardHeader>
						<CardContent className='space-y-2'>
							{todos.map((todo) => (
								<div
									key={todo.id}
									className='flex items-center gap-2 p-2 rounded hover:bg-accent/50 transition-colors'
								>
									<input
										type='checkbox'
										checked={todo.completed}
										className='rounded border-border bg-card text-primary'
										readOnly
									/>
									<span
										className={`text-sm ${
											todo.completed
												? "line-through text-muted-foreground"
												: "text-foreground"
										}`}
									>
										{todo.text}
									</span>
								</div>
							))}
						</CardContent>
					</Card>
				)

			default:
				return null
		}
	}

	return (
		<div className='h-full relative bg-gradient-to-br from-background via-background to-muted/20'>
			{/* Header */}
			<div className='absolute top-4 left-4 right-4 flex items-center justify-between z-10'>
				<div>
					<h1 className='text-2xl font-bold text-foreground mb-1'>
						Welcome to Your Workspace
					</h1>
					<p className='text-muted-foreground'>
						Your personalized dashboard for AI-powered development
					</p>
				</div>
				<Button
					variant='ghost'
					size='sm'
					onClick={() => setIsEditMode(!isEditMode)}
					className={`transition-all duration-200 ${
						isEditMode
							? "bg-primary/20 text-primary border border-primary/30"
							: "text-muted-foreground hover:text-foreground"
					}`}
				>
					<Edit3 className='w-4 h-4 mr-2' />
					{isEditMode ? "Done" : "Customize"}
				</Button>
			</div>

			{/* Widgets Container */}
			<div className='absolute inset-0 pt-20 p-4'>
				<div className='relative w-full h-full'>
					{widgets.map(renderWidget)}

					{isEditMode && (
						<div className='absolute bottom-4 left-4 right-4'>
							<Card className='bg-card/95 backdrop-blur-md border border-border/50'>
								<CardContent className='p-4'>
									<div className='flex items-center gap-2 text-sm text-muted-foreground'>
										<Settings className='w-4 h-4' />
										<span>
											Drag widgets to reposition them.
											Click "Done" when finished.
										</span>
									</div>
								</CardContent>
							</Card>
						</div>
					)}
				</div>
			</div>

			{/* Ambient Background Effects */}
			<div className='absolute inset-0 pointer-events-none'>
				<div className='absolute top-1/4 left-1/4 w-64 h-64 bg-primary/5 rounded-full blur-3xl'></div>
				<div className='absolute bottom-1/4 right-1/4 w-64 h-64 bg-green-500/5 rounded-full blur-3xl'></div>
			</div>
		</div>
	)
}
