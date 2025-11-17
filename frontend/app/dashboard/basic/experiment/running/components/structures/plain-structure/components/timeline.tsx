import React from 'react';
import { TimelineEvent } from '../types';
import { cn } from "@/lib/utils";
import { InfoIcon, AlertCircle, GitCommit } from 'lucide-react';

interface TimelineProps {
  events: TimelineEvent[];
  currentTick: number;
}

export const Timeline: React.FC<TimelineProps> = ({ events, currentTick }) => {
  if (!events || events.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-6 text-center">
        <GitCommit className="h-10 w-10 text-muted-foreground mb-4" />
        <p className="text-muted-foreground">暂无重要事件记录。</p>
        <p className="text-xs text-muted-foreground mt-1">时间线将展示实验过程中的全局广播和关键动态。</p>
      </div>
    );
  }

  // 按tick排序
  const sortedEvents = [...events].sort((a, b) => a.tick - b.tick);

  return (
    <div className="space-y-8 relative">
       <div className="absolute left-3.5 top-5 h-full w-px bg-muted-foreground/20 z-0" />
      {sortedEvents.map((event, index) => (
        <div key={`${event.tick}-${index}`} className="relative pl-8">

          <div
            className={cn(
              "absolute left-0 top-1 rounded-full p-1.5 flex items-center justify-center z-10",
              event.tick === currentTick
                ? "bg-primary text-primary-foreground ring-4 ring-primary/20"
                : event.type === 'important'
                  ? "bg-amber-500 text-white"
                  : "bg-muted text-muted-foreground"
            )}
          >
            {event.type === 'important' ? (
              <AlertCircle className="h-4 w-4" />
            ) : (
              <InfoIcon className="h-4 w-4" />
            )}
          </div>

          <div className={cn(
            "pt-1",
          )}>
            <div className="flex justify-between items-center mb-1">
              <span className="font-semibold text-sm">Tick {event.tick}</span>
              {event.tick === currentTick && (
                <span className="text-xs bg-primary/20 text-primary px-2 py-0.5 rounded-full font-medium">当前</span>
              )}
            </div>
            <p className="text-sm text-muted-foreground">{event.description}</p>
          </div>
        </div>
      ))}
    </div>
  );
};