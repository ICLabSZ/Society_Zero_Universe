import { useState } from "react"
import { toast } from "@/hooks/use-toast"

interface DownloadOptions {
  filename?: string
  showSaveDialog?: boolean
}

interface DownloadState {
  isDownloading: boolean
  progress: number
  error: string | null
}

export function useDownload() {
  const [downloadState, setDownloadState] = useState<DownloadState>({
    isDownloading: false,
    progress: 0,
    error: null,
  })

  // 检查是否支持 File System Access API
  const supportsFileSystemAccess = typeof window !== 'undefined' && 
    'showSaveFilePicker' in window && 
    window.isSecureContext

  // 改进的下载函数 - 解决大文件内存问题
  const downloadFile = async (
    url: string,
    options: DownloadOptions = {}
  ) => {
    const { filename, showSaveDialog = true } = options

    setDownloadState({
      isDownloading: true,
      progress: 0,
      error: null,
    })

    try {
      // 获取文件数据
      const response = await fetch(url)
      
      if (!response.ok) {
        throw new Error(`下载失败: ${response.statusText}`)
      }

      const contentLength = response.headers.get('content-length')
      const total = contentLength ? parseInt(contentLength, 10) : 0
      const finalFilename = filename || `download_${Date.now()}`

      // 调试信息
      console.log('下载调试信息:', {
        url,
        contentLength,
        total,
        totalMB: (total / 1024 / 1024).toFixed(2),
        filename: finalFilename
      })

      // 检查文件大小
      const isLargeFile = total > 20 * 1024 * 1024 // 20MB以上认为是大文件

      if (isLargeFile && total > 0) {
        console.log('检测到大文件:', (total / 1024 / 1024).toFixed(1), 'MB')
        
        // 大文件也尝试使用保存对话框，如果失败则降级到直接下载
        if (supportsFileSystemAccess && showSaveDialog && typeof window !== 'undefined') {
          try {
            toast({
              title: "检测到大文件",
              description: `文件大小: ${(total / 1024 / 1024).toFixed(1)}MB，请选择保存位置`,
            })
            
            // @ts-ignore - File System Access API 可能不在类型定义中
            const fileHandle = await window.showSaveFilePicker({
              suggestedName: finalFilename,
              types: [
                {
                  description: '数据集文件',
                  accept: { 
                    'application/zip': ['.zip'],
                    'text/csv': ['.csv'],
                    '*/*': ['*'] 
                  },
                },
              ],
            })

            // 大文件使用直接URL下载到用户选择的位置
            const response2 = await fetch(url)
            const blob = await response2.blob()
            
            const writable = await fileHandle.createWritable()
            await writable.write(blob)
            await writable.close()

            setDownloadState({
              isDownloading: false,
              progress: 100,
              error: null,
            })

            toast({
              title: "下载成功",
              description: `文件已保存到您选择的位置`,
            })
            return
            
          } catch (fsError) {
            if ((fsError as Error).name === 'AbortError') {
              toast({
                title: "下载已取消",
                description: "您取消了保存文件",
              })
              setDownloadState(prev => ({ ...prev, isDownloading: false }))
              return
            } else {
              console.warn('File System Access API 失败，使用直接下载:', fsError)
              toast({
                title: "保存位置选择失败",
                description: `文件大小: ${(total / 1024 / 1024).toFixed(1)}MB，将使用直接下载方式`,
              })
              directDownload(url, finalFilename)
              return
            }
          }
        } else {
          // 不支持文件选择，直接下载
          toast({
            title: "检测到大文件",
            description: `文件大小: ${(total / 1024 / 1024).toFixed(1)}MB，将下载到默认文件夹`,
          })
          directDownload(url, finalFilename)
          return
        }
      }

      // 如果无法获取文件大小，也尝试直接下载（以防万一）
      if (total === 0) {
        console.log('无法获取文件大小，尝试直接下载')
        toast({
          title: "准备下载",
          description: "无法获取文件大小，将使用直接下载方式",
        })
        
        directDownload(url, finalFilename)
        return
      }

      // 小文件继续使用原有逻辑，支持保存位置选择
      const reader = response.body?.getReader()
      if (!reader) {
        throw new Error('无法读取响应数据')
      }

      const chunks: Uint8Array[] = []
      let received = 0

      // 读取数据流并更新进度
      while (true) {
        const { done, value } = await reader.read()
        
        if (done) break
        
        if (value) {
          chunks.push(value)
          received += value.length
          
          if (total > 0) {
            setDownloadState(prev => ({
              ...prev,
              progress: Math.round((received / total) * 100)
            }))
          }
        }
      }

      // 合并所有数据块
      const blob = new Blob(chunks)

      // 尝试使用 File System Access API
      if (supportsFileSystemAccess && showSaveDialog && typeof window !== 'undefined') {
        try {
          // @ts-ignore - File System Access API 可能不在类型定义中
          const fileHandle = await window.showSaveFilePicker({
            suggestedName: finalFilename,
            types: [
              {
                description: '数据集文件',
                accept: { 
                  'application/zip': ['.zip'],
                  'text/csv': ['.csv'],
                  '*/*': ['*'] 
                },
              },
            ],
          })

          const writable = await fileHandle.createWritable()
          await writable.write(blob)
          await writable.close()

          toast({
            title: "下载成功",
            description: `文件已保存到您选择的位置`,
          })
        } catch (fsError) {
          // 如果用户取消了对话框，提示用户
          if ((fsError as Error).name === 'AbortError') {
            toast({
              title: "下载已取消",
              description: "您取消了保存文件",
            })
            setDownloadState(prev => ({ ...prev, isDownloading: false }))
            return
          } else {
            console.warn('File System Access API 失败，使用传统下载:', fsError)
            toast({
              title: "保存位置选择失败",
              description: "将使用默认下载文件夹",
            })
            fallbackDownload(blob, finalFilename)
          }
        }
      } else {
        // 使用传统的下载方式
        if (!supportsFileSystemAccess) {
          toast({
            title: "浏览器不支持自定义保存位置",
            description: "文件将保存到默认下载文件夹",
          })
        }
        fallbackDownload(blob, finalFilename)
      }

      setDownloadState(prev => ({
        ...prev,
        isDownloading: false,
        progress: 100,
      }))

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '下载失败'
      setDownloadState({
        isDownloading: false,
        progress: 0,
        error: errorMessage,
      })

      toast({
        variant: "destructive",
        title: "下载失败",
        description: errorMessage,
      })
    }
  }

  // 大文件直接下载方式
  const directDownload = (url: string, filename: string) => {
    if (typeof document === 'undefined') {
      console.error('Document is not available in server environment')
      return
    }

    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)

    setDownloadState({
      isDownloading: false,
      progress: 100,
      error: null,
    })

    toast({
      title: "下载已开始",
      description: `大文件 ${filename} 将直接下载到默认文件夹`,
    })
  }

  // 传统下载方式（自动下载到默认下载文件夹）
  const fallbackDownload = (blob: Blob, filename: string) => {
    if (typeof document === 'undefined') {
      console.error('Document is not available in server environment')
      return
    }

    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)

    toast({
      title: "下载成功",
      description: `文件已保存到默认下载文件夹`,
    })
  }

  // 下载数据集
  const downloadDataset = async (datasetId: string | number) => {
    const url = `/api/datasets/download?id=${datasetId}`
    
    try {
      // 首先获取文件信息
      const infoResponse = await fetch('/api/datasets/download', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ datasetId: datasetId.toString() }),
      })

      if (!infoResponse.ok) {
        throw new Error('获取文件信息失败')
      }

      const fileInfo = await infoResponse.json()
      
      if (!fileInfo.success) {
        throw new Error(fileInfo.message || '获取文件信息失败')
      }

      // 开始下载
      await downloadFile(url, {
        filename: fileInfo.filename,
        showSaveDialog: true,
      })

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '下载失败'
      setDownloadState({
        isDownloading: false,
        progress: 0,
        error: errorMessage,
      })

      toast({
        variant: "destructive",
        title: "下载失败",
        description: errorMessage,
      })
    }
  }

  return {
    downloadState,
    downloadFile,
    downloadDataset,
    supportsFileSystemAccess,
  }
} 