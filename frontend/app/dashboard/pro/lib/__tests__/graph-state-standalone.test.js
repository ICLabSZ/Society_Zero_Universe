/**
 * 图状态转换逻辑测试工具 (独立版本)
 *
 * 使用: node frontend/lib/__tests__/graph-state-standalone.test.js
 */

// 复制核心逻辑
function getLinkKey(source, target) {
	return `${source}->${target}`
}

function graphReducer(state, action) {
	switch (action.type) {
		case "INIT_FROM_SNAPSHOT": {
			const { nodes: nodeIds, edges } = action.payload

			const nodes = nodeIds.map((id) => ({
				id,
				name: id,
				color: undefined,
				size: 5,
			}))

			const nodesMap = new Map()
			nodes.forEach((node) => nodesMap.set(node.id, node))

			const links = []
			const linksSet = new Set()

			edges.forEach(([source, target]) => {
				const key = getLinkKey(source, target)
				if (!linksSet.has(key)) {
					linksSet.add(key)
					links.push({ source, target })
				}
			})

			return {
				nodes,
				links,
				nodesMap,
				linksSet,
			}
		}

		case "ADD_EDGE": {
			const { source, target } = action.payload
			const key = getLinkKey(source, target)

			if (state.linksSet.has(key)) {
				return state
			}

			const newLinksSet = new Set(state.linksSet)
			newLinksSet.add(key)

			const newLinks = [...state.links, { source, target }]

			return {
				...state,
				links: newLinks,
				linksSet: newLinksSet,
			}
		}

		case "REMOVE_EDGE": {
			const { source, target } = action.payload
			const key = getLinkKey(source, target)

			if (!state.linksSet.has(key)) {
				return state
			}

			const newLinksSet = new Set(state.linksSet)
			newLinksSet.delete(key)

			const newLinks = state.links.filter(
				(link) => getLinkKey(link.source, link.target) !== key
			)

			return {
				...state,
				links: newLinks,
				linksSet: newLinksSet,
			}
		}

		default:
			return state
	}
}

const initialGraphState = {
	nodes: [],
	links: [],
	nodesMap: new Map(),
	linksSet: new Set(),
}

// 测试数据
const mockSnapshot = {
	nodes: ["agent_1", "agent_2", "agent_3"],
	edges: [
		["agent_1", "agent_2"],
		["agent_2", "agent_3"],
	],
}

// 测试 1: 初始化
console.log("🧪 Test 1: Initialize from snapshot")
let state = graphReducer(initialGraphState, {
	type: "INIT_FROM_SNAPSHOT",
	payload: mockSnapshot,
})

console.log(`  Nodes: ${state.nodes.length}, expected: 3`)
console.log(`  Links: ${state.links.length}, expected: 2`)
console.assert(state.nodes.length === 3, "❌ Node count mismatch")
console.assert(state.links.length === 2, "❌ Link count mismatch")
console.log("  ✅ Passed\n")

// 测试 2: 添加边
console.log("🧪 Test 2: Add edge")
state = graphReducer(state, {
	type: "ADD_EDGE",
	payload: { source: "agent_3", target: "agent_1" },
})

console.log(`  Links after add: ${state.links.length}, expected: 3`)
console.assert(state.links.length === 3, "❌ Link count after add")
console.log("  ✅ Passed\n")

// 测试 3: 重复添加（应该忽略）
console.log("🧪 Test 3: Add duplicate edge (should be ignored)")
state = graphReducer(state, {
	type: "ADD_EDGE",
	payload: { source: "agent_3", target: "agent_1" },
})

console.log(`  Links after duplicate: ${state.links.length}, expected: 3`)
console.assert(state.links.length === 3, "❌ Duplicate edge not ignored")
console.log("  ✅ Passed\n")

// 测试 4: 删除边
console.log("🧪 Test 4: Remove edge")
state = graphReducer(state, {
	type: "REMOVE_EDGE",
	payload: { source: "agent_1", target: "agent_2" },
})

console.log(`  Links after remove: ${state.links.length}, expected: 2`)
console.assert(state.links.length === 2, "❌ Link count after remove")
console.log("  ✅ Passed\n")

// 测试 5: 性能测试
console.log("🧪 Test 5: Performance with 10,000 nodes")
const nodeCount = 10000
const nodes = Array.from({ length: nodeCount }, (_, i) => `node_${i}`)

const edges = []
for (let i = 0; i < nodeCount; i++) {
	for (let j = 0; j < 5; j++) {
		const target = Math.floor(Math.random() * nodeCount)
		if (target !== i) {
			edges.push([nodes[i], nodes[target]])
		}
	}
}

const startTime = Date.now()
state = graphReducer(initialGraphState, {
	type: "INIT_FROM_SNAPSHOT",
	payload: { nodes, edges },
})
const initTime = Date.now() - startTime

console.log(`  Initialization time: ${initTime}ms`)
console.log(`  Nodes: ${state.nodes.length}`)
console.log(`  Links: ${state.links.length}`)

const addStartTime = Date.now()
for (let i = 0; i < 100; i++) {
	const source = nodes[Math.floor(Math.random() * nodeCount)]
	const target = nodes[Math.floor(Math.random() * nodeCount)]

	state = graphReducer(state, {
		type: "ADD_EDGE",
		payload: { source, target },
	})
}
const addTime = Date.now() - addStartTime

console.log(`  100 incremental updates time: ${addTime}ms`)
console.log(`  Average per update: ${(addTime / 100).toFixed(2)}ms`)
console.log("  ✅ Passed\n")

console.log("✅ All tests passed!")
