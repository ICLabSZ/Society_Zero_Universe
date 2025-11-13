/** @format */

"use client"

import CodeMirror from "@uiw/react-codemirror"
import { python } from "@codemirror/lang-python"
import { okaidia } from "@uiw/codemirror-theme-okaidia"
import { cn } from "@/lib/utils"

interface LogicCodeEditorProps {
	value: string
	onChange: (next: string) => void
	className?: string
	readOnly?: boolean
	placeholder?: string
}

export function LogicCodeEditor({
	value,
	onChange,
	className,
	readOnly = false,
	placeholder,
}: LogicCodeEditorProps) {
	return (
		<div className={cn("relative h-full rounded-md border border-border", className)}>
			<CodeMirror
				value={value}
				onChange={onChange}
				readOnly={readOnly}
				placeholder={placeholder}
				theme={okaidia}
				extensions={[python()]}
				height="100%"
				className="h-full overflow-auto"
				basicSetup={{
					foldGutter: true,
					dropCursor: true,
					allowMultipleSelections: true,
					indentOnInput: true,
					syntaxHighlighting: true,
					autocompletion: true,
					bracketMatching: true,
					closeBrackets: true,
					highlightActiveLine: true,
					highlightActiveLineGutter: true,
					highlightSelectionMatches: true,
					lineNumbers: true,
					drawSelection: true,
				}}
			/>
		</div>
	)
}