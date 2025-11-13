"use client"

import { ScheduleCanvasWithProvider } from './ScheduleCanvas';
import { Badge } from '@/components/ui/badge';
import type { Schedule } from '@/app/dashboard/pro/lib/schedule/types';
interface ScheduleViewProps {
  schedule?: Schedule;
}

export function ScheduleView({ schedule }: ScheduleViewProps) {
  // 如果没有schedule，显示空状态
  if (!schedule) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-muted/20">
        <div className="text-center space-y-3">
          <div className="text-muted-foreground text-lg">
            暂无实验流程
          </div>
          <div className="text-muted-foreground/60 text-sm">
            请选择一个实验流程以查看详情
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full w-full flex flex-col">
      {/* 顶部信息栏 */}
      <div className="p-4 border-b bg-background/95 backdrop-blur">
        <h2 className="text-2xl font-bold">{schedule.name || schedule.id}</h2>
        {schedule.desc && (
          <p className="text-sm text-muted-foreground mt-1">{schedule.desc}</p>
        )}
        <div className="flex gap-2 mt-2">
          <Badge variant="outline">{schedule.nodes.length} 个环节</Badge>
        </div>
      </div>

      {/* 画布区域 */}
      <div className="flex-1">
        <ScheduleCanvasWithProvider schedule={schedule} />
      </div>
    </div>
  );
}
