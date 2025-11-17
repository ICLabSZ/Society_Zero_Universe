import { ScrollArea } from "@/components/ui/scroll-area";
import { MessageCircle } from "lucide-react";
import { PostCard, Post } from '@/app/dashboard/basic/experiment/running/components/structures/network-structure/components/post-card'

interface ActorFeedPanelProps {
  posts: Post[];
  onAuthorClick: (authorId: string) => void;
}

export const ActorFeedPanel: React.FC<ActorFeedPanelProps> = ({ posts, onAuthorClick }) => {
  if (!posts || posts.length === 0) {


    return (
      <div className="flex flex-col items-center justify-center h-full text-muted-foreground p-8 text-center">
        <MessageCircle className="h-12 w-12 opacity-50 mb-4" />
        <h3 className="font-semibold">信息流为空</h3>
        <p className="text-sm mt-1">当前没有为该角色推荐任何内容。</p>
      </div>
    );
  }

  return (
    <ScrollArea className="h-[calc(100vh-200px)] p-1">
        {posts.map(post => (
          <PostCard key={post.post_id} post={post} onAuthorClick={onAuthorClick}/>
        ))}
    </ScrollArea>
  );
};