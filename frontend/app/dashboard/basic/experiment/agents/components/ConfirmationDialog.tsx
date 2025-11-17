import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

export interface DialogInfo {
  title: string
  message: string
  onConfirm: () => void
  onCancel?: () => void
  confirmText?: string
  cancelText?: string
}

interface ConfirmationDialogProps {
  dialogInfo: DialogInfo | null
  onOpenChange: (open: boolean) => void
}

export const ConfirmationDialog = ({ dialogInfo, onOpenChange }: ConfirmationDialogProps) => {
  if (!dialogInfo) return null

  const handleCancel = () => {
    if (dialogInfo.onCancel) {
      dialogInfo.onCancel();
    } else {
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={true} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{dialogInfo.title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-gray-600">{dialogInfo.message}</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={handleCancel}>
              {dialogInfo.cancelText || "取消"}
            </Button>
            <Button onClick={dialogInfo.onConfirm} variant="destructive">
              {dialogInfo.confirmText || "确认"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}