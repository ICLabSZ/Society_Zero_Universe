/** @format */

import type { NetworkNode, NetworkLink, VisualizerProps } from "../types"

export interface RoundRobinNode extends NetworkNode {
	// RoundRobin特有属性
	status?: 'active' | 'waiting' | 'completed'
	currentPartner?: string | null
	messageCount?: number
	round?: number
	groupId?: number
}

export interface PairingLink extends NetworkLink {
	// 配对关系特有属性
	type: 'current' | 'completed' | 'historical'
	round?: number
	messageCount?: number
	isActive?: boolean
}

export interface RoundInfo {
	currentRound: number
	totalRounds: number
	pairingSchedule: Array<Array<[string, string]>>
	roundActivePairs: Record<number, Array<[string, string]>>
	messageCounts: Record<string, number>
	startTime?: string
}

export interface RoundCardProps {
	round: number
	pairs: Array<[string, string]>
	isActive: boolean
	isCompleted: boolean
	messageCounts: Record<string, number>
	activePairs?: Array<[string, string]>
	onClick?: () => void
}

export interface PairStatusProps {
	agent1: string
	agent2: string
	messageCount?: number
	isActive?: boolean
}

export interface RoundRobinLayoutOptions {
	centerMode?: 'round-based' | 'circular'
	pairSeparation?: number
	roundInfo?: RoundInfo
}

// 扩展原有的VisualizerProps
export interface RoundRobinVisualizerProps extends VisualizerProps {
	roundInfo?: RoundInfo
	viewMode?: 'pairing' | 'timeline' | 'messages'
	onViewModeChange?: (mode: 'pairing' | 'timeline' | 'messages') => void
}
