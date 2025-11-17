import { FrontendExperiment } from "@/app/dashboard/basic/experiment/running/lib/adapters/types";
import { ActorData, PolygonData, CircleData, PolylineData } from "./types";
import { wgs84togcj02 } from "@/app/dashboard/basic/experiment/running/lib/utils/coordinate";

// 数据转换函数：将后端数据转换为CityStructure所需的数据格式
export const transformDataForCityStructure = (experiment: FrontendExperiment, currentTick: number) => {
  const currentTickData = experiment.ticks?.find(t => t.number === currentTick);

  const actors: ActorData[] = experiment.actors.map(actor => {
    const actorState = currentTickData?.actorStates?.[actor.id];
    const lnglat = actorState?.params?.lnglat || actor.params?.lnglat;

    return {
      id: actor.id,
      name: actor.attrs?.name || actor.role,
      lnglat: { lng: lnglat?.[0] ?? 0, lat: lnglat?.[1] ?? 0 }, // 注意：后端是[lat, lng]，前端地图通常用[lng, lat]
      say: actorState?.say,
      icon: 'person', // 可根据actor.type进行映射
    };
  }).filter(actor => actor.lnglat.lng !== 0 && actor.lnglat.lat !== 0); // 过滤掉没有位置信息的actor

  // 将actor的经纬度转换为GCj02
  actors.forEach(actor => {
    const lnglat = wgs84togcj02(actor.lnglat.lng, actor.lnglat.lat);
    actor.lnglat = { lng: lnglat.lng, lat: lnglat.lat };
  });


  // 示例 Overlays - 将来可以从实验配置中读取
  const polygons: PolygonData[] = [
    {
      id: 'district-1',
      path: [
        { lat: 39.92, lng: 116.38 },
        { lat: 39.92, lng: 116.40 },
        { lat: 39.90, lng: 116.40 },
        { lat: 39.90, lng: 116.38 },
      ],
      label: '核心区域',
      style: { fillColor: 'blue', fillOpacity: 0.1, strokeColor: 'blue' }
    }
  ];

  const circles: CircleData[] = [];
  if (currentTickData?.worldParams?.map_circles) {
    const mapCircles = currentTickData.worldParams.map_circles;
    console.log("mapCircles", mapCircles)
    console.log("currentTickData", currentTickData)
    // 确保 mapCircles 是数组
    if (Array.isArray(mapCircles)) {
      mapCircles.forEach((circle: { center: [number, number], radius: number }) => {
          const center = wgs84togcj02(circle.center[0], circle.center[1]);
        circles.push({
          id: 'map_circle_' + Math.random().toString(36).substring(2, 15),
          center: { lat: center.lat, lng: center.lng },
          radius: circle.radius,
          style: { fillColor: 'rgba(135, 206, 250, 0.2)', strokeColor: 'rgba(30, 144, 255, 0.6)'}
        });
      });

    }


  }


  const polylines: PolylineData[] = [];

  return { actors, overlays: { polygons, circles, polylines } };
};