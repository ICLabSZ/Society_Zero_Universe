# LLM输出触发资产界面功能实现

## 功能概述

现在当LLM在对话中输出包含资产相关的工具调用时，系统会自动触发对应的资产界面显示，无需用户手动点击。

## 实现原理

### 1. 工具类型检测
在 `ActionComponent` 中添加了 `getAssetTypeFromTool` 函数，能够自动识别工具类型：

```typescript
const getAssetTypeFromTool = (toolName: string): "agents" | "environments" | "logics" | "schedules" | null => {
    const normalizedToolName = toolName.toLowerCase().replace(/[_-]/g, "")

    // 智能体相关工具 -> agents
    // 环境相关工具 -> environments
    // 逻辑相关工具 -> logics
    // 调度相关工具 -> schedules
}
```

### 2. 自动触发机制

#### 用户手动执行Action时
```typescript
const executeAction = () => {
    // 执行原有逻辑...

    // 自动触发资产界面显示
    const assetType = getAssetTypeFromTool(displayName)
    if (assetType) {
        // 发送事件总线消息触发界面切换
    }
}
```

#### LLM自动完成Action时
```typescript
useEffect(() => {
    if ((status === "completed" || status === "success") && !isCollapsed) {
        const assetType = getAssetTypeFromTool(displayName)
        if (assetType) {
            // 1.5秒后自动切换界面，让用户看到完成状态
        }
    }
}, [status, displayName, isCollapsed, eventBus])
```

### 3. 事件流程

1. **检测阶段**: `getAssetTypeFromTool()` 识别工具类型
2. **模式切换**: `canvas:set-navigation-mode` 切换到assets模式
3. **资产类型设置**: `canvas:set-asset-type` 设置具体资产类型
4. **视图切换**: `canvas:switch-view` 切换到对应资产视图

## 支持的工具类型

### 智能体 (agents)
- `create_agent`
- `update_agent`
- `delete_agent`
- `list_agents`
- 包含 `agent` 关键词的工具

### 环境 (environments)
- `create_environment`
- `update_environment`
- `delete_environment`
- `list_environments`
- 包含 `simulator`、`simulation` 关键词的工具

### 逻辑 (logics)
- `create_logic`
- `update_logic`
- `delete_logic`
- `list_logics`
- 包含 `condition`、`rule`、`trigger` 关键词的工具

### 调度 (schedules)
- `create_schedule`
- `update_schedule`
- `delete_schedule`
- `list_schedules`
- 包含 `workflow`、`experiment`、`pipeline` 关键词的工具

## 用户体验

### 触发时机
1. **即时触发**: 用户手动点击Execute按钮立即触发
2. **延迟触发**: LLM自动完成的Action在1.5秒后自动触发

### 视觉反馈
- 控制台输出触发日志: `检测到资产相关工具: xxx, 自动切换到xxx界面`
- Action完成后状态短暂显示，然后自动折叠
- 右侧资产界面平滑切换显示

### 防干扰机制
- 非资产相关工具不会触发界面切换
- 只有在Action成功完成时才触发
- 折叠状态的Action不会重复触发

## 测试方法

### 1. 使用测试页面
运行 `test-action-component.tsx` 页面，点击各个测试用例验证功能。

### 2. 实际对话测试
在对话中要求LLM执行以下操作：
- "创建一个智能体"
- "创建一个模拟环境"
- "创建一个控制逻辑"
- "创建一个实验流程"

观察右侧是否会自动显示对应的资产界面。

### 3. 控制台检查
打开浏览器控制台，查看是否有类似的日志输出：
```
检测到资产相关工具: create_agent, 自动切换到agents界面
Action完成: create_environment, 自动切换到environments界面
```

## 配置和扩展

### 添加新的工具映射
在 `getAssetTypeFromTool` 函数中添加新的关键词匹配：

```typescript
// 新的工具类型检测
if (normalizedToolName.includes("your_tool_keyword")) {
    return "your_asset_type"
}
```

### 调整触发延迟
修改 `setTimeout` 的延迟时间来控制触发时机：

```typescript
setTimeout(() => {
    // 触发逻辑
}, 1500) // 1.5秒延迟
```

### 禁用自动触发
如果需要禁用此功能，可以注释掉相关的 `eventBus.emit` 调用。

## 注意事项

1. **性能**: 延迟触发机制避免了频繁的界面切换影响用户体验
2. **兼容性**: 保持向后兼容，不影响现有的手动切换功能
3. **可维护性**: 集中的工具类型映射，便于后续扩展和维护
4. **用户体验**: 提供充分的视觉反馈，避免界面突然切换造成困惑