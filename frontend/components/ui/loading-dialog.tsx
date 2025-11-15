/** @format */

"use client"

import { Loader2 } from "lucide-react"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"

interface LoadingDialogProps {
    open: boolean
    title?: string
    description?: string
}

export function LoadingDialog({
    open,
    title = "正在创建新项目",
    description = "请稍候，系统正在为您准备中..."
}: LoadingDialogProps) {
    return (
        <Dialog open={open}>
            <DialogContent className="sm:max-w-md bg-slate-100 dark:bg-slate-800">
                <DialogHeader>
                    <div className="flex items-center gap-3">
                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        <DialogTitle className="text-lg">{title}</DialogTitle>
                    </div>
                </DialogHeader>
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
                
            </DialogContent>
        </Dialog>
    )
}