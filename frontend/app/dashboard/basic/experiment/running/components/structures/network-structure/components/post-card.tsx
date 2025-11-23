"use client";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ThumbsUp, MessageCircle } from "lucide-react";

// 定义更明确的 Post 和 Reply 类型
export interface Reply {
  reply_id: string;
  author_id: string;
  content: string;
  created_tick: number;
}
export interface Post {
  post_id: string;
  author_id: string;
  content: string;
  created_tick: number;
  likes: string[];
  replies: Reply[];
}

interface PostCardProps {
    post: Post;
    onSelect?: () => void;
    onAuthorClick?: (authorId: string) => void;
    isSelected?: boolean;
    getAuthorDisplayName?: (authorId: string) => string;
}

// 帖子卡片组件
export const PostCard = ({ post, onSelect, onAuthorClick, isSelected, getAuthorDisplayName }: PostCardProps) => {
  const displayName = getAuthorDisplayName?.(post.author_id) || post.author_id;

  return (
    <Card
    className={`mb-2 shadow-sm transition-all cursor-pointer ${isSelected ? 'border-primary ring-2 ring-primary' : 'hover:shadow-md'}`}
    onClick={onSelect}
  >
    <CardHeader className="flex flex-row items-center gap-3 p-3">
      <Avatar className="h-9 w-9 cursor-pointer" onClick={(e) => { e.stopPropagation(); onAuthorClick?.(post.author_id); }}>
          <AvatarImage src={`https://api.dicebear.com/7.x/pixel-art/svg?seed=${post.author_id}`} />
          <AvatarFallback>{post.author_id.slice(0, 2)}</AvatarFallback>
      </Avatar>
      <div>
        <p
            className="font-semibold text-sm cursor-pointer hover:underline"
            onClick={(e) => { e.stopPropagation(); onAuthorClick?.(post.author_id); }}
        >
            {displayName}
        </p>
        <p className="text-xs text-muted-foreground">@{post.author_id} • Step: {post.created_tick}</p>
      </div>
    </CardHeader>
    <CardContent className="p-3 pt-0">
      <p className="text-sm text-gray-800 line-clamp-4 mb-3">{post.content}</p>
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5"><ThumbsUp className="h-4 w-4" /> {post.likes.length}</div>
        <div className="flex items-center gap-1.5"><MessageCircle className="h-4 w-4" /> {post.replies.length}</div>
      </div>
    </CardContent>
  </Card>
  );
};