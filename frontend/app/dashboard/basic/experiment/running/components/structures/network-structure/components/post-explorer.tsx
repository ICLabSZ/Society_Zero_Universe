"use client";

import { useState, useMemo, useEffect } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ThumbsUp, MessageCircle, X, User, MessageSquare, Newspaper, Users } from "lucide-react";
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
  const [mobileTab, setMobileTab] = useState('users');

  useEffect(() => {
    if (!isOpen) { // 关闭时重置状态
      setSelectedPost(null);
      setSelectedActor(null);
      setMobileTab('users');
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

  // 自动切换到详情页当选择帖子时
  useEffect(() => {
    if (selectedPost) {
      setMobileTab('details');
    }
  }, [selectedPost]);

  // 辅助函数：根据author_id获取用户信息
  const getActorById = (authorId: string): FrontendActor | undefined => {
    return experiment?.actors.find(actor => actor.id === authorId);
  };

  // 辅助函数：获取用户显示名称
  const getActorDisplayName = (authorId: string): string => {
    const actor = getActorById(authorId);
    return actor?.attrs?.name || authorId;
  };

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

    return posts.sort((a, b) => b.created_tick - a.created_tick);
  }, [allPosts, selectedActor, actorFilter, experiment?.ticks]);

  // 如果中间列表的帖子因为过滤条件变化而不再包含当前选中的帖子，则取消选中
  useEffect(() => {
    if (selectedPost && !filteredPosts.find(p => p.post_id === selectedPost.post_id)) {
      setSelectedPost(null);
    }
  }, [filteredPosts, selectedPost]);

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-[90vw] w-[85vw] h-[80vh] max-h-[80vh] lg:max-w-[85vw] lg:w-[75vw] lg:h-[75vh] lg:max-h-[75vh] flex flex-col p-0 gap-0 overflow-hidden">
        <div className="flex flex-col h-full">
          {/* Top Bar */}
          <header className="flex items-center justify-between p-3 border-b bg-muted/40 shrink-0">
            <h2 className="text-xl font-bold flex items-center gap-3"><Newspaper className="h-6 w-6"/>帖子浏览器</h2>
            <div className="hidden lg:block">{/* 空白div用于布局 */}</div>
          </header>

          {/* Desktop Layout */}
          <div className="hidden lg:flex flex-1 grid grid-cols-12 overflow-hidden">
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
            <main className="col-span-6 border-r flex flex-col min-h-0">
              <div className="p-3 border-b flex justify-between items-center shrink-0">
                <h3 className="text-lg font-semibold flex items-center gap-2">帖子 ({filteredPosts.length})</h3>
                {selectedActor && (
                  <ToggleGroup type="single" value={actorFilter} onValueChange={(v: 'authored' | 'feed' | '') => v && setActorFilter(v as 'authored' | 'feed')} size="sm">
                    <ToggleGroupItem value="authored" className="text-xs">发布的</ToggleGroupItem>
                    <ToggleGroupItem value="feed" className="text-xs">信息流</ToggleGroupItem>
                  </ToggleGroup>
                )}
              </div>
              <ScrollArea className="flex-1 bg-muted/20">
                <div className="p-3">
                  {filteredPosts.length > 0 ?
                    filteredPosts.map(post => <PostCard key={post.post_id} post={post} isSelected={selectedPost?.post_id === post.post_id} onSelect={() => setSelectedPost(post)} getAuthorDisplayName={getActorDisplayName} />)
                    : <div className="text-center text-muted-foreground mt-20 p-4">没有找到匹配的帖子。</div>
                  }
                </div>
              </ScrollArea>
            </main>

            {/* Right Panel: Details */}
            <aside className="col-span-3 flex flex-col">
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
                            <p className="font-semibold text-base">{getActorDisplayName(selectedPost.author_id)}</p>
                            <p className="text-xs text-muted-foreground">@{selectedPost.author_id} • Step: {selectedPost.created_tick}</p>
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
                                    <p className="text-sm font-semibold">{getActorDisplayName(reply.author_id)} <span className="text-xs text-muted-foreground font-normal ml-2">@{reply.author_id} • Step: {reply.created_tick}</span></p>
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

          {/* Mobile Layout */}
          <div className="lg:hidden flex-1 flex flex-col overflow-hidden">
            {/* Mobile Tab Headers */}
            <div className="flex p-3 border-b bg-muted/40 flex-shrink-0 gap-1">
              <button
                onClick={() => setMobileTab('users')}
                className={`flex flex-1 text-xs flex-col gap-1 py-3 px-2 rounded-lg transition-colors items-center justify-center border ${
                  mobileTab === 'users'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background hover:bg-muted border-border'
                }`}
              >
                <Users className="h-4 w-4" />
                <span>用户</span>
              </button>
              <button
                onClick={() => setMobileTab('posts')}
                className={`flex flex-1 text-xs flex-col gap-1 py-3 px-2 rounded-lg transition-colors items-center justify-center border ${
                  mobileTab === 'posts'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background hover:bg-muted border-border'
                }`}
              >
                <MessageSquare className="h-4 w-4" />
                <span>帖子</span>
              </button>
              <button
                onClick={() => selectedPost && setMobileTab('details')}
                disabled={!selectedPost}
                className={`flex flex-1 text-xs flex-col gap-1 py-3 px-2 rounded-lg transition-colors items-center justify-center border ${
                  mobileTab === 'details'
                    ? 'bg-primary text-primary-foreground border-primary'
                    : !selectedPost
                      ? 'opacity-50 cursor-not-allowed bg-background border-border'
                      : 'bg-background hover:bg-muted border-border'
                }`}
              >
                <Newspaper className="h-4 w-4" />
                <span>详情</span>
              </button>
            </div>

            {/* Mobile Content Area */}
            <div className="flex-1 overflow-hidden">
              {/* Users Tab */}
              {mobileTab === 'users' && (
                <div className="flex flex-col h-full">
                  <div className="p-2 border-b bg-muted/20 flex-shrink-0">
                    <h3 className="text-base font-semibold flex items-center gap-2">
                      <Users className="h-4 w-4"/>
                      <span>选择用户</span>
                    </h3>
                    {selectedActor && (
                      <div className="text-xs text-muted-foreground mt-1">
                        已选择: {selectedActor.attrs?.name || selectedActor.id}
                      </div>
                    )}
                  </div>
                  <ScrollArea className="flex-1">
                    <div className="p-2 space-y-1">
                      {/* "全部用户"选项 */}
                      <div
                        onClick={() => {
                          setSelectedActor(null);
                          setMobileTab('posts');
                        }}
                        className={`flex items-center gap-2 p-3 rounded-md cursor-pointer transition-colors ${!selectedActor ? 'bg-primary/20' : 'hover:bg-muted/50'}`}
                      >
                        <Avatar className="h-8 w-8"><AvatarFallback><Users className="h-5 w-5"/></AvatarFallback></Avatar>
                        <span className="text-sm font-semibold">全部用户</span>
                      </div>
                      <Separator />
                      {experiment?.actors.map(actor => (
                        <div
                          key={actor.id}
                          onClick={() => {
                            setSelectedActor(actor);
                            setMobileTab('posts');
                          }}
                          className={`flex items-center gap-3 p-3 rounded-md cursor-pointer transition-colors ${selectedActor?.id === actor.id ? 'bg-primary/20' : 'hover:bg-muted/50'}`}
                        >
                          <Avatar className="h-8 w-8"><AvatarImage src={`https://api.dicebear.com/7.x/pixel-art/svg?seed=${actor.id}`} /><AvatarFallback>{actor.id.slice(0, 2)}</AvatarFallback></Avatar>
                          <div className="flex-1 min-w-0">
                            <span className="text-sm font-medium block truncate">{actor.attrs?.name || actor.id}</span>
                            <span className="text-xs text-muted-foreground">{actor.id}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </div>
              )}

              {/* Posts Tab */}
              {mobileTab === 'posts' && (
                <div className="flex flex-col h-full">
                  <div className="p-2 border-b flex justify-between items-center shrink-0 bg-muted/20">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold">帖子 ({filteredPosts.length})</h3>
                      {selectedActor && (
                        <span className="text-xs text-muted-foreground">
                          {selectedActor.attrs?.name || selectedActor.id}
                        </span>
                      )}
                    </div>
                    {selectedActor && (
                      <ToggleGroup
                        type="single"
                        value={actorFilter}
                        onValueChange={(v: 'authored' | 'feed' | '') => v && setActorFilter(v as 'authored' | 'feed')}
                        size="sm"
                        className="h-7"
                      >
                        <ToggleGroupItem value="authored" className="text-xs px-2 py-1">发布的</ToggleGroupItem>
                        <ToggleGroupItem value="feed" className="text-xs px-2 py-1">信息流</ToggleGroupItem>
                      </ToggleGroup>
                    )}
                  </div>
                  <ScrollArea className="flex-1 bg-muted/10">
                    <div className="p-2">
                      {filteredPosts.length > 0 ? (
                        filteredPosts.map(post => (
                          <PostCard
                            key={post.post_id}
                            post={post}
                            isSelected={selectedPost?.post_id === post.post_id}
                            onSelect={() => setSelectedPost(post)}
                            getAuthorDisplayName={getActorDisplayName}
                          />
                        ))
                      ) : (
                        <div className="text-center text-muted-foreground mt-20 p-4">没有找到匹配的帖子。</div>
                      )}
                    </div>
                  </ScrollArea>
                </div>
              )}

              {/* Details Tab */}
              {mobileTab === 'details' && (
                <div className="flex flex-col h-full">
                  <div className="p-3 border-b shrink-0 bg-muted/20">
                    <h3 className="text-base font-semibold flex items-center gap-2">
                      <MessageSquare className="h-4 w-4"/>
                      <span>帖子详情</span>
                    </h3>
                  </div>
                  <ScrollArea className="flex-1">
                    <div className="p-3 w-full">
                      {selectedPost ? (
                        <div className="space-y-4 w-full">
                          {/* 帖子内容 */}
                          <div className="bg-background rounded-lg border p-3 w-full">
                            <div className="flex items-start gap-3 mb-3">
                              <Avatar className="h-10 w-10 flex-shrink-0">
                                <AvatarImage src={`https://api.dicebear.com/7.x/pixel-art/svg?seed=${selectedPost.author_id}`} />
                                <AvatarFallback className="text-sm font-medium">{selectedPost.author_id.slice(0, 2)}</AvatarFallback>
                              </Avatar>
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-sm text-foreground truncate">{getActorDisplayName(selectedPost.author_id)}</p>
                                <p className="text-xs text-muted-foreground">@{selectedPost.author_id} • Step {selectedPost.created_tick}</p>
                              </div>
                            </div>
                            <div className="text-sm leading-relaxed whitespace-pre-wrap break-words w-full">
                              {selectedPost.content}
                            </div>
                            <div className="flex items-center gap-4 mt-3 pt-3 border-t">
                              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <ThumbsUp className="h-3 w-3" />
                                <span>{selectedPost.likes.length}</span>
                              </div>
                              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <MessageCircle className="h-3 w-3" />
                                <span>{selectedPost.replies.length}</span>
                              </div>
                            </div>
                          </div>

                          {/* 回复部分 */}
                          {selectedPost.replies.length > 0 && (
                            <div className="space-y-3">
                              <h4 className="font-semibold text-sm text-foreground sticky top-0 bg-background py-2 border-b">
                                回复 ({selectedPost.replies.length})
                              </h4>
                              {selectedPost.replies.map(reply => (
                                <div key={reply.reply_id} className="flex gap-3">
                                  <Avatar className="h-8 w-8 flex-shrink-0 mt-1">
                                    <AvatarImage src={`https://api.dicebear.com/7.x/pixel-art/svg?seed=${reply.author_id}`} />
                                    <AvatarFallback className="text-xs">{reply.author_id.slice(0,2)}</AvatarFallback>
                                  </Avatar>
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2 mb-1">
                                      <p className="text-xs font-semibold text-foreground truncate flex-1">{getActorDisplayName(reply.author_id)}</p>
                                      <span className="text-xs text-muted-foreground flex-shrink-0">@{reply.author_id} • {reply.created_tick}</span>
                                    </div>
                                    <div className="bg-muted/50 rounded-lg p-2 w-full text-xs leading-relaxed break-words">
                                      <p className="break-words">{reply.content}</p>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center h-64 text-center">
                          <MessageSquare className="h-12 w-12 text-muted-foreground mb-3" />
                          <p className="text-sm text-muted-foreground mb-2">选择帖子查看详情</p>
                          <p className="text-xs text-muted-foreground">回到帖子列表选择一篇帖子</p>
                        </div>
                      )}
                    </div>
                  </ScrollArea>
                </div>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};