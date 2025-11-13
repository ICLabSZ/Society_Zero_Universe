/** @format */

"use client"

import { Settings, MessageSquare } from "lucide-react"
import { Button } from "@/components/ui/button"

export function Header() {
	return (
		<div className='h-12 border-b border-border flex items-center justify-between px-4 bg-card'>
			<div className='flex items-center gap-2'>
				<MessageSquare className='w-5 h-5 text-primary' />
				<h1 className='text-lg font-medium'>AI Assistant</h1>
			</div>
			<Button
				variant='ghost'
				size='sm'
				className='text-foreground hover:bg-accent'
			>
				<Settings className='w-4 h-4' />
			</Button>
		</div>
	)
}
