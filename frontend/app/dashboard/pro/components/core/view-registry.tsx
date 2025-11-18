/** @format */

"use client"

import { createContext, useContext, type ReactNode } from "react"
import { CodeEditorView } from "../canvas-panel/views/code-editor-view"
import { TerminalView } from "../canvas-panel/views/terminal-view"
import { MarkdownEditorView } from "../canvas-panel/views/markdown-editor-view"
import { WebView } from "../canvas-panel/views/web-view"
import { EnhancedFileManagerView } from "../canvas-panel/views/enhanced-file-manager-view"
import { EnhancedWelcomeView } from "../canvas-panel/views/enhanced-welcome-view"
import { SandboxView } from "../canvas-panel/views/sandbox-view"
import { EmptyCanvasView } from "../canvas-panel/empty-canvas-view"
import { AgentsView } from "../canvas-panel/views/agents-view"
import { LogicsView } from "../canvas-panel/views/logics-view"
import { EnvironmentsView } from "../canvas-panel/views/environments-view"
import { SchedulesView } from "../canvas-panel/views/schedules-view"
import { ExperimentsView } from "../canvas-panel/views/experiments-view"
import { ExperimentView } from "../canvas-panel/views/experiment-view"
import { DataAssetsView } from "../canvas-panel/views/data-assets-view"
import { ProjectAssetsView } from "../project-assets-view"
// import { ModelsView } from "../canvas-panel/views/models-view" // 已移除 - 使用左侧模型设置页面
import type { JSX } from "react/jsx-runtime"

export interface ViewContainer {
	type: string
	props: Record<string, any>
}

type ViewRenderer = (props: any) => JSX.Element

interface ViewRegistry {
	register: (type: string, view: ViewRenderer) => void
	get: (type: string) => ViewRenderer | undefined
	render: (view: ViewContainer) => JSX.Element | null
}

const ViewRegistryContext = createContext<ViewRegistry | null>(null)

export function ViewRegistryProvider({ children }: { children: ReactNode }) {
	const registry = new Map<string, ViewRenderer>()

	// Register all views
	registry.set("CodeEditor", CodeEditorView)
	registry.set("Terminal", TerminalView)
	registry.set("MarkdownEditor", MarkdownEditorView)
	registry.set("WebView", WebView)
	registry.set("FileManager", EnhancedFileManagerView)
	registry.set("EnhancedWelcome", EnhancedWelcomeView)
	registry.set("Sandbox", SandboxView)
	registry.set("EmptyCanvas", EmptyCanvasView)
	registry.set("Agents", AgentsView)
	registry.set("Environment", EnvironmentsView)
	registry.set("Schedule", SchedulesView)
	registry.set("Logics", LogicsView)
	registry.set("Experiments", ExperimentsView)
	registry.set("ExperimentView", ExperimentView)
	registry.set("Data", DataAssetsView)
	registry.set("ProjectAssets", ProjectAssetsView)
	// registry.set("Models", ModelsView) // 已移除 - 使用左侧模型设置页面

	const register = (type: string, view: ViewRenderer) => {
		registry.set(type, view)
	}

	const get = (type: string) => {
		return registry.get(type)
	}

	const render = (view: ViewContainer) => {
		const View = registry.get(view.type)
		if (!View) {
			console.warn(`View type "${view.type}" not found in registry`)
			return null
		}
		return <View {...view.props} />
	}

	const viewRegistry: ViewRegistry = { register, get, render }

	return (
		<ViewRegistryContext.Provider value={viewRegistry}>
			{children}
		</ViewRegistryContext.Provider>
	)
}

export function useViewRegistry() {
	const context = useContext(ViewRegistryContext)
	if (!context) {
		throw new Error(
			"useViewRegistry must be used within ViewRegistryProvider"
		)
	}
	return context
}
