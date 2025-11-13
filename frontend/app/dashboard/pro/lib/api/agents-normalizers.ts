/** @format */

import type {
	AgentSet,
	AgentSetDetail,
	AgentSetSummary,
	AgentType,
	AgentInstance,
	AgentReasoningStage,
} from "@/app/dashboard/pro/types/agents"

function isRecord(value: unknown): value is Record<string, any> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

export const normalizeAgentSetSummary = (value: unknown): AgentSetSummary | null => {
	if (!isRecord(value)) {
		return null
	}
	return {
		id: String(value.id ?? ""),
		name: String(value.name ?? ""),
		description: String(value.description ?? ""),
		tags: Array.isArray(value.tags) ? value.tags.map((tag) => String(tag)) : [],
		num_types: Number(value.num_types ?? 0),
		num_agents: Number(value.num_agents ?? 0),
		updated_at: String(value.updated_at ?? ""),
	}
}

const normalizeReasoningStages = (value: unknown): AgentReasoningStage[] | undefined => {
	if (!Array.isArray(value)) {
		return undefined
	}

	const normalized = value
		.map((item): AgentReasoningStage | null => {
			if (typeof item === "string") {
				const trimmed = item.trim()
				return trimmed.length > 0
					? { name: trimmed, desc: "" }
					: null
			}

			if (!isRecord(item)) {
				return null
			}

			const rawName = item.name
			if (typeof rawName !== "string") {
				return null
			}

			const name = rawName.trim()
			if (!name) {
				return null
			}

			const desc =
				typeof item.desc === "string" ? item.desc : undefined

			const stage: ReasoningStage = { name }
			if (desc !== undefined) {
				stage.desc = desc
			}

			for (const [key, val] of Object.entries(item)) {
				if (key === "name" || key === "desc") {
					continue
				}
				stage[key] = val
			}
			return stage
		})
		.filter((item): item is AgentReasoningStage => item !== null)

	return normalized.length > 0 ? normalized : []
}

const normalizeAgentType = (value: unknown): AgentType | null => {
	if (!isRecord(value)) {
		return null
	}

	// 整合UI分支的default_state处理
	const defaultState = isRecord(value.default_state)
		? { ...value.default_state }
		: undefined

	// 使用HEAD分支的reasoning_stages处理逻辑（更健壮）
	const reasoningStages = normalizeReasoningStages(value.reasoning_stages)

	const normalized: AgentType = {
		id: String(value.id ?? ""),
		name: String(value.name ?? ""),
		archetype: value.archetype === "rule" ? "rule" : "llm",
		persona: String(value.persona ?? ""),
		state_schema: isRecord(value.state_schema)
			? {
				type: "object",
				properties: (value.state_schema.properties as Record<string, any>) ?? {},
				required: Array.isArray(value.state_schema.required)
					? value.state_schema.required.map((item: unknown) => String(item))
					: [],
			}
			: { type: "object", properties: {} },
		default_state: defaultState,
	}

	if (
		typeof value.model === "string" &&
		value.model.trim().length > 0
	) {
		normalized.model = value.model.trim()
	}

	if (reasoningStages !== undefined) {
		normalized.reasoning_stages = reasoningStages
	}

	return normalized
}

const normalizeAgentInstance = (value: unknown): AgentInstance | null => {
	if (!isRecord(value)) {
		return null
	}

	const normalized: AgentInstance = {
		id: String(value.id ?? ""),
		type: String(value.type ?? ""),
	}

	if (typeof value.persona === "string") {
		normalized.persona = value.persona
	} else if (value.persona != null) {
		normalized.persona = String(value.persona)
	}

	if (isRecord(value.state)) {
		normalized.state = value.state
	}

	if (
		typeof value.model === "string" &&
		value.model.trim().length > 0
	) {
		normalized.model = value.model.trim()
	}

	return normalized
}

export const normalizeAgentSetDetail = (value: unknown): AgentSetDetail | null => {
	if (!isRecord(value)) {
		return null
	}
	const version = isRecord(value.version) ? value.version : {}
	const metadata = isRecord(value.metadata) ? value.metadata : {}
	const counts = isRecord(value.counts) ? value.counts : {}
	return {
		version: {
			id: String(version.id ?? ""),
			name: String(version.name ?? ""),
			description: String(version.description ?? ""),
			created_at: String(version.created_at ?? ""),
			updated_at: String(version.updated_at ?? ""),
		},
		metadata: {
			tags: Array.isArray(metadata.tags) ? metadata.tags.map((tag) => String(tag)) : [],
		},
		counts: {
			types: Number(counts.types ?? 0),
			agents: Number(counts.agents ?? 0),
		},
		types_page: normalizePage(value.types_page, normalizeAgentType),
		agents_page: normalizePage(value.agents_page, normalizeAgentInstance),
	}
}

const normalizePage = <T>(
	value: unknown,
	normalizer: (item: unknown) => T | null,
): {
	page: number
	page_size: number
	has_more: boolean
	next_page?: number | null
	items: T[]
} => {
	if (!isRecord(value)) {
		return {
			page: 0,
			page_size: 0,
			has_more: false,
			next_page: null,
			items: [],
		}
	}
	const rawItems = Array.isArray(value.items) ? value.items : []
	return {
		page: Number(value.page ?? 0),
		page_size: Number(value.page_size ?? 0),
		has_more: Boolean(value.has_more),
		next_page: typeof value.next_page === "number" ? (value.next_page as number) : null,
		items: rawItems
			.map((item) => normalizer(item))
			.filter((item): item is T => item !== null),
	}
}

export const normalizeAgentSet = (payload: unknown): AgentSet | null => {
	const detail = normalizeAgentSetDetail(payload)
	if (!detail) {
		return null
	}
	return {
		...detail,
		types: detail.types_page.items,
		agents: detail.agents_page.items,
	}
}
