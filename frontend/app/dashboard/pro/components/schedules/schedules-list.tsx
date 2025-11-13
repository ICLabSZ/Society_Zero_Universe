/** @format */

"use client"

import type { ScheduleSummary } from "@/src/types/schedules"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Trash2, Workflow } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export interface SchedulesListProps {
  schedules: ScheduleSummary[]
  isLoading: boolean
  onCreate: () => void
  onOpen: (name: string) => void
  onDelete: (name: string) => void
  hideHeader?: boolean
}

export function SchedulesList({
  schedules,
  isLoading,
  onCreate,
  onOpen,
  onDelete,
  hideHeader = false,
}: SchedulesListProps) {
  const hasItems = Array.isArray(schedules) && schedules.length > 0
  const containerClasses = cn("flex h-full flex-col space-y-6 p-6", hideHeader && "pt-0 mt-2")

  const renderLoadingSkeleton = () => (
    <div className='grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3'>
      {Array.from({ length: 3 }).map((_, index) => (
        <Skeleton key={index} className='h-48 rounded-lg' />
      ))}
    </div>
  )

  return (
    <div className={containerClasses}>
      {!hideHeader && (
        <div className='flex items-center justify-between'>
          <div>
            <h2 className='text-2xl font-bold'>实验流程</h2>
            <p className='text-sm text-muted-foreground'>管理调度流程，支持结构化编辑与可视化查看</p>
          </div>
        </div>
      )}

      {!hasItems && isLoading ? (
        renderLoadingSkeleton()
      ) : hasItems ? (
        <div className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch overflow-auto pb-6'>
          {schedules.map((item) => (
            <Card key={item.id} className='hover:shadow h-full flex flex-col'>
              <CardHeader>
                <CardTitle className='flex items-center gap-2'>
                  <span className='truncate'>{item.name}</span>
                  <div className='ml-auto'>
                    <Button
                      variant='ghost'
                      size='icon'
                      className='text-destructive hover:text-destructive'
                      onClick={() => onDelete(item.name)}
                    >
                      <Trash2 className='h-4 w-4' />
                    </Button>
                  </div>
                </CardTitle>
              </CardHeader>
              <CardContent className='flex-1 flex flex-col justify-between'>
                <div className='mt-4'>
                  <Button size='sm' className='w-full' onClick={() => onOpen(item.name)}>打开</Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
		<div className="flex h-full items-center justify-center">
			<div className="flex flex-col items-center text-center p-8 max-w-md space-y-6">
				<div className="text-muted-foreground/50">
					<Workflow size={64} />
				</div>
				<div className="space-y-2">
					<h2 className="text-xl font-semibold">暂无实验流程</h2>
					<p className="text-muted-foreground text-sm">
						与AI沟通一下吧
					</p>
				</div>
			</div>
		</div>
      )}
    </div>
  )
}
