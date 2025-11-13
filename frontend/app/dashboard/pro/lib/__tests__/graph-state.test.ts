/** @format */

/**
 * 图状态转换逻辑测试工具
 *
 * 用于验证 snapshot → graph 和 events → graph updates 的转换逻辑
 */

import { graphReducer, initialGraphState, type GraphState } from "@/lib/graph-state"

// 模拟 snapshot 数据
const mockSnapshot = {
	environment_data: {
		snapshot: {
			graph: {
				nodes: ["agent_1", "agent_2", "agent_3"],
				edges: [
					["agent_1", "agent_2"],
					["agent_2", "agent_3"],
				] as [string, string][],
			},
		},
	},
}

// 模拟 follow 事件
const mockFollowEvents = [
	{
		event_type: "follow",
		source: "agent_3",
		data: { target: "agent_1" },
	},
	{
		event_type: "follow",
		source: "agent_1",
		data: { target: "agent_3" },
	},
]

// 模拟 unfollow 事件
const mockUnfollowEvent = {
	event_type: "unfollow",
	source: "agent_1",
	data: { target: "agent_2" },
}

/**
 * 测试初始化
 */
function testInitFromSnapshot() {
	console.log("🧪 Test 1: Initialize from snapshot")

	const state = graphReducer(initialGraphState, {
		type: "INIT_FROM_SNAPSHOT",
		payload: mockSnapshot.environment_data.snapshot.graph,
	})

	console.log("  Nodes:", state.nodes.length, "expected: 3")
	console.log("  Links:", state.links.length, "expected: 2")
	console.assert(state.nodes.length === 3, "❌ Node count mismatch")
	console.assert(state.links.length === 2, "❌ Link count mismatch")

	console.log("  ✅ Snapshot initialization passed\n")
	return state
}

/**
 * 测试增量添加边
 */
function testAddEdge(initialState: GraphState) {
	console.log("🧪 Test 2: Add edges incrementally")

	let state = initialState

	// 添加第一条边
	state = graphReducer(state, {
		type: "ADD_EDGE",
		payload: {
			source: mockFollowEvents[0].source,
			target: mockFollowEvents[0].data.target,
		},
	})

	console.log("  After first follow: Links =", state.links.length, "expected: 3")
	console.assert(state.links.length === 3, "❌ Link count after first follow")

	// 添加第二条边
	state = graphReducer(state, {
		type: "ADD_EDGE",
		payload: {
			source: mockFollowEvents[1].source,
			target: mockFollowEvents[1].data.target,
		},
	})

	console.log("  After second follow: Links =", state.links.length, "expected: 4")
	console.assert(state.links.length === 4, "❌ Link count after second follow")

	// 尝试添加重复边
	state = graphReducer(state, {
		type: "ADD_EDGE",
		payload: {
			source: mockFollowEvents[0].source,
			target: mockFollowEvents[0].data.target,
		},
	})

	console.log(
		"  After duplicate follow: Links =",
		state.links.length,
		"expected: 4 (no change)"
	)
	console.assert(
		state.links.length === 4,
		"❌ Duplicate edge should be ignored"
	)

	console.log("  ✅ Add edge tests passed\n")
	return state
}

/**
 * 测试移除边
 */
function testRemoveEdge(initialState: GraphState) {
	console.log("🧪 Test 3: Remove edge")

	const state = graphReducer(initialState, {
		type: "REMOVE_EDGE",
		payload: {
			source: mockUnfollowEvent.source,
			target: mockUnfollowEvent.data.target,
		},
	})

	console.log("  After unfollow: Links =", state.links.length, "expected: 3")
	console.assert(state.links.length === 3, "❌ Link count after unfollow")

	// 验证正确的边被移除了
	const hasRemovedEdge = state.links.some(
		(link) =>
			link.source === mockUnfollowEvent.source &&
			link.target === mockUnfollowEvent.data.target
	)

	console.assert(!hasRemovedEdge, "❌ Edge should be removed")

	console.log("  ✅ Remove edge test passed\n")
	return state
}

/**
 * 性能测试：大规模图
 */
function testPerformance() {
	console.log("🧪 Test 4: Performance test with 10,000 nodes")

	const nodeCount = 10000
	const nodes = Array.from({ length: nodeCount }, (_, i) => `node_${i}`)

	// 生成随机边（每个节点平均连接 5 个其他节点）
	const edges: [string, string][] = []
	for (let i = 0; i < nodeCount; i++) {
		const connections = 5
		for (let j = 0; j < connections; j++) {
			const target = Math.floor(Math.random() * nodeCount)
			if (target !== i) {
				edges.push([nodes[i], nodes[target]])
			}
		}
	}

	const startTime = performance.now()

	let state = graphReducer(initialGraphState, {
		type: "INIT_FROM_SNAPSHOT",
		payload: { nodes, edges },
	})

	const initTime = performance.now() - startTime

	console.log(`  Initialization time: ${initTime.toFixed(2)}ms`)
	console.log(`  Nodes created: ${state.nodes.length}`)
	console.log(`  Links created: ${state.links.length}`)

	// 测试增量更新性能
	const addStartTime = performance.now()

	for (let i = 0; i < 100; i++) {
		const source = nodes[Math.floor(Math.random() * nodeCount)]
		const target = nodes[Math.floor(Math.random() * nodeCount)]

		state = graphReducer(state, {
			type: "ADD_EDGE",
			payload: { source, target },
		})
	}

	const addTime = performance.now() - addStartTime

	console.log(`  100 incremental updates time: ${addTime.toFixed(2)}ms`)
	console.log(`  Average per update: ${(addTime / 100).toFixed(2)}ms`)

	console.log("  ✅ Performance test passed\n")
}

/**
 * 运行所有测试
 */
export function runGraphStateTests() {
	console.log("🚀 Starting graph state tests...\n")

	try {
		const state1 = testInitFromSnapshot()
		const state2 = testAddEdge(state1)
		testRemoveEdge(state2)
		testPerformance()

		console.log("✅ All tests passed!")
		return true
	} catch (error) {
		console.error("❌ Tests failed:", error)
		return false
	}
}

// 如果直接运行此文件（在 Node 环境）
if (typeof window === "undefined" && require.main === module) {
	runGraphStateTests()
}
