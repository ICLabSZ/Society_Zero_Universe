
# 指导文档：借鉴 `AgentBubu` 核心设计以增强 `agent` 框架

**目标**: 本文档旨在指导我们将旧系统 `AgentBubu` 中经过实战检验的核心概念，提炼并融入到新的 `agent` 框架中。我们的目标不是代码的直接移植，而是设计思想的借鉴与升华，为新框架构建稳固的根基。

**核心共识**:
- `libs/agent` 是我们未来的方向，其设计更现代、更具扩展性。
- `AgentBubu` 是一个功能丰富的遗留系统，其许多设计都源于真实的业务需求。
- 我们将重点关注两个最核心、且与具体业务（Features/Plugins）无关的底层设计：**状态管理**和**对话 `Turn` 模型**。

---

## 1. 议题：实现分层的状态管理机制

### 1.1. 当前现状与问题

新的 `agent` 框架通过 `src/session.py` 中的 `SessionStore` 抽象来处理会话，其默认实现 (`InMemorySessionStore`, `JsonFileSessionStore`) 将整个会话历史视为一个扁平的**事件流 (Event Stream)**。

这种设计的**问题**在于：
- **缺乏状态作用域**: 它没有区分哪些状态是“随 Agent 长期存在的”（Agent-level State），哪些状态是“随单次对话存在的”（Conversation-level State）。
- **状态与历史耦合**: 所有的状态信息（例如，通过特定事件承载）都与对话历史事件混合在一起，难以独立管理和查询。

### 1.2. 来自 `AgentBubu` 的设计参考

`AgentBubu` 通过一个独立的 `ConversationManager` (在 `api/agent_manager.py` 中被调用) 实现了非常清晰的分层状态管理。其核心调用体现了这种分层思想：
- `ConversationManager.load_conversation_turns(...)`: 加载**交互历史**。
- `ConversationManager.load_agent_state(...)`: 加载**Agent 级状态**（例如，Agent 的长期记忆、核心性格等）。
- `ConversationManager.load_conversation_state(...)`: 加载**对话级状态**（例如，本次对话的临时上下文、摘要等）。

**参考文件**:
- `api/agent_manager.py`: `chat_with_conversation` 方法中对三种 `load_*` 方法的调用顺序，清晰地展示了其状态组合逻辑。

### 1.3. 设计思考与提醒

在增强新框架时，我们需要回答以下问题：

**问题一：我们应该在哪里引入“状态分层”的概念？**

- **方案 A: 扩展 `SessionStore` 接口**
  - **思路**: 在 `SessionStore` 接口中增加如 `load_agent_state`, `save_conversation_state` 等新方法。
  - **优势**: 所有存储逻辑都集中在 `SessionStore` 中，概念统一。
  - **劣势**: 可能导致接口膨胀，实现一个完整的 `SessionStore` 会变得非常复杂。`SessionStore` 的职责不再纯粹（既要存事件，又要存各种状态对象）。

- **方案 B: 引入新的 `StateManager` 层**
  - **思路**: 保持 `SessionStore` 的纯粹性（只负责事件和检查点的底层存储）。在其上层创建一个新的 `StateManager`，由它来负责管理不同作用域的状态对象，并调用 `SessionStore` 来完成实际的读写。
  - **优势**: 更好的**关注点分离 (SoC)**。`StateManager` 关心“存什么”(What)，`SessionStore` 关心“怎么存”(How)。这更符合 SOLID 原则。
  - **劣势**: 增加了一个新的抽象层，需要定义它与 `Agent` 及 `ChatSession` 的关系。

**提醒**: 方案 B 可能更具扩展性。它可以让 `StateManager` 灵活地决定将 Agent 级状态存入 Redis，而将对话历史存入文件系统，而无需修改 `SessionStore` 的核心接口。

**问题二：状态本身应该如何表示？**

`AgentBubu` 似乎是直接序列化和反序列化 Python 对象。新框架是否应该这样做？或者，状态是否也应该被视为一种特殊的“事件”？

**提醒**: 将状态的“变更”视为事件（例如 `AgentStateUpdated` 事件）可能更符合新框架的事件溯源思想。从事件流中可以“重放”出最终的状态快照。这在调试和追溯系统行为时非常有价值。

---

## 2. 议题：引入结构化的 `Turn` 作为核心抽象

### 2.1. 当前现状与问题

新框架的核心是事件驱动，这非常灵活。但其**问题**在于，我们丢失了一个非常重要的宏观视角：**什么是“一轮完整的交互”？**

当用户输入一个指令，Agent 经过思考、调用工具、观察结果、最终给出回答，这一整个过程构成了一个 `Turn`。将它看作一堆离散的事件（`LLM_OUTPUT`, `TOOL_CALL`, `TOOL_RESULT`...）使得：
- **历史管理困难**: 难以进行有意义的对话历史压缩或摘要，因为我们不知道事件的分组边界。
- **分析与调试困难**: 无法方便地针对“某一轮”交互进行性能分析、成本核算或问题复盘。
- **数据标注困难**: 如果要为模型微调准备数据，我们需要的是结构化的 `(prompt, response)` 对，而不是扁平的事件列表。

### 2.2. 来自 `AgentBubu` 的设计参考

`AgentBubu` 的设计完美地解决了这个问题。它的核心数据模型就是 `Turn` 对象。

**参考文件**:
- `libs/AgentBubu/my_act/turn_types.py`: `Turn` dataclass 的定义。

这个 `Turn` 对象是一个高度结构化的容器，它聚合了：
1.  `UserQuery`: 结构化的用户输入。
2.  `AssistantAnswer`: 结构化的助手回答，由一系列 `Component` (Thought, Action, Observation...) 组成。
3.  `llm_calls`: **一个列表，记录了在这一轮 `Turn` 中发生的所有 LLM 调用的详细指标 (`LLMCallMetrics`)**。

**意义**: 这个设计是 `AgentBubu` 众多高级功能（尤其是 `TokenAwareIntelligentMemoryFeature`）的基石。**没有 `Turn` 作为核算单元，精细化的 Token 管理就无从谈起。**

### 2.3. 设计思考与提醒

**问题一：如何在事件驱动的 `agent` 框架中引入 `Turn`？**

- **方案 A: 作为事后分析的“视图”**
  - **思路**: 保持事件流为“第一公民”。另外开发一个 `TurnParser`，它可以读取一段事件流，并将其解析、组装成一个或多个 `Turn` 对象。
  - **优势**: 不侵入核心的 `Loop` 逻辑，维持了事件驱动的纯粹性。
  - **劣势**: 实现 `TurnParser` 的逻辑会很复杂，需要处理各种边界情况。实时获取“当前 `Turn`”会很困难。

- **方案 B: 作为 `Loop` 中的“一等公民”**
  - **思路**: 修改 `src/loop.py` 的 `ConversationRuntime`。在循环开始时，显式创建一个 `current_turn` 对象。循环中产生的各种事件（思考、工具调用等）都作为 `Component` 添加到 `current_turn.assistant_answer` 中。当循环结束时，`current_turn` 对象就完整了。
  - **优势**: 逻辑非常清晰、直接。在循环的任何时刻，我们都能准确地知道“当前 `Turn`”的状态。
  - **劣s势**: `Loop` 不再是无状态的事件处理器，而是有状态的 `Turn` 构建器，这在设计上是一个需要接受的改变。

**提醒**: 方案 B 可能更实用。它使得在 `Loop` 内部实现更高级的逻辑（例如，基于当前 `Turn` 已用 Token 数来决定下一步策略）成为可能。

**问题二：`Turn` 模型应该承载哪些核心职责？**

**提醒**: 我们应该将 `AgentBubu` 的 `Turn` 模型视为一个最小范本。新的 `Turn` 对象**必须**承担起**聚合**和**核算**两大职责：
1.  **聚合**: 它应该像一个文件夹，聚合与单次交互相关的所有信息：用户输入、AI的思考/行动/观察/回答组件、以及期间所有的 LLM 调用记录。
2.  **核算**: 它应该是成本核算（Token 使用）和性能分析的基本单元。`total_token_usage` 这样的属性应该被内置在 `Turn` 对象中，而不是在外部临时计算。

## 结论

为了让 `agent` 框架能够支撑起未来复杂 Agent 的需求，我们建议从以上两个核心点着手进行增强：
1.  **设计并实现一个支持分层作用域的 `StateManager`**，以解决状态持久化和长期记忆的问题。
2.  **将 `Turn` 提升为框架中的核心数据模型**，用它来结构化地组织交互历史，并作为资源核算的基础单元。

完成这两项底层架构的增强后，再将 `AgentBubu` 的各种 `Features` 作为 `Plugins` 迁移过来，将会是一个事半功倍的过程。

---

## 近期改动记录

- 在 `src/state_coordinator.py` 中落地 `StateCoordinator`，配合新引入的 `AGENT_STATE/CONVERSATION_STATE` 事件，实现 Agent/对话状态的分层持久化。
- 通过 `TurnRecorder` 与 `LoopStep.turn_snapshot` 将事件流聚合为结构化 `Turn`，`ConversationRuntime` 会在回合结束时自动生成快照。
- 新增 `EventStreamAdapter` 与 `ChatSession.stream_chat`，CLI 现已使用结构化 chunk 流驱动，兼容自动与人工工具执行场景。
