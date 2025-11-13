/**
 * Chunk 协议的前端类型定义，与后端 libs.agent 保持一致。
 * @format
 */

export type ChunkType =
	| "text"
	| "tool"
	| "error"
	| "payload"
	| "plugin"
	| "system"
	| "ui_event"

export interface BaseChunk {
	type: ChunkType
	finish: boolean
	timestamp: number
}

export interface TextChunk extends BaseChunk {
	type: "text"
	content: string
}

export type ToolChunkStage = "request" | "stream" | "result"

export interface ToolChunk extends BaseChunk {
	type: "tool"
	tool: string
	stage: ToolChunkStage
	arguments: Record<string, unknown>
	stream_key?: string | null
	stream_delta?: string | null
	content?: string | null
	result?: unknown
	error?: string | null
	request_id?: string | null
	is_stream_argument?: boolean
	hint?: string
}

export interface ErrorChunk extends BaseChunk {
	type: "error"
	message?: string
	error?: string
	error_type?: string
}

export interface PayloadChunk extends BaseChunk {
	type: "payload"
	name: string
	payload: Record<string, unknown>
}

export interface PluginChunk extends BaseChunk {
	type: "plugin"
	channel: string
	content: unknown
	metadata: Record<string, unknown>
}

export interface SystemChunk extends BaseChunk {
	type: "system"
	content: string
	metadata: Record<string, unknown>
}

export interface UiEventChunk extends BaseChunk {
	type: "ui_event"
	name: string
	payload: Record<string, unknown>
	metadata?: Record<string, unknown>
}

export type AppChunk =
	| TextChunk
	| ToolChunk
	| ErrorChunk
	| PayloadChunk
	| PluginChunk
	| SystemChunk
	| UiEventChunk

export interface TurnUserInput {
	content: string
	original_content?: string
	attachments?: UserAttachment[]
	llm_prompt?: string
}

export type TurnStatus = "completed" | "in_progress" | "interrupted_by_user" | "error"

export interface TurnRecord {
	turn_id: string | number
	timestamp?: number
	user_input: TurnUserInput & {
		timestamp?: number
	}
	turn?: {
		instruction?: string
		responses?: Array<Record<string, unknown>>
		metadata?: Record<string, unknown>
		status?: TurnStatus
	}
	chunks: AppChunk[]
	status?: TurnStatus
}

export type StreamConversationCreated = {
	type: "conversation_created"
	conversation_id: string
	project_id: string
}

export type StreamEndMessage = {
	type: "end"
}

export type StreamMessage =
	| AppChunk
	| StreamConversationCreated
	| StreamEndMessage
	| {
			type: "error"
			error: string
			message?: string
		}

export function isChunkMessage(data: unknown): data is AppChunk {
	if (!data || typeof data !== "object") return false
	const type = (data as { type?: string }).type
	if (typeof type !== "string") {
		return false
	}
	return type !== "conversation_created" && type !== "end"
}

export type UserAttachment =
	| {
			type: "file"
			filename: string
			path: string
			original_name?: string
			size?: number
			md5?: string
			uploaded_at?: string
	  }
	| {
			type: "quote"
			label: string
			path: string
	  }
