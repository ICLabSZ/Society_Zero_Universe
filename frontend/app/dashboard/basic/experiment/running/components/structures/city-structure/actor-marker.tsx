import React from 'react';
import { Marker, InfoWindow, Text } from '@uiw/react-amap';
import { ActorData } from './types';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

interface ActorMarkerProps {
  data: ActorData;
  isSelected: boolean;
  onClick: () => void;
}

const getIconContent = (icon?: string) => {
    if (!icon || icon === 'person') {
        return (
            <Avatar className="h-8 w-8 border-2 border-white shadow-lg bg-white">
                <AvatarImage src="https://cdn-icons-png.flaticon.com/128/17701/17701286.png" />
                <AvatarFallback>A</AvatarFallback>
            </Avatar>
        )
    }
    return (
        <Avatar className="h-8 w-8 border-2 border-white shadow-lg">
            <AvatarImage src={icon} />
            <AvatarFallback>A</AvatarFallback>
        </Avatar>
    );
};


export const ActorMarker: React.FC<ActorMarkerProps> = ({ data, isSelected, onClick }) => {
    const position: [number, number] = [data.lnglat.lng, data.lnglat.lat];

    // 如果position的值，不是数字格式，则返回空
    if (isNaN(position[0]) || isNaN(position[1])) {
        console.log("position的值，不是数字格式", position)
        return <> </>
    }
    // console.log("data.lnglat", data.lnglat, position)
    // if (!data.lnglat) {
    //     console.log("缺少lnglat", data)
    // } else if(  data.lnglat.lng === undefined || data.lnglat.lat === undefined) {
    //     console.log("缺少lnglat，字段不正确", data)
    // }

    // if ) {
    //     console.log("缺少lnglat", data)
    // } else if(  data.lnglat.lng === undefined || data.lnglat.lat === undefined) {
    //     console.log("缺少lnglat，字段不正确", data)
    // }

  return (
    <>
      {/* @ts-ignore */}
      <Marker
        position={position}
        onClick={onClick}
        anchor="center-center"
        label={{content: data.name, direction: 'bottom', offset: [0, 5]}}
      >
        {getIconContent(data.icon)}
      </Marker>

      {/* Show name below the icon */}
      {/* {data.name && (
        // @ts-ignore
        <Text
            // className='w-20 h-20'
                  position={position}

            anchor="center-center"
            offset={[0, 20]} // Adjust offset to position the name below the icon
        >
            <div className="bg-white/70 rounded-md text-xs font-semibold shadow-sm backdrop-blur-sm">
                {data.name}
            </div>
        </Text>
      )} */}

      {/* Show speech bubble if 'say' attribute exists */}
      {data.say && (
        // @ts-ignore
              <InfoWindow
        position={position}

          isCustom
          offset={[0, -50]} // Adjust offset to position bubble above the icon
        >
          <div className="relative bg-white p-2 rounded-lg shadow-lg max-w-xs text-sm">
            <p>{data.say}</p>
            <div
              className="absolute left-1/2 -bottom-2 w-4 h-4 bg-white transform -translate-x-1/2 rotate-45"
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%)' }}
            ></div>
          </div>
        </InfoWindow>
      )}

      {/* Highlight selected actor */}
      {isSelected && (
        // @ts-ignore
        <Marker position={position} anchor="center-center">
             <div className="w-12 h-12 rounded-full bg-blue-500/30 animate-ping"></div>
        </Marker>
      )}
    </>
  );
};