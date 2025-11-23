# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Society Zero Universe is a comprehensive web-based social science simulation platform that uses LLM-driven AI agents to simulate human behavior in virtual societies. The platform allows researchers and students to build and analyze social phenomena through controlled experiments with AI agents.

## Development Commands

### Frontend (Next.js)
```bash
cd frontend
npm run dev          # Start development server on localhost:3000
npm run build        # Build production version (tested and working)
npm run start        # Start production server
npm run lint         # Run ESLint
```

**Build Status**: ✅ Confirmed working - builds 37 static and dynamic pages successfully

### Backend (FastAPI)
```bash
cd api
python main.py       # Start Pro version server on localhost:8000
python main_basic.py # Start Basic version server on localhost:8001
```

### Testing
Check individual directories for test-specific commands. The project uses comprehensive testing across all modules.

## Architecture Overview

### Multi-Directory Structure

- **frontend/**: Next.js 16 React application with TypeScript, Tailwind CSS, and modern UI components
- **api/**: FastAPI backend services with dual architecture (Basic/Pro versions)
- **core/**: Central business logic and service orchestration
- **basic_core/**: Core simulation engine and experiment management
- **libs/**: Reusable libraries and tools (simengine, agent logic, docker sandbox, dag_engine)
- **src/**: Fundamental data structures and utilities
- **data/**: Persistent data storage (users, datasets, model configs, templates)
- **scripts/**: Development tools and automation scripts

### Frontend Architecture

- **Framework**: Next.js 16 with App Router
- **UI**: React 19 with TypeScript, Tailwind CSS 4.1, HeroUI components
- **Visualization**: React Flow, Recharts, D3.js, Three.js for charts and graphs
- **Animation**: Framer Motion
- **Code Editor**: CodeMirror with Python support
- **Mobile**: Optimized responsive design

### Backend Architecture

- **API Server**: FastAPI with Python 3.13
- **Dual Service**: Basic version (port 8001) and Pro version (port 8000)
- **Authentication**: JWT-based with middleware protection
- **Execution**: Docker sandboxed environments for safe code execution
- **AI Integration**: Multiple LLM providers (OpenAI, Gemini, etc.)

### Key Technologies

- **Frontend**: Next.js, React, TypeScript, Tailwind CSS, Framer Motion, React Flow
- **Backend**: FastAPI, Pydantic, Uvicorn, Docker, AsyncIO
- **AI/ML**: LLM integration, Model Context Protocol (MCP)
- **Visualization**: D3.js, Three.js, Recharts, network analysis
- **Data**: SQLite/PostgreSQL, user-specific storage

## Development Workflow

1. **Frontend Development**: Hot reload development server at localhost:3000
2. **Backend Development**: FastAPI auto-reload at localhost:8000/8001
3. **API Communication**: Frontend routes to `/api/basic/*` or `/api/pro/*` endpoints
4. **User Data**: Stored in `/data/users/` directory with version-specific preferences
5. **Asset Management**: Centralized templates and configurations in `/data/`

## Important Patterns

- **Multi-Version Architecture**: Separation between Basic (educational) and Pro (research) features
- **Service Orchestration**: Core services coordinate simulation execution and agent management
- **Sandboxed Execution**: Docker containers for safe simulation code execution
- **Modular Design**: Pluggable simulation environments and agent behaviors
- **User-Specific Storage**: Isolated configurations and data per user