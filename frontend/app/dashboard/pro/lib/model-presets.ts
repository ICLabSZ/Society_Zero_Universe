/** @format */

export interface ModelPreset {
	id: string
	name: string
	provider: string
	icon: string
}

export const DEFAULT_MODEL_PRESETS: ModelPreset[] = [
	{
		id: "deepseek-v3.1",
		name: "Deepseek-V3.1",
		provider: "Deepseek",
		icon: "🐋",
	},
	{
		id: "gpt-4",
		name: "GPT-4",
		provider: "OpenAI",
		icon: "🧠",
	},
	{
		id: "claude-3",
		name: "Claude 3",
		provider: "Anthropic",
		icon: "🎭",
	},
	{
		id: "llama-3",
		name: "Llama 3",
		provider: "Meta",
		icon: "🦙",
	},
]
