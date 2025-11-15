# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is "Society Zero Universe" (文科实验模拟平台) - a comprehensive social simulation platform consisting of:
- **Frontend**: Next.js React application with TypeScript, Tailwind CSS, and extensive UI components
- **Backend**: FastAPI Python application serving REST APIs
- **Simulation Engine**: Custom Python library (`simengine`) for running social simulation experiments
- **Agent System**: Advanced AI agent framework with features like memory, context management, and workflow execution

## Development Commands

### Frontend (Next.js)
```bash
cd frontend
npm run dev          # Start development server
npm run build        # Build for production
npm run start        # Start production server
npm run lint         # Run ESLint
```

### Backend (FastAPI)
```bash
cd api
python main.py       # Start the API server (default port 8000)
```

### Simulation Engine
```bash
cd libs/simengine
pip install -e .     # Install in development mode
```

### Docker & Scripts
```bash
# Build custom Python image for microsandbox
./scripts/build_custom_image.sh

# Run misinformation intervention experiments
cd libs/simengine
./run_intervention_comparison.sh
```

## Architecture Overview

### Frontend Structure
- **Next.js 16** with App Router
- **TypeScript** configuration with path aliases (`@/*`)
- **Tailwind CSS** for styling with extensive component library
- **Component Architecture**: Comprehensive UI components in `components/ui/`
- **Authentication**: Context-based auth system in `app/login/context`
- **API Integration**: Proxies requests to backend via Next.js rewrites

### Backend Structure
- **FastAPI** application with modular router system
- **Core Services**: Agent management, conversation handling, sandbox execution
- **Router Modules**: Organized by feature (projects, agents, experiments, etc.)
- **Simulation Integration**: Connects to simengine for experiment execution
- **Middleware**: CORS, authentication, exception handling

### Simulation Engine (`libs/simengine`)
- **Experiment Framework**: Social simulation experiment management
- **Agent Behaviors**: Trust modeling, interaction patterns, misinformation response
- **Data Analysis**: Experiment result analysis and visualization
- **Dependencies**: NetworkX, Pydantic, ChromaDB, Ollama, OpenAI

### Agent System (`libs/agent`)
- **Feature Architecture**: Modular agent capabilities (memory, context, planning, etc.)
- **MCP Integration**: Model Context Protocol support for external tools
- **Workflow Engine**: Guided workflow execution and plan management
- **Browser Automation**: Intelligent browser interaction capabilities

## Key Configuration Files

- `frontend/next.config.mjs`: Next.js configuration with API proxy to backend
- `frontend/package.json`: Frontend dependencies and scripts
- `libs/simengine/pyproject.toml`: Simulation engine Python package configuration
- `api/main.py`: FastAPI application entry point

## Development Notes

### Network Configuration
- Frontend proxies `/api/*` requests to `http://172.31.198.123:8000`
- CORS configured for specific development origins
- Smart proxy mode enabled for Docker builds

### Experiment System
- misinformation intervention experiments use controlled variable methodology
- Results are automatically backed up and analyzed
- Comparative reports generated for different intervention strategies

### TypeScript Configuration
- Strict mode disabled for development flexibility
- Path aliases configured for clean imports (`@/*`)
- ES2020 target with modern module resolution

### Docker Integration
- Custom Python images built for microsandbox execution
- Multi-stage builds with proxy configuration support
- Smart proxy handling for mixed network environments