/** @format */

"use client"

import { Loader2, X } from "lucide-react"
import {
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import * as DialogPrimitive from '@radix-ui/react-dialog'

interface LoadingDialogProps {
    open: boolean
    title?: string
    description?: string
    onClose?: () => void
    children?: React.ReactNode
    isMobile?: boolean
}

export function LoadingDialog({
    open,
    title = "正在创建新项目",
    description = "请稍候，系统正在为您准备中...",
    onClose,
    children,
    isMobile = false,
}: LoadingDialogProps) {
    return (
        <DialogPrimitive.Root open={open}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Content
                    className={`data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed top-[50%] left-[50%] translate-x-[-50%] translate-y-[-50%] z-50 gap-4 rounded-lg border bg-slate-100 dark:bg-slate-800 p-6 shadow-lg duration-200 ${
                        isMobile ? 'mx-4 max-w-[calc(100vw-2rem)]' : 'w-full max-w-md'
                    }`}
                    style={{
                        marginTop: isMobile ? 'env(safe-area-inset-top)' : 'auto',
                        marginBottom: isMobile ? 'env(safe-area-inset-bottom)' : 'auto',
                    }}
                    onInteractOutside={(e) => e.preventDefault()}
                >
                    <DialogHeader>
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                {!children && <Loader2 className="h-6 w-6 animate-spin text-primary" />}
                                <DialogTitle className="text-lg">{title}</DialogTitle>
                            </div>
                            {onClose && (
                                <button
                                    onClick={onClose}
                                    className="rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground"
                                >
                                    <X className="h-4 w-4" />
                                    <span className="sr-only">关闭</span>
                                </button>
                            )}
                        </div>
                    </DialogHeader>
                    {children ? children : (
                    <div className="text-center py-4">
                        <div className="flex flex-col items-center gap-3">
                            <div className="flex gap-1">
                                <div className="w-2 h-2 bg-primary rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                                <div className="w-2 h-2 bg-primary rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                                <div className="w-2 h-2 bg-primary rounded-full animate-bounce"></div>
                            </div>
                            <DialogDescription className="text-sm text-muted-foreground">
                                {description}
                            </DialogDescription>
                        </div>
                    </div>
                )}

                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    )
}