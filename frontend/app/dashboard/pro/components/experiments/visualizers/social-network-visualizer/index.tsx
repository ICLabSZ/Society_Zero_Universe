"use client";

import React, { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { NetworkStructureProps } from './types';
import { useStableGraphData } from './useStableGraphData';
import { Skeleton } from '@/components/ui/skeleton';

// 使用专用的客户端组件间接导入，彻底解决SSR问题
const ForceGraph2D = dynamic(() => import('./force-graph').then(mod => mod.ForceGraph2D), {
  ssr: false,
  loading: () => <Skeleton className="w-full h-full" />
});

export const SocialNetworkVisualizer: React.FC<NetworkStructureProps> = ({
  experiment,
  currentTick,
  interaction,
}) => {
  const [isMounted, setIsMounted] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [graphWidth, setGraphWidth] = useState(0);
  const [graphHeight, setGraphHeight] = useState(0);
  const isFirstRenderRef = useRef(true);

  const [selectedNodeId, setSelectedNodeId] = useState<string | undefined>(interaction?.selectedActorId);

  const { nodes, links } = useStableGraphData(experiment, currentTick);

  useEffect(() => {
    if (interaction?.selectedActorId !== selectedNodeId) {
      setSelectedNodeId(interaction?.selectedActorId);
    }
  }, [interaction?.selectedActorId, selectedNodeId]);

  useEffect(() => {
    // A-Frame依赖于window对象，必须在客户端挂载后才动态导入
    import('aframe');
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (containerRef.current) {
      setGraphWidth(containerRef.current.clientWidth);
      setGraphHeight(containerRef.current.clientHeight);
    }
    const handleResize = () => {
      if (containerRef.current) {
        setGraphWidth(containerRef.current.clientWidth);
        setGraphHeight(containerRef.current.clientHeight);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const cooldownTicks = isFirstRenderRef.current ? 100 : 0;

  useEffect(() => {
    if (isFirstRenderRef.current && nodes.length > 0) {
      isFirstRenderRef.current = false;
    }
  }, [nodes.length]);

  if (!isMounted) {
    return <Skeleton className="w-full h-full" />;
  }

  return (
    <div className="w-full h-full bg-muted/10" ref={containerRef}>
      <ForceGraph2D
        width={graphWidth}
        height={graphHeight}
        graphData={{ nodes, links }}
        nodeLabel="name"
        nodeAutoColorBy="group"
        linkDirectionalArrowLength={3.5}
        linkDirectionalArrowRelPos={1}
        linkDirectionalParticles={0}
        linkDirectionalParticleSpeed={0.005}
        cooldownTicks={cooldownTicks}
        onNodeClick={(node: any) => {
          if (interaction?.onActorSelect && node.id) {
            interaction.onActorSelect(node.id.toString());
          }
        }}
        nodeCanvasObject={(node: any, ctx: CanvasRenderingContext2D, globalScale: number) => {
          if (typeof node.x !== 'number' || typeof node.y !== 'number') return;

          const label = node.name || node.id;
          const fontSize = 12/globalScale;
          ctx.font = `${fontSize}px Sans-Serif`;
          const textWidth = ctx.measureText(label).width;
          const bckgDimensions = [textWidth, fontSize].map(n => n + fontSize * 0.2);

          ctx.fillStyle = node.color || 'rgba(0, 132, 255, 0.8)';
          ctx.beginPath();
          ctx.arc(node.x, node.y, 5, 0, 2 * Math.PI, false);
          ctx.fill();

          const isSelected = node.id === interaction?.selectedActorId || node.id === selectedNodeId;
          if (isSelected) {
            ctx.strokeStyle = '#5D87FF';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.fillStyle = 'rgba(93, 135, 255, 0.2)';
            ctx.beginPath();
            ctx.arc(node.x, node.y, 10, 0, 2 * Math.PI, false);
            ctx.fill();
          }

          ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
          ctx.fillRect(
            node.x - bckgDimensions[0] / 2,
            node.y + 5,
            bckgDimensions[0],
            bckgDimensions[1]
          );
          ctx.fillStyle = 'black';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, node.x, node.y + 5 + fontSize / 2);
        }}
      />
    </div>
  );
};
