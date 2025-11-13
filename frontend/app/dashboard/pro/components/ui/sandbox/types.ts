import type { SandpackFiles, SandpackTheme } from '@codesandbox/sandpack-react';

export interface SandboxFile {
  name: string;
  content: string;
  path: string;
  language?: string;
  readOnly?: boolean;
}

export interface SandboxProject {
  id: string;
  name: string;
  files: SandpackFiles;
  template?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

export interface SandboxConfig {
  theme?: SandpackTheme;
  showTabs?: boolean;
  showLineNumbers?: boolean;
  showInlineErrors?: boolean;
  showConsole?: boolean;
  showPreview?: boolean;
  showFileExplorer?: boolean;
  editorHeight?: string;
  autorun?: boolean;
  autoReload?: boolean;
}

export interface FileSystemNode {
  name: string;
  type: 'file' | 'directory';
  path: string;
  children?: FileSystemNode[];
  size?: number;
  modified?: Date;
  extension?: string;
}

export interface SandboxExecutionResult {
  success: boolean;
  output: string;
  error?: string;
  exitCode: number;
}

export interface SandboxFileOperation {
  type: 'create' | 'update' | 'delete' | 'rename' | 'move';
  path: string;
  content?: string;
  newPath?: string;
}

export interface SandboxEventHandlers {
  onFileChange?: (path: string, content: string) => void;
  onFileCreate?: (path: string, content: string) => void;
  onFileDelete?: (path: string) => void;
  onFileRename?: (oldPath: string, newPath: string) => void;
  onCodeExecute?: (result: SandboxExecutionResult) => void;
  onError?: (error: Error) => void;
}
