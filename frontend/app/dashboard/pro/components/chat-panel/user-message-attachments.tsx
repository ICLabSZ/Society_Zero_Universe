/** @format */

import { memo } from "react"
import { File, Quote } from "lucide-react"
import type { UserAttachment } from "@/app/dashboard/pro/lib/chunk-types"

interface UserMessageAttachmentsProps {
	attachments: UserAttachment[]
}

const formatFileSize = (size?: number): string => {
	if (size === undefined || size === null) {
		return "--"
	}
	if (size === 0) {
		return "0 B"
	}
	const units = ["B", "KB", "MB", "GB", "TB"]
	const idx = Math.min(Math.floor(Math.log(size) / Math.log(1024)), units.length - 1)
	const scaled = size / Math.pow(1024, idx)
	return `${scaled >= 10 ? scaled.toFixed(0) : scaled.toFixed(1)} ${units[idx]}`
}

const getAttachmentDisplay = (attachment: UserAttachment): { label: string; description?: string } => {
	if (attachment.type === "file") {
		const label = attachment.original_name || attachment.filename
		const sizeLabel = formatFileSize(attachment.size)
		return {
			label,
			description: sizeLabel,
		}
	}
	return {
		label: attachment.label,
		description: attachment.path,
	}
}

export const UserMessageAttachments = memo(function UserMessageAttachments({
	attachments,
}: UserMessageAttachmentsProps) {
	if (!attachments.length) {
		return null
	}

	return (
		<div className="flex flex-wrap gap-2 mb-2" data-testid="user-attachments">
			{attachments.map((attachment, index) => {
				const { label, description } = getAttachmentDisplay(attachment)
				const key = `${attachment.type}-${attachment.path}-${index}`
				return (
					<button
						type="button"
						key={key}
						onClick={() => {}}
						className="flex items-center gap-2 rounded-md border border-muted bg-muted/20 px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted/40"
						title={attachment.type === "file" ? attachment.path : description}
					>
						{attachment.type === "file" ? (
							<File className="h-3 w-3 text-primary" />
						) : (
							<Quote className="h-3 w-3 text-primary" />
						)}
						<span className="truncate font-medium max-w-[160px]">{label}</span>
						{attachment.type === "file" && description ? (
							<span className="text-muted-foreground">({description})</span>
						) : null}
					</button>
				)
			})}
		</div>
	)
})

