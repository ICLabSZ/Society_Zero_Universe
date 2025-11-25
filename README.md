<div align="center">

  <h1>Society Zero Universe</h1>

  <p>
    <strong>文科实验模拟平台</strong><br>
    AI驱动的社会科学仿真研究平台
  </p>

  [![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
  [![Python](https://img.shields.io/badge/python-3.12+-green.svg)](https://python.org)
  [![Node.js](https://img.shields.io/badge/node.js-18+-green.svg)](https://nodejs.org)
  [![TypeScript](https://img.shields.io/badge/typescript-5+-blue.svg)](https://www.typescriptlang.org)
</div>

## 🌟 项目简介

Society Zero Universe 是一个专为社会科学研究设计的高级仿真平台，通过自然语言交互和AI驱动的方式，让研究者能够轻松构建、运行和分析复杂的社会实验。

### 核心特性

- 🤖 **对话即生成**: 通过自然语言对话构建复杂的社会科学实验
- 🧠 **智能场景生成**: AI自动生成和配置仿真场景
- 📊 **全息数据追溯**: 完整的实验数据记录和分析能力
- 🔄 **实时仿真**: 支持多智能体实时交互和状态监控
- 🎯 **多种环境**: 支持网络结构、平面交互等多种仿真环境
- 🛡️ **安全沙箱**: Docker容器化执行环境，确保安全性
- 📈 **可视化分析**: 丰富的图表和可视化工具

## 🏗️ 系统设计图

![系统设计图](assets/framework.png)


## 🚀 快速开始

### 环境要求

- Python 3.12+
- Node.js 18+
- Docker & Docker Compose
- pnpm (推荐) 或 npm

### 安装步骤

1. **克隆项目**
```bash
git clone https://github.com/ICLabSZ/Society_Zero_Universe.git
cd society0
```

2. **安装Docker镜像**
```bash
cd scripts && bash ./scripts/build_custom_image.sh
```

3. **安装后端依赖**
```bash
# 创建虚拟环境
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate

# 安装依赖
pip install -r requirements.txt
```

3. **安装前端依赖**
```bash
cd frontend
pnpm install
```

4. **配置环境变量**
```bash
# 复制配置文件
cp frontend/.env.local.example frontend/.env.local

# 编辑配置文件，添加API密钥等
```

5. **启动服务**

```bash
# 启动后端 (终端1)
python -m uvicorn api.main:app --reload --host 0.0.0.0 --port 8000

# 启动前端 (终端2)
cd frontend
pnpm dev
```

6. **访问应用**
- 前端: http://localhost:3000
- 后端API文档: http://localhost:8000/docs

## 📖 使用指南

### 创建第一个实验

1. **访问平台首页**
   - 打开 http://localhost:3000
   - 点击"开始实验"创建新项目

2. **配置项目**
   - 输入项目名称

3. **设计实验**
   - 通过自然语言描述实验场景
   - AI自动生成智能体、模拟空间、控制逻辑及实验流程资产
   - 调整参数和规则

4. **运行仿真**
   - 启动实验执行
   - 实时监控智能体行为
   - 查看数据可视化

5. **分析结果**
   - 导出实验数据
   - 生成分析报告
   - 保存和分享结果

### 核心概念

**项目 (Project)**
- 研究实验的基本单位
- 包含智能体、环境、数据等资源

**智能体 (Agent)**
- 具有AI行为能力的虚拟角色
- 支持自定义行为模式和工具

**环境 (Environment)**
- 智能体交互的空间
- 支持网络、平面等多种结构

**实验 (Experiment)**
- 一次完整的仿真运行
- 记录所有交互和状态变化

## 🔧 开发指南

### 项目结构

```
society0/
├── api/                 # FastAPI 后端服务
│   ├── main.py         # 主应用入口
│   ├── routers/        # API 路由
│   └── core/           # 核心服务
├── frontend/           # Next.js 前端应用
│   ├── app/           # 页面路由
│   ├── components/    # React 组件
│   └── lib/           # 工具库
├── core/              # 核心业务逻辑
│   ├── services/      # 服务层
│   └── managers/      # 管理器
├── libs/              # 共享库
│   ├── simengine/     # 仿真引擎
│   ├── agent/         # 智能体库
│   └── docker_sandbox/ # Docker 沙箱
└── data/              # 数据存储
    ├── projects/      # 项目数据
    └── users/         # 用户数据
```

### 添加新功能

**添加新的API端点**
1. 在 `api/routers/` 中创建路由文件
2. 在 `api/main.py` 中注册路由
3. 在 `core/services/` 中实现业务逻辑
4. 更新前端API客户端

**添加新的仿真环境**
1. 在 `libs/simengine/src/simengine/env/` 中实现环境
2. 注册到环境注册表
3. 添加前端可视化组件
4. 更新环境类型选择界面

**添加新的智能体工具**
1. 在 `libs/agent/src/` 中实现工具接口
2. 注册到工具服务
3. 添加配置界面
4. 更新智能体工具调用逻辑


## 📄 许可证

本项目采用 MIT 许可证 - 查看 [LICENSE](LICENSE) 文件了解详情。

## 🙏 致谢

- [FastAPI](https://fastapi.tiangolo.com/) - 现代、快速的Web框架
- [Next.js](https://nextjs.org/) - React全栈框架
- [Radix UI](https://www.radix-ui.com/) - 无样式的可访问组件
- [Tailwind CSS](https://tailwindcss.com/) - 实用优先的CSS框架
