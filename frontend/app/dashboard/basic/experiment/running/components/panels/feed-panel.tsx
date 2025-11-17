"use client";

import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { ThumbsUp, MessageSquare, User, Tag } from "lucide-react";

// 单个帖子的数据结构，与后端 pydantic模型对应
interface Post {
  post_id: string;
  author_id: string;
  content: string;
  tags: string[];
  created_tick: number;
  likes: string[];
  replies: any[]; // 假设 replies 也是一个数组
  votes: any[];   // 假设 votes 也是一个数组
  // 可能由推荐系统添加的附加分数字段
  score?: number;
}

interface FeedPanelProps {
  posts: Post[];
  // 点击作者时的回调
  onAuthorClick?: (authorId: string) => void;
}

export function FeedPanel({ posts, onAuthorClick }: FeedPanelProps) {
  if (!posts || posts.length === 0) {
    return (
      <Card className="shadow-sm hover:shadow-md transition-shadow">
        <CardHeader>
          <CardTitle className="text-sm">信息流</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center text-muted-foreground py-8">
            当前Tick没有为该Actor生成信息流。
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="shadow-sm hover:shadow-md transition-shadow">
      <CardHeader>
        <CardTitle className="text-sm">为你推荐</CardTitle>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-96 pr-4">
          <div className="space-y-4">
            {posts.map((post) => (
              <div key={post.post_id} className="p-3 bg-muted/50 rounded-lg space-y-2 text-xs transition-colors hover:bg-muted">
                {/* 帖子内容 */}
                <p className="text-foreground">{post.content}</p>

                {/* 作者和标签信息 */}
                <div className="flex items-center justify-between text-muted-foreground">
                    <div
                        className="flex items-center gap-1 cursor-pointer hover:text-primary"
                        onClick={() => onAuthorClick && onAuthorClick(post.author_id)}
                    >
                        <User className="h-3 w-3" />
                        <span>{post.author_id.substring(0, 8)}...</span>
                    </div>
                    {post.tags.length > 0 && (
                        <div className="flex items-center gap-1">
                            <Tag className="h-3 w-3" />
                            {post.tags.join(', ')}
                        </div>
                    )}
                </div>

                {/* 互动统计 */}
                <div className="flex items-center gap-4 pt-2 border-t border-border/50 text-muted-foreground">
                    <div className="flex items-center gap-1">
                        <ThumbsUp className="h-3 w-3" />
                        <span>{post.likes.length}</span>
                    </div>
                    <div className="flex items-center gap-1">
                        <MessageSquare className="h-3 w-3" />
                        <span>{post.replies.length}</span>
                    </div>
                    <div className="text-xs text-blue-500">
                        (Step: {post.created_tick})
                    </div>
                    {post.score !== undefined && (
                         <Badge variant="outline" className="text-xs">
                           Score: {post.score.toFixed(2)}
                         </Badge>
                    )}
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}