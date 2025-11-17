"use client";

import React, { useState, useMemo } from 'react';
import { PlainStructureProps } from './types';
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Timeline } from './components/timeline';
import { ActorCard } from './components/actor-card';
import { ScrollArea } from '@/components/ui/scroll-area';

export const PlainStructure: React.FC<PlainStructureProps> = ({
  experiment,
  currentTick,
  interaction,
}) => {
  const [activeTab, setActiveTab] = useState<string>('actors');

  const actorCards = useMemo(() => {
    const currentTickData = experiment.ticks.find(t => t.number === currentTick);

    return experiment.actors.map(actor => {
      const actorState = currentTickData?.actorStates?.[actor.id];

      // 合并基础信息和当前tick的状态
      return {
        id: actor.id,
        name: actor.name,
        role: actor.role,
        say: actorState?.say ?? actor.say, // 优先使用tick数据，否则回退
        attrs: actorState?.attrs ?? actor.attrs,
        params: actorState?.params ?? actor.params,
        isSelected: actor.id === interaction?.selectedActorId
      };
    });
  }, [experiment.actors, experiment.ticks, currentTick, interaction?.selectedActorId]);

  const timelineEvents = useMemo(() => {
    return experiment.ticks
      .filter(tick => tick.broadcastMessage)
      .map(tick => ({
        tick: tick.number,
        description: tick.broadcastMessage || "No message",
        type: 'important' as const
      }));
  }, [experiment.ticks]);

  const handleActorSelect = (actorId: string) => {
    if (interaction?.onActorSelect) {
      interaction.onActorSelect(actorId);
    }
  };

  return (
    <div className="w-full h-full p-4 overflow-hidden flex flex-col bg-muted/20">
      <Tabs defaultValue="actors" className="flex-grow flex flex-col overflow-hidden">
        <TabsList className="grid grid-cols-2 w-full sm:w-80">
          <TabsTrigger value="actors">Actors View</TabsTrigger>
          <TabsTrigger value="timeline">Timeline View</TabsTrigger>
        </TabsList>
        <TabsContent value="actors" className="flex-grow mt-4 overflow-hidden">
            <ScrollArea className="h-full pr-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
                {actorCards.map(actor => (
                  <ActorCard
                    key={actor.id}
                    actor={actor}
                    onSelect={() => handleActorSelect(actor.id)}
                  />
                ))}
              </div>
            </ScrollArea>
        </TabsContent>
        <TabsContent value="timeline" className="flex-grow mt-4 overflow-hidden">
          <Card className="h-full">
            <ScrollArea className="h-full">
              <CardContent className="pt-6 px-6">
                <Timeline
                  events={timelineEvents}
                  currentTick={currentTick}
                />
              </CardContent>
            </ScrollArea>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};