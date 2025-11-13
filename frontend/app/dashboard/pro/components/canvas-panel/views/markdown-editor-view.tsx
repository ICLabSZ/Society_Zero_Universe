/** @format */

"use client"

import { useState } from "react"
import { Eye, Edit, Save } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"

interface MarkdownEditorViewProps {
	content?: string
}

export function MarkdownEditorView({ content = "" }: MarkdownEditorViewProps) {
	const [markdown, setMarkdown] = useState(content)
	const [isPreview, setIsPreview] = useState(false)

	return (
		<div className='h-full flex flex-col'>
			<div className='h-10 border-b border-border flex items-center justify-between px-4 bg-card'>
				<span className='text-sm text-foreground'>Markdown Editor</span>
				<div className='flex items-center gap-1'>
					<Button
						variant='ghost'
						size='sm'
						className={`h-7 px-2 ${
							isPreview
								? "text-primary"
								: "text-muted-foreground hover:text-foreground"
						}`}
						onClick={() => setIsPreview(!isPreview)}
					>
						{isPreview ? (
							<Edit className='w-3 h-3' />
						) : (
							<Eye className='w-3 h-3' />
						)}
					</Button>
					<Button
						variant='ghost'
						size='sm'
						className='h-7 px-2 text-muted-foreground hover:text-foreground'
					>
						<Save className='w-3 h-3' />
					</Button>
				</div>
			</div>

			<div className='flex-1 p-4'>
				{isPreview ? (
					<div className='prose prose-neutral dark:prose-invert max-w-none prose-headings:text-foreground prose-p:text-foreground prose-code:text-foreground'>
						<div
							dangerouslySetInnerHTML={{
								__html: markdown.replace(/\n/g, "<br>"),
							}}
						/>
					</div>
				) : (
					<Textarea
						value={markdown}
						onChange={(e) => setMarkdown(e.target.value)}
						className='h-full resize-none bg-background border-border text-foreground leading-relaxed'
						placeholder='# Start writing markdown...'
					/>
				)}
			</div>
		</div>
	)
}
