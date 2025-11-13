/** @format */

import type { AgentInstance, AgentSet, AgentType } from "@/types/agents"

function buildMockSet(
	version: AgentSet["version"],
	metadata: AgentSet["metadata"],
	types: AgentType[],
	agents: AgentInstance[],
): AgentSet {
	return {
		version,
		metadata,
		counts: {
			types: types.length,
			agents: agents.length,
		},
		types_page: {
			page: 0,
			page_size: types.length,
			has_more: false,
			items: types,
		},
		agents_page: {
			page: 0,
			page_size: agents.length,
			has_more: false,
			items: agents,
		},
		types,
		agents,
	}
}

export const mockAgentSets: AgentSet[] = [
	buildMockSet(
		{
			id: "participants_v1",
			name: "普通参与者配置 v1",
			description: "用于模拟普通社交媒体用户的智能体配置",
			created_at: "2024-10-02T10:00:00Z",
			updated_at: "2024-10-02T15:30:00Z",
		},
		{
			tags: ["social_media", "misinformation_study"],
		},
		[
			{
				id: "conspiracy_theorist",
				name: "阴谋论者",
				archetype: "llm",
				persona:
					"你是一个坚定且偏执的阴谋论者，对主流媒体和政府充满了不信任。你相信自己掌握了别人所不知道的'真相'，并有强烈的使命感去'唤醒'他人。",
				state_schema: {
					type: "object",
					properties: {
						digital_trust: {
							type: "number",
							description: "对数字信息的信任程度",
							minimum: 0,
							maximum: 1,
						},
						influence_score: {
							type: "number",
							description: "影响力分数",
							minimum: 0,
							maximum: 1,
						},
					},
					required: ["digital_trust", "influence_score"],
				},
			},
			{
				id: "social_user",
				name: "普通用户",
				archetype: "llm",
				persona: "你是一位普通的社交媒体用户，关注日常生活和社交互动。",
				state_schema: {
					type: "object",
					properties: {
						digital_trust: {
							type: "number",
							description: "对数字信息的信任程度",
							minimum: 0,
							maximum: 1,
						},
						age: {
							type: "integer",
							description: "年龄",
							minimum: 18,
							maximum: 80,
						},
					},
					required: ["digital_trust"],
				},
			},
		],
		[
			{
				id: "source_of_lies",
				type: "conspiracy_theorist",
				persona:
					"你专注于传播关于'非法移民猎食宠物'的'内幕消息'，并认为这是揭露一个巨大阴谋的关键一步。",
				state: {
					digital_trust: 0.2,
					influence_score: 0.9,
				},
			},
			{
				id: "user_1",
				type: "social_user",
				persona: "你是一位严谨的大学教授，主攻社会学，善于辨别谣言。",
				state: {
					digital_trust: 0.8,
					age: 45,
				},
			},
		],
	),
	buildMockSet(
		{
			id: "participants_v2",
			name: "普通参与者配置 v2",
			description: "增强版的社交媒体用户配置",
			created_at: "2024-10-03T10:00:00Z",
			updated_at: "2024-10-03T12:00:00Z",
		},
		{
			tags: ["social_media", "enhanced"],
		},
		[
			{
				id: "influencer",
				name: "影响者",
				archetype: "llm",
				persona: "你是一位有影响力的社交媒体博主，拥有大量粉丝。",
				state_schema: {
					type: "object",
					properties: {
						follower_count: {
							type: "integer",
							description: "粉丝数量",
							minimum: 1000,
							maximum: 1000000,
						},
						engagement_rate: {
							type: "number",
							description: "互动率",
							minimum: 0,
							maximum: 1,
						},
					},
					required: ["follower_count", "engagement_rate"],
				},
			},
		],
		[
			{
				id: "influencer_1",
				type: "influencer",
				persona: "你是一位科技领域的知名博主，专注于AI和新技术。",
				state: {
					follower_count: 50000,
					engagement_rate: 0.15,
				},
			},
		],
	),
]
