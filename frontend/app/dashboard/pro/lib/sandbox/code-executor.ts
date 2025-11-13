import type { SandboxExecutionResult } from '@/app/dashboard/pro/components/ui/sandbox/types';

export interface ExecuteCommandRequest {
  command: string;
  timeout?: number;
}

export interface RunPythonRequest {
  code: string;
}

export interface CommandResponse {
  exit_code: number;
  output: string;
  success: boolean;
}

export class SandboxCodeExecutor {
  private projectId: string;
  private baseUrl: string;

  constructor(projectId: string, baseUrl: string = '/api/sandbox') {
    this.projectId = projectId;
    this.baseUrl = baseUrl;
  }

  /**
   * 执行shell命令
   */
  async executeCommand(command: string, timeout: number = 300): Promise<SandboxExecutionResult> {
    try {
      const response = await fetch(`${this.baseUrl}/execute`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Project-ID': this.projectId,
        },
        body: JSON.stringify({
          command,
          timeout,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result: CommandResponse = await response.json();
      
      return {
        success: result.success,
        output: result.output,
        error: result.success ? undefined : result.output,
        exitCode: result.exit_code,
      };
    } catch (error) {
      console.error('Failed to execute command:', error);
      return {
        success: false,
        output: '',
        error: error instanceof Error ? error.message : 'Unknown error',
        exitCode: 1,
      };
    }
  }

  /**
   * 执行Python代码
   */
  async runPythonCode(code: string): Promise<SandboxExecutionResult> {
    try {
      const response = await fetch(`${this.baseUrl}/run-python`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Project-ID': this.projectId,
        },
        body: JSON.stringify({
          code,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result: CommandResponse = await response.json();
      
      return {
        success: result.success,
        output: result.output,
        error: result.success ? undefined : result.output,
        exitCode: result.exit_code,
      };
    } catch (error) {
      console.error('Failed to run Python code:', error);
      return {
        success: false,
        output: '',
        error: error instanceof Error ? error.message : 'Unknown error',
        exitCode: 1,
      };
    }
  }

  /**
   * 根据文件扩展名执行代码
   */
  async executeCode(code: string, language: string): Promise<SandboxExecutionResult> {
    switch (language.toLowerCase()) {
      case 'python':
      case 'py':
        return this.runPythonCode(code);
      
      case 'javascript':
      case 'js':
        return this.executeCommand(`node -e "${this.escapeCode(code)}"`);
      
      case 'typescript':
      case 'ts':
        // 需要先安装ts-node或使用tsc编译
        return this.executeCommand(`npx ts-node -e "${this.escapeCode(code)}"`);
      
      case 'bash':
      case 'sh':
        return this.executeCommand(code);
      
      default:
        return {
          success: false,
          output: '',
          error: `Unsupported language: ${language}`,
          exitCode: 1,
        };
    }
  }

  /**
   * 执行文件
   */
  async executeFile(filePath: string): Promise<SandboxExecutionResult> {
    const extension = filePath.split('.').pop()?.toLowerCase();
    
    switch (extension) {
      case 'py':
        return this.executeCommand(`python ${filePath}`);
      
      case 'js':
        return this.executeCommand(`node ${filePath}`);
      
      case 'ts':
        return this.executeCommand(`npx ts-node ${filePath}`);
      
      case 'sh':
        return this.executeCommand(`bash ${filePath}`);
      
      default:
        return {
          success: false,
          output: '',
          error: `Cannot execute file with extension: ${extension}`,
          exitCode: 1,
        };
    }
  }

  /**
   * 获取沙箱状态
   */
  async getStatus(): Promise<{
    status: string;
    project_id: string;
    is_running: boolean;
    error?: string;
  }> {
    try {
      const response = await fetch(`${this.baseUrl}/status`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Project-ID': this.projectId,
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      return await response.json();
    } catch (error) {
      console.error('Failed to get sandbox status:', error);
      return {
        status: 'error',
        project_id: this.projectId,
        is_running: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * 创建沙箱
   */
  async createSandbox(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Project-ID': this.projectId,
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json();
      return result.success;
    } catch (error) {
      console.error('Failed to create sandbox:', error);
      return false;
    }
  }

  /**
   * 销毁沙箱
   */
  async destroySandbox(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/destroy`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'X-Project-ID': this.projectId,
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const result = await response.json();
      return result.success;
    } catch (error) {
      console.error('Failed to destroy sandbox:', error);
      return false;
    }
  }

  /**
   * 转义代码中的特殊字符
   */
  private escapeCode(code: string): string {
    return code
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '\\r')
      .replace(/\t/g, '\\t');
  }
}
