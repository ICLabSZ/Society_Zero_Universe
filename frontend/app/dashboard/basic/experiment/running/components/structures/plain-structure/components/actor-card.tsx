import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ActorCardItem } from '../types';
import { User } from "lucide-react";

interface ActorCardProps {
  actor: ActorCardItem;
  onSelect: () => void;
}

export const ActorCard: React.FC<ActorCardProps> = ({ actor, onSelect }) => {
  // 裁剪过长的文本
  const truncate = (text: string, length: number) => {
    return text.length > length ? text.substring(0, length) + '...' : text;
  };

  return (
    <Card
      className={`transition-all hover:shadow-md ${actor.isSelected ? 'ring-2 ring-primary shadow-lg' : ''}`}
      onClick={onSelect}
    >
      <CardHeader className="pb-2">
        <div className="flex justify-between items-start">
          <div>
            <CardTitle className="text-lg flex items-center">
              <User className="h-4 w-4 mr-2 text-muted-foreground" />
              {actor.name}
            </CardTitle>
            {/* <CardDescription>{actor.role}</CardDescription> */}
          </div>
          {/* <Badge variant="outline">{actor.id}</Badge>  */}
        </div>
      </CardHeader>
      <CardContent>
        <div className="text-sm">
          <p className="italic text-sm text-muted-foreground mb-3">"{truncate(actor.role, 100)}"</p>

          {/* 展示最多3个主要属性 */}
          {Object.entries(actor.attrs).slice(0, 4).map(([key, value]) => (
            <div key={key} className="flex justify-between text-xs mb-1">
              <span className="font-medium">{key}:</span>
              <span className="text-muted-foreground">{
                typeof value === 'string' ? truncate(value, 20) :
                typeof value === 'object' ? JSON.stringify(value).substring(0, 20) + '...' :
                String(value)
              }</span>
            </div>
          ))}
        </div>
      </CardContent>
      {/* <CardFooter className="pt-0 flex justify-end">
        <Button variant="ghost" size="sm">
          <Info className="h-3 w-3 mr-1" />
          详情
        </Button>
      </CardFooter> */}
    </Card>
  );
};