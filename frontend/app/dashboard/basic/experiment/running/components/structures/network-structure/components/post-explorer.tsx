"use client";

import { useState, useMemo, useEffect } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ThumbsUp, MessageCircle, Search, X, User, MessageSquare, Newspaper, Users } from "lucide-react";
import { FrontendExperiment, FrontendActor } from "@/app/dashboard/basic/experiment/running/lib/adapters/types";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Separator } from "@/components/ui/separator";
import { PostCard, Post, Reply } from './post-card'; // 导入共享组件和类型

interface PostExplorerProps {
  experiment: FrontendExperiment | null;
  isOpen: boolean;
  onClose: () => void;
}

export const PostExplorer: React.FC<PostExplorerProps> = ({ experiment, isOpen, onClose }) => {
  const [allPosts, setAllPosts] = useState<Post[]>([]);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [selectedActor, setSelectedActor] = useState<FrontendActor | null>(null);
  const [actorFilter, setActorFilter] = useState<'authored' | 'feed'>('authored');
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    if (!isOpen) { // 关闭时重置状态
      setSelectedPost(null);
      setSelectedActor(null);
      setSearchTerm("");
    } else { // 打开时重新计算帖子
      const postMap = new Map<string, Post>();
      experiment?.ticks.forEach(tick => {
        Object.values(tick.structure?.posts || {}).forEach((post: any) => postMap.set(post.post_id, post));
        if (tick.structure?.feed) {
          Object.values(tick.structure.feed).forEach((feedPosts: any) => (feedPosts as Post[]).forEach(post => postMap.set(post.post_id, post)));
        }
      });
      setAllPosts(Array.from(postMap.values()));
    }
  }, [isOpen, experiment]);

  // 数据过滤逻辑
  const filteredPosts = useMemo(() => {
    let posts = allPosts;
    if (selectedActor) {
      if (actorFilter === 'authored') {
        posts = posts.filter(p => p.author_id === selectedActor.id);
      } else { // 'feed'
        const actorFeeds = new Set<string>();
        experiment?.ticks.forEach(tick => {
            const feedForActor = tick.structure?.feed?.[selectedActor.id] || [];
            (feedForActor as Post[]).forEach(p => actorFeeds.add(p.post_id));
        });
        posts = posts.filter(p => actorFeeds.has(p.post_id));
      }
    }

    if (searchTerm) {
      const lowerCaseSearchTerm = searchTerm.toLowerCase();
      posts = posts.filter(post =>
        post.content.toLowerCase().includes(lowerCaseSearchTerm) ||
        post.author_id.toLowerCase().includes(lowerCaseSearchTerm)
      );
    }

    return posts.sort((a, b) => b.created_tick - a.created_tick);
  }, [allPosts, selectedActor, actorFilter, searchTerm, experiment?.ticks]);

  // 如果中间列表的帖子因为过滤条件变化而不再包含当前选中的帖子，则取消选中
  useEffect(() => {
    if (selectedPost && !filteredPosts.find(p => p.post_id === selectedPost.post_id)) {
      setSelectedPost(null);
    }
  }, [filteredPosts, selectedPost]);

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-[95vw] w-[95vw] h-[90vh] flex flex-col p-0 gap-0">
        <div className="flex flex-col h-full">
          {/* Top Bar */}
          <header className="flex items-center justify-between p-3 border-b bg-muted/40 shrink-0">
            <h2 className="text-xl font-bold flex items-center gap-3"><Newspaper className="h-6 w-6"/>帖子浏览器</h2>
            <div className="relative w-1/3">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                <Input placeholder="搜索内容或作者..." className="pl-10 h-10" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                {searchTerm && <Button variant="ghost" size="icon" className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8" onClick={() => setSearchTerm('')}><X className="h-4 w-4"/></Button>}
            </div>
            <div>{/* 空白div用于布局 */}</div>
          </header>

          <div className="flex-1 grid grid-cols-12 overflow-hidden">
            {/* Left Panel: Actors */}
            <aside className="col-span-3 border-r flex flex-col">
              <div className="p-3 border-b">
                <h3 className="text-lg font-semibold flex items-center gap-2"><Users className="h-5 w-5"/> 用户</h3>
              </div>
              <ScrollArea className="flex-1">
                <div className="p-2 space-y-1">
                  {/* "全部用户"选项 */}
                  <div
                    onClick={() => setSelectedActor(null)}
                    className={`flex items-center gap-2 p-2 rounded-md cursor-pointer transition-colors ${!selectedActor ? 'bg-primary/20' : 'hover:bg-muted/50'}`}
                  >
                    <Avatar className="h-8 w-8"><AvatarFallback><Users className="h-5 w-5"/></AvatarFallback></Avatar>
                    <span className="text-sm font-semibold">全部用户</span>
                  </div>
                  <Separator />
                  {experiment?.actors.map(actor => (
                    <div
                      key={actor.id}
                      onClick={() => setSelectedActor(actor)}
                      className={`flex items-center gap-2 p-2 rounded-md cursor-pointer transition-colors ${selectedActor?.id === actor.id ? 'bg-primary/20' : 'hover:bg-muted/50'}`}
                    >
                      <Avatar className="h-8 w-8"><AvatarImage src={`https://api.dicebear.com/7.x/pixel-art/svg?seed=${actor.id}`} /><AvatarFallback>{actor.id.slice(0, 2)}</AvatarFallback></Avatar>
                      <span className="text-sm font-medium truncate">{actor.attrs?.name || actor.id}</span>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </aside>

            {/* Middle Panel: Post List */}
            <main className="col-span-5 border-r flex flex-col min-h-0">
              <div className="p-3 border-b flex justify-between items-center shrink-0">
                <h3 className="text-lg font-semibold flex items-center gap-2">帖子 ({filteredPosts.length})</h3>
                {selectedActor && (
                  <ToggleGroup type="single" value={actorFilter} onValueChange={(v: 'authored' | 'feed' | '') => v && setActorFilter(v as 'authored' | 'feed')} size="sm">
                    <ToggleGroupItem value="authored">发布的</ToggleGroupItem>
                    <ToggleGroupItem value="feed">信息流</ToggleGroupItem>
                  </ToggleGroup>
                )}
              </div>
              <ScrollArea className="flex-1 bg-muted/20">
                <div className="p-3">
                  {filteredPosts.length > 0 ?
                    filteredPosts.map(post => <PostCard key={post.post_id} post={post} isSelected={selectedPost?.post_id === post.post_id} onSelect={() => setSelectedPost(post)} />)
                    : <div className="text-center text-muted-foreground mt-20 p-4">没有找到匹配的帖子。</div>
                  }
                </div>
              </ScrollArea>
            </main>

            {/* Right Panel: Details */}
            <aside className="col-span-4 flex flex-col">
              <div className="p-3 border-b shrink-0">
                <h3 className="text-lg font-semibold flex items-center gap-2"><MessageSquare className="h-5 w-5"/>帖子详情</h3>
              </div>
              <ScrollArea className="flex-1">
                <div className="p-4">
                  {selectedPost ? (
                    <Card>
                      <CardHeader className="flex flex-row items-center gap-3 p-4">
                          <Avatar className="h-10 w-10"><AvatarImage src={`https://api.dicebear.com/7.x/pixel-art/svg?seed=${selectedPost.author_id}`} /><AvatarFallback>{selectedPost.author_id.slice(0, 2)}</AvatarFallback></Avatar>
                          <div>
                            <p className="font-semibold text-base">@{selectedPost.author_id}</p>
                            <p className="text-sm text-muted-foreground">Step: {selectedPost.created_tick}</p>
                          </div>
                      </CardHeader>
                      <CardContent className="p-4 pt-0">
                          <p className="text-base mb-4 whitespace-pre-wrap">{selectedPost.content}</p>
                          <Separator/>
                          <h4 className="font-semibold my-3">回复 ({selectedPost.replies.length})</h4>
                           {selectedPost.replies.length > 0 ? (
                            <div className="space-y-3">
                              {selectedPost.replies.map(reply => (
                                <div key={reply.reply_id} className="flex items-start gap-3">
                                  <Avatar className="h-8 w-8 mt-1"><AvatarImage src={`https://api.dicebear.com/7.x/pixel-art/svg?seed=${reply.author_id}`} /><AvatarFallback>{reply.author_id.slice(0,2)}</AvatarFallback></Avatar>
                                  <div className="bg-muted/50 p-2 rounded-lg w-full">
                                    <p className="text-sm font-semibold">@{reply.author_id} <span className="text-xs text-muted-foreground font-normal ml-2">Step: {reply.created_tick}</span></p>
                                    <p className="text-sm mt-1">{reply.content}</p>
                                  </div>
                                </div>
                              ))}
                            </div>
                           ) : <p className="text-sm text-muted-foreground mt-2">暂无回复</p>}
                      </CardContent>
                    </Card>
                  ) : <div className="text-center text-muted-foreground mt-20 p-4">在左侧选择一位用户，或在中间选择一篇帖子以查看详情。</div>}
                </div>
              </ScrollArea>
            </aside>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};