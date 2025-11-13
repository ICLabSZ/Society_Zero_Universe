<!-- @format -->

# MyAct Features

这个目录包含了 MyAct 框架的所有 Feature 实现，包括示例 Feature 和高级功能 Feature。

## Feature 概览

| Feature            | 文件                             | 主要功能           | 工具数量 |
| ------------------ | -------------------------------- | ------------------ | -------- |
| 示例 Feature       | `example_feature.py`             | 基本功能演示       | 2        |
| 显式记忆 Feature   | `memory_feature.py`              | 长期信息存储和检索 | 4        |
| 日志记录 Feature   | `logging_feature.py`             | 系统监控和日志管理 | 5        |
| 上下文压缩 Feature | `context_compression_feature.py` | 自动对话历史压缩   | 4        |

## 1. 示例 Feature (Example Feature)

**文件**: `example_feature.py`

基本的演示 Feature，展示 BaseFeature 系统的使用方法。

**可用工具**:

-   `example_tool` - 处理文本消息
-   `counter_tool` - 递增计数器

**使用示例**:

```
"Use the example tool to process 'hello world'"
"Use the counter tool"
```

## 2. 显式记忆 Feature (Memory Feature)

**文件**: `memory_feature.py`

提供长期记忆存储和检索功能，与自动上下文压缩互补。

**主要功能**:

-   主动保存重要信息到记忆库
-   基于关键词搜索记忆
-   支持重要性分级 (normal/high)
-   自动识别重要信息并提示保存
-   跨会话的持久化记忆支持

**可用工具**:

-   `save_memory` - 保存信息到记忆库
-   `recall_memories` - 搜索和检索记忆
-   `delete_memory` - 删除指定记忆
-   `list_important_facts` - 列出重要事实

**使用示例**:

```
"Save to memory: My name is John and I work as a software engineer"
"Save to memory with high importance: The project deadline is December 15th"
"Recall memories about project"
"List all important facts"
```

**配置参数**:

-   `max_memories`: 最大记忆条数 (默认: 50)

## 3. 日志记录 Feature (Logging Feature)

**文件**: `logging_feature.py`

全面的系统日志记录和监控功能。

**主要功能**:

-   自动记录系统事件和用户交互
-   多级别日志过滤 (debug/info/warning/error)
-   性能统计和分析
-   系统健康监控
-   可配置的日志级别

**可用工具**:

-   `get_logs` - 获取系统日志
-   `get_stats` - 查看系统统计信息
-   `set_log_level` - 调整日志级别
-   `clear_logs` - 清空日志记录
-   `export_logs` - 导出日志文件

**使用示例**:

```
"Get recent system logs"
"Show system statistics"
"Set log level to debug"
"Get error logs from the last 20 entries"
```

**配置参数**:

-   `log_level`: 日志级别 (默认: "info")
-   `max_logs`: 最大日志条数 (默认: 1000)

## 4. 上下文压缩 Feature (Context Compression Feature)

### 功能概述

`ContextCompressionFeature` 是一个智能的对话历史管理 Feature，它能够：

1. **自动监控对话长度** - 当对话超过指定轮次时自动触发压缩
2. **智能内容压缩** - 使用 LLM 对历史对话进行智能摘要
3. **保留关键信息** - 确保重要的上下文信息不会丢失
4. **减少 Token 使用** - 通过压缩减少 LLM API 调用的成本
5. **灵活配置** - 支持多种压缩参数的自定义配置

### 工作原理

```
对话轮次监控 → 触发压缩条件 → LLM智能摘要 → 替换历史记录 → 继续对话
     ↓              ↓              ↓              ↓              ↓
   计数用户消息    超过max_turns    生成用户/助手摘要   更新messages    保持上下文
```

### 配置参数

| 参数                      | 默认值 | 说明                       |
| ------------------------- | ------ | -------------------------- |
| `max_turns`               | 10     | 触发压缩的最大用户轮次数   |
| `compression_batch_size`  | 5      | 每次压缩的消息数量         |
| `keep_recent_turns`       | 3      | 保留的最近轮次数（不压缩） |
| `enable_auto_compression` | True   | 是否启用自动压缩           |

### 使用示例

#### 1. 基本使用

```python
from features.context_compression_feature import ContextCompressionFeature
from my_act import Agent, LLMClient

# 创建压缩 Feature
compression_feature = ContextCompressionFeature(
    max_turns=8,  # 8轮对话后开始压缩
    compression_batch_size=4,  # 每次压缩4条消息
    keep_recent_turns=3,  # 保留最近3轮对话
    enable_auto_compression=True
)

# 创建 Agent
agent = Agent(
    llm_client=LLMClient(),
    features=[compression_feature]
)

# 初始化并设置 LLM 客户端
await agent.initialize()
compression_feature.set_llm_client(agent._llm_client)

# 开始对话
session = await agent.start_session()
```

#### 2. 在 CLI 中使用

修改 `cli.py` 文件，添加压缩 Feature：

```python
from features.context_compression_feature import ContextCompressionFeature

# 在 main() 函数中添加
compression_feature = ContextCompressionFeature(
    max_turns=8,
    compression_batch_size=4,
    keep_recent_turns=3,
    enable_auto_compression=True
)
features.append(compression_feature)
```

### 可用工具

压缩 Feature 提供了以下工具供用户在对话中使用：

#### 1. `compression_stats`

-   **功能**: 查看压缩统计信息
-   **参数**: 无
-   **示例**: "请使用 compression_stats 查看压缩状态"

#### 2. `toggle_compression`

-   **功能**: 启用/禁用自动压缩
-   **参数**: `enabled` (可选布尔值)
-   **示例**: "请使用 toggle_compression 禁用自动压缩"

#### 3. `set_compression_params`

-   **功能**: 设置压缩参数
-   **参数**:
    -   `max_turns` (可选整数)
    -   `batch_size` (可选整数)
    -   `keep_recent` (可选整数)
-   **示例**: "请使用 set_compression_params 将 max_turns 设置为 12"

#### 4. `manual_compression`

-   **功能**: 手动触发压缩
-   **参数**: `message_count` (可选整数)
-   **示例**: "请使用 manual_compression 手动压缩对话"

### 压缩过程详解

#### 1. 触发条件

-   用户消息数量超过 `max_turns`
-   自动压缩功能已启用
-   有足够的消息可以压缩

#### 2. 压缩范围选择

```python
# 计算保留的消息数量
keep_count = keep_recent_turns * 2  # 用户+助手消息对

# 确定压缩的消息数量
compress_count = min(compression_batch_size, total_messages - keep_count - 1)
```

#### 3. LLM 压缩提示词

```
Please compress the following conversation into concise summaries while preserving all key information, decisions, facts, and context.

Create two separate summaries:
1. USER_SUMMARY: What the user asked, requested, or discussed
2. ASSISTANT_SUMMARY: What the assistant provided, concluded, or accomplished

Conversation to compress:
[对话内容]

Provide the response in this exact format:
USER_SUMMARY: [concise summary of user's contributions]
ASSISTANT_SUMMARY: [concise summary of assistant's contributions]
```

#### 4. 压缩结果处理

-   解析 LLM 返回的摘要
-   创建压缩后的用户和助手消息
-   替换原始消息历史
-   更新压缩统计信息

### 性能优化

#### 1. Token 节省估算

```python
def _estimate_tokens_saved(self, original_messages, compressed_summary):
    # 简单估算：4个字符约等于1个token
    original_length = sum(len(str(msg.content)) for msg in original_messages)
    compressed_length = len(compressed_summary['user_summary']) + len(compressed_summary['assistant_summary'])
    return max(0, (original_length - compressed_length) // 4)
```

#### 2. 回退机制

如果 LLM 压缩失败，系统会自动使用简单的文本截断压缩：

-   提取每条消息的前 100-150 个字符
-   生成基本的摘要格式
-   确保系统继续正常运行

### 监控和调试

#### 1. 压缩历史记录

```python
compression_history = feature.get_compression_history()
for record in compression_history:
    print(f"Time: {record['time_str']}")
    print(f"Compression: {record['original_count']} → {record['compressed_count']}")
    print(f"Ratio: {record['ratio']:.1%}")
```

#### 2. 运行时状态

```python
context = feature.get_runtime_context()
print(f"Total compressions: {context['total_compressions']}")
print(f"Tokens saved: {context['estimated_tokens_saved']}")
print(f"Auto compression: {context['auto_compression_enabled']}")
```

### 测试

#### 1. 快速功能测试

```bash
python quick_test.py
```

#### 2. 完整压缩测试

```bash
python test_compression.py
```

#### 3. CLI 集成测试

```bash
python cli.py
# 然后进行多轮对话测试压缩功能
```

### 注意事项

1. **LLM 客户端依赖**: 压缩功能需要 LLM 客户端，确保在初始化后调用 `set_llm_client()`
2. **消息格式**: 确保消息对象有 `role` 和 `content` 属性
3. **错误处理**: 压缩失败时会自动回退到简单压缩，不会中断对话
4. **性能考虑**: 压缩过程会调用 LLM API，可能增加响应时间
5. **上下文保持**: 压缩后的摘要会尽量保持原始上下文的关键信息

### 扩展开发

如果需要自定义压缩逻辑，可以继承 `ContextCompressionFeature` 并重写以下方法：

-   `_generate_compression_summary()`: 自定义压缩算法
-   `_format_messages_for_compression()`: 自定义消息格式化
-   `_parse_compression_response()`: 自定义响应解析
-   `_simple_compression()`: 自定义回退压缩逻辑

### 故障排除

#### 常见问题

1. **导入错误**: 确保 `my_act` 包在 Python 路径中
2. **LLM 客户端未设置**: 调用 `set_llm_client()` 方法
3. **压缩不触发**: 检查 `max_turns` 设置和 `enable_auto_compression` 状态
4. **压缩失败**: 检查 LLM 客户端连接和 API 配置

#### 调试技巧

1. 启用详细日志记录
2. 使用 `compression_stats` 工具监控状态
3. 检查 `get_compression_history()` 的返回值
4. 验证消息历史的格式和内容
