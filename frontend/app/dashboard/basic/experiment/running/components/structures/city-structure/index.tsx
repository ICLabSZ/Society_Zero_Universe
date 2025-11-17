"use client";

import React, { useMemo } from 'react';
import { ActorMarker } from './actor-marker';
import { CityStructureProps } from './types';
import { transformDataForCityStructure } from './utils';
import { Map, APILoader, Polygon, Circle, Polyline } from '@uiw/react-amap';

// AMap Key，建议从环境变量中获取
const AMAP_KEY = process.env.NEXT_PUBLIC_AMAP_KEY || "a477edf89d6571229f25884005c5eb81";

export const CityStructure: React.FC<CityStructureProps> = ({
  experiment,
  currentTick,
  mapConfig,
  interaction,
}) => {
  // Step 1: Memoize the expensive data transformation.
  // This ensures that we only re-calculate actor and overlay data when the experiment or tick changes.
  const { actors, overlays } = useMemo(
    () => transformDataForCityStructure(experiment, currentTick),
    [experiment, currentTick]
  );

  const handleActorSelect = (actorId: string) => {
    if (interaction?.onActorSelect) {
      const selectedActor = experiment.actors.find(a => a.id === actorId);
      if (selectedActor) {
        interaction.onActorSelect(selectedActor);
      }
    }
  };

  const defaultMapConfig = useMemo(() => ({
    center: [114.057868, 22.543099],
    zoom: 12,
    // mapStyle: 'amap://styles/normal',
  }), []);

  // Step 2: Memoize the final map configuration.
  // This creates a stable map configuration object, preventing the <Map> component
  // from re-rendering and resetting its view when parent components re-render.
  const finalMapConfig = useMemo(() => ({
    ...defaultMapConfig,
    ...mapConfig,
  }), [defaultMapConfig, mapConfig]);

  const pathArrToAmap = (path: {lng: number, lat: number}[]) => path.map(p => [p.lng, p.lat]);

  return (
    <div className="w-full h-full">
        <APILoader akey={AMAP_KEY} plugins={['AMap.PolygonEditor', 'AMap.CircleEditor']}>
            {/* @ts-ignore */}
            <Map {...finalMapConfig} viewMode="3D">
              {/* 1. 渲染所有 Actors */}
              {actors.map(actor => (
                <ActorMarker
                  key={actor.id}
                  data={actor}
                  isSelected={actor.id === interaction?.selectedActorId}
                  onClick={() => handleActorSelect(actor.id)}
                />
              ))}

              {/* 2. 渲染所有多边形 */}
              {overlays?.polygons?.map(poly => (
                // @ts-ignore
                <Polygon key={poly.id} path={pathArrToAmap(poly.path)} {...poly.style} />
              ))}

              {/* 3. 渲染所有圆形 */}
              {overlays?.circles?.map(circ => (
                 // @ts-ignore
                <Circle key={circ.id} center={pathArrToAmap([circ.center])[0]} radius={circ.radius} {...circ.style} />
              ))}

              {/* 4. 渲染所有路线 */}
              {overlays?.polylines?.map(line => (
                 // @ts-ignore
                <Polyline key={line.id} path={pathArrToAmap(line.path)} {...line.style} />
              ))}
            </Map>
        </APILoader>
    </div>
  );
};