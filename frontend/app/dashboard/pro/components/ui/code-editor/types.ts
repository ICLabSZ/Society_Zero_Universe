export interface CodeEditorTheme {
  light: string;
  dark: string;
}

export interface CodeEditorConfig {
  language: string;
  theme?: CodeEditorTheme;
  showLineNumbers?: boolean;
  showHeader?: boolean;
  showDots?: boolean;
  showCopyButton?: boolean;
  enableTypingAnimation?: boolean;
  typingDuration?: number;
  typingDelay?: number;
  enableCursor?: boolean;
  title?: string;
  icon?: React.ReactNode;
  readOnly?: boolean;
  autoFocus?: boolean;
}

export interface CodeEditorCallbacks {
  onCodeChange?: (code: string) => void;
  onCopy?: (code: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  onTypingComplete?: () => void;
}

export interface SupportedLanguage {
  id: string;
  name: string;
  extensions: string[];
  icon?: React.ReactNode;
}

export const SUPPORTED_LANGUAGES: SupportedLanguage[] = [
  { id: 'typescript', name: 'TypeScript', extensions: ['.ts', '.tsx'] },
  { id: 'javascript', name: 'JavaScript', extensions: ['.js', '.jsx'] },
  { id: 'python', name: 'Python', extensions: ['.py'] },
  { id: 'html', name: 'HTML', extensions: ['.html', '.htm'] },
  { id: 'css', name: 'CSS', extensions: ['.css'] },
  { id: 'json', name: 'JSON', extensions: ['.json'] },
  { id: 'markdown', name: 'Markdown', extensions: ['.md', '.mdx'] },
  { id: 'yaml', name: 'YAML', extensions: ['.yml', '.yaml'] },
  { id: 'xml', name: 'XML', extensions: ['.xml'] },
  { id: 'bash', name: 'Bash', extensions: ['.sh'] },
];

export const DEFAULT_THEMES: CodeEditorTheme = {
  light: 'github-light',
  dark: 'github-dark',
};

export function getLanguageFromExtension(filename: string): string {
  const extension = filename.substring(filename.lastIndexOf('.'));
  const language = SUPPORTED_LANGUAGES.find(lang => 
    lang.extensions.includes(extension)
  );
  return language?.id || 'text';
}
