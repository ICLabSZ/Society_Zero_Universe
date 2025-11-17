import React from 'react';
import { Button } from "@/components/ui/button";
import { Rss } from "lucide-react";
import { StructureUIConfig, DetailPanelTab } from '../types';
import { PostExplorer } from './components/post-explorer';
import { ActorFeedPanel } from './components/actor-feed-panel';

export const networkUIConfig: StructureUIConfig = {
  // 1. 定义要在ControlBar中展示的按钮
  controlBarItems: ({ requestModal }) => (
    <Button variant="outline" size="sm" onClick={() => requestModal('postExplorer')}>
      <Rss className="h-4 w-4 mr-2" />
      帖子浏览器
    </Button>
  ),

  // 2. 定义此Structure拥有的模态框
  modals: ({ experiment, activeModal, closeModal }) => (
    <PostExplorer
      experiment={experiment}
      isOpen={activeModal === 'postExplorer'}
      onClose={closeModal}
    />
  ),

  // 3. 定义要添加到DetailPanel的额外Tab
  detailPanelTabs: [
    {
      id: 'feed',
      label: '信息流',
      icon: Rss,
      content: ({ experiment, currentTick, selectedActor, onActorSelect }) => {
          const feedData = experiment?.ticks
              ?.find(t => t.number == currentTick)
              ?.structure?.feed?.[selectedActor?.id || ''] || [];

          const handleAuthorClick = (authorId: string) => {
            const author = experiment?.actors.find(a => a.id == authorId) || null;
            if (onActorSelect) {
                onActorSelect(author);
            }
          };
        console.log({
            "currentTick": currentTick,
            "selectedActor": selectedActor,
            "feedData": feedData,
            "experiment": experiment,
          });
          return <ActorFeedPanel posts={feedData} onAuthorClick={handleAuthorClick} />;
      }
    }
  ]
};