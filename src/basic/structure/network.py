from __future__ import annotations
from typing import TYPE_CHECKING, Literal, Union
import uuid
import math

# from core.experiment_manager import Experiment
from src.basic.structure.base import BaseStructure
from pydantic import BaseModel, ConfigDict, Field

from enum import Enum
import networkx as nx
import asyncio

# from fastmcp.server.context import Context

if TYPE_CHECKING:
    from basic_core.experiment_manager import Experiment
    from basic_core.actor import Actor0
    from basic_core.mcp_manager import MCPManager


# 有哪些网络分布类型
class NetworkDistributionType(str, Enum):
    random = "random"
    small_world = "small_world"
    scale_free = "scale_free"
    complete = "complete"

# 每一种网络分布类型的参数
class SmallWorldParams(BaseModel):
    k_neighbors: int = Field(description="每个节点的邻居数量", default=4, title="每个节点的邻居数量", ge=1)
    rewiring_probability: float = Field(description="重新连接概率", default=0.1, title="重新连接概率", ge=0, le=1)
class ScaleFreeParams(BaseModel):
    m_edges: int = Field(description="每个新节点添加的边数", default=2, title="每个新节点添加的边数", ge=1)
class RandomParams(BaseModel):
    connection_probability: float = Field(description="连接概率", default=0.1, title="连接概率", ge=0, le=1)
class ConnectedParams(BaseModel):
    pass


# 每一种网络分布类型
class RandomDistribution(BaseModel):
    type: Literal[NetworkDistributionType.random] = NetworkDistributionType.random
    params: RandomParams = Field(default_factory=RandomParams)
    model_config = ConfigDict(title="随机网络")

class SmallWorldDistribution(BaseModel):
    type: Literal[NetworkDistributionType.small_world] = NetworkDistributionType.small_world
    params: SmallWorldParams = Field(default_factory=SmallWorldParams)
    model_config = ConfigDict(title="小世界网络")

class ScaleFreeDistribution(BaseModel):
    type: Literal[NetworkDistributionType.scale_free] = NetworkDistributionType.scale_free
    params: ScaleFreeParams = Field(default_factory=ScaleFreeParams)
    model_config = ConfigDict(title="无标度网络")

class ConnectedDistribution(BaseModel):
    type: Literal[NetworkDistributionType.complete] = NetworkDistributionType.complete
    params: ConnectedParams = Field(default_factory=ConnectedParams)
    model_config = ConfigDict(title="连通网络")


# --- 第 3 步：创建一个包含所有可能性的 Union ---

AnyDistribution = Union[
    RandomDistribution,
    SmallWorldDistribution,
    ScaleFreeDistribution,
    ConnectedDistribution
]

# 社交媒体

class Post(BaseModel):
    class Reply(BaseModel):
        reply_id: str
        author_id: str
        original_post_id: str
        content: str
        created_tick: int
        likes: list[str] = []
        votes: list[str] = []
    class Vote(BaseModel):
        vote_id: str
        voter_id: str
        original_post_id: str
        vote: float
        created_tick: int
    post_id: str
    author_id: str
    content: str
    tags: list[str] = []
    created_tick: int
    likes: list[str] = []       # actor_ids
    replies: list['Post.Reply'] = []
    votes: list['Post.Vote'] = []
    embedding: list[float] | None = None  # 嵌入向量

class RecommendationConfig(BaseModel):
    # 基础推荐因子权重 (总和应为1.0)
    chronological_weight: float = Field(0.3, description="时间顺序因子的权重", ge=0, le=1)
    engagement_weight: float = Field(0.3, description="互动量因子的权重", ge=0, le=1)
    similarity_weight: float = Field(0.2, description="内容相似度因子的权重", ge=0, le=1)
    network_weight: float = Field(0.2, description="网络结构因子的权重", ge=0, le=1)
    use_embedding_similarity: bool = Field(False, description="是否启用嵌入向量相似度进行推荐 (高级功能)")

    # 互动量计算参数
    like_score: float = Field(1.0, description="点赞的基础分值")
    share_score: float = Field(2.0, description="转发的基础分值")
    reply_score: float = Field(1.5, description="评论的基础分值")
    # 时间衰减参数
    time_decay_hours: float = Field(12.0, description="内容热度半衰期(小时)")
    # 过滤参数
    min_connection_degree: int = Field(2, description="推荐非直接关注内容时的最小连接度")
    # 多样性参数
    diversity_factor: float = Field(0.2, description="推荐结果多样性因子(0-1)", ge=0, le=1)

    post_count: int = Field(10, description="推荐结果数量")


class TrendingConfig(BaseModel):
    enabled: bool = Field(False, description="是否启用热榜功能")
    calculation_window_ticks: int = Field(100, description="计算热榜的时间窗口（单位：tick）", ge=1)
    inject_into_feed: bool = Field(True, description="是否将热榜内容注入用户的信息流")
    injection_count: int = Field(1, description="注入信息流的热榜帖子数量", ge=0)


class SocialMediaConfig(BaseModel):
    enabled: bool = Field(description="是否使用社交媒体功能", default=True, title="是否启用社交媒体功能")
    recommendation: RecommendationConfig = Field(
        description="推荐系统配置",
        default=RecommendationConfig(),
        title="推荐系统",
    )
    trending: TrendingConfig = Field(default_factory=TrendingConfig, title="热榜功能")


class NetworkConfig(BaseModel):
    # 分布类型
    distribution: AnyDistribution = Field(description="选择一个网络分布，配置相应参数", default=RandomDistribution(), title="网络分布")

    node_count: int = Field(description="节点数量", default=100, title="节点数量", ge=1)
    edge_count: int = Field(description="边数量", default=100, title="边数量", ge=0)

    is_directed: bool = Field(description="是否为有向网络", default=False, title="有向网络")
    is_weighted: bool = Field(description="是否为加权网络", default=False, title="加权网络")

    # # 是否使用社交媒体功能
    # use_social_media: bool = Field(description="是否使用社交媒体功能", default=False, title="社交媒体功能")
    social_media: SocialMediaConfig = Field(description="使用社交媒体，包含帖子系统，推荐系统，用户系统、发帖回帖、点赞转发等", default=SocialMediaConfig(), title="社交媒体功能")






class Network(BaseStructure[NetworkConfig]):
    # Structure 的 type 字段
    type = "network"
    desc = "基于网络结构，模拟社交网络、社会网络、人际关系网络等。"
    # Structure 的 Config 字段
    Config = NetworkConfig
    config: NetworkConfig

    world_params = {
        "trending_topics": "（可选）一个字符串列表，代表当前网络中的热门话题，以'#'开头。Actor可以参考这些话题来发布内容。例如：['#AI安全', '#大模型', '#AGI']",
        # "network_event": "（可选）一个描述当前网络中发生的全局事件的字符串。例如：'平台正在举办一场关于未来科技的辩论赛。'"
    }
    actor_params = {
        "followers_count": "关注该用户的用户数量。这个数值由系统根据关注关系自动更新。",
        "following_count": "该用户关注的用户数量。这个数值由系统根据关注关系自动更新。",
        "influence_score": "该用户在网络中的影响力分数，可以由系统根据其帖子的互动情况和关注者数量计算得出。"
    }
    actor_attrs = {
        "interests": "一个描述用户兴趣的标签列表。用户可以根据自己的偏好调整。例如：['科技', '美食', '旅游']。",
        "emotional_state": "用户当前的情绪状态，可以用简单的词语或emoji表示。例如：'开心', '😠'。",
    }

    def __init__(self, config_data: dict | None = None, data_collector=None):
        super().__init__(config_data, data_collector)
        self.graph: nx.Graph | nx.DiGraph | None = None
        self.posts: dict[str, Post] = {}
        self.author_to_post_ids: dict[str, list[str]] = {}
        self.post_counter: int = 0
        self.lock = asyncio.Lock()
        self.feed_impressions: dict[str, set[str]] = {} # actor_id -> set of seen post_ids  # 用户已经读过的帖子
        self.actor_interests_cache: dict[str, list[str]] = {} # actor_id -> list of tags    # 用户的兴趣
        self.actor_embeddings_cache: dict[str, list[float]] = {} # actor_id -> embedding vector

    def __str__(self):
        if not self.graph:
            return "Network (Uninitialized)"
        graph_info = f"Nodes: {self.graph.number_of_nodes()}, Edges: {self.graph.number_of_edges()}"
        social_info = f"Posts: {len(self.posts)}" if self.config.social_media.enabled else ""
        return f"Network - {self.config.distribution.type.value} ({graph_info}) {social_info}".strip()

    async def _calculate_trending_posts(self, limit: int, current_tick: int) -> list[Post]:
        """内部函数，计算热榜"""
        window_start_tick = current_tick - self.config.social_media.trending.calculation_window_ticks

        recent_posts = [p for p in self.posts.values() if p.created_tick >= window_start_tick]

        hot_scores = {}
        for post in recent_posts:
            # 简单的热度分计算
            score = len(post.likes) * 1.0 + len(post.replies) * 2.0 + abs(sum(v.vote for v in post.votes)) * 0.5
            hot_scores[post.post_id] = score

        sorted_by_hotness = sorted(hot_scores.items(), key=lambda item: item[1], reverse=True)

        trending_posts = []
        for post_id, score in sorted_by_hotness[:limit]:
            trending_posts.append(self.posts[post_id])

        return trending_posts

    async def register_social_media_tools(self, mcp_manager: MCPManager):
        # 健壮性检查：确保 mcp_manager 和 simulator_mcp 都存在
        from fastmcp.server.dependencies import get_context

        if not mcp_manager or not hasattr(mcp_manager, 'simulator_mcp') or mcp_manager.simulator_mcp is None:
            print("Warning: Cannot register social media tools - mcp_manager or simulator_mcp not available")
            return


        @mcp_manager.simulator_mcp.tool(name="get_trending_posts", description="获取当前的热门帖子列表")
        async def get_trending_posts(limit: int) -> list[dict]:
            """获取当前的热门帖子列表, limit 为获取的热门帖子的数量，不超过10。"""
            ctx = get_context()
            if not self.config.social_media.trending.enabled:
                return {"error": "Trending feature is not enabled."}

            current_tick = ctx.request_context.lifespan_context['simulator'].tick_count

            trending_posts = await self._calculate_trending_posts(limit, current_tick)
            # TODO: 这里计算了热榜，并且保存到data_collector中
            self.data_collector.collect_structure_data_on_tick({"trending_posts": [p.model_dump() for p in trending_posts]}, current_tick)
            return [p.model_dump() for p in trending_posts]

        @mcp_manager.simulator_mcp.tool(name="publish_post", description="发布帖子")
        async def publish_post(actor_id: str, content: str, tags: list[str] = []) -> str:
            """发布帖子, actor_id 是你的id，content 是你要发布的内容，tags 是你要发布的帖子标签"""
            async with self.lock:
                self.post_counter += 1
                post_id = f"post_{self.post_counter}"

                new_post = Post(
                    post_id=post_id,
                    author_id=actor_id,
                    content=content,
                    tags=tags,
                    created_tick=self.data_collector.current_tick_number # Assuming data_collector has this
                )
                self.posts[post_id] = new_post

                if actor_id not in self.author_to_post_ids:
                    self.author_to_post_ids[actor_id] = []
                self.author_to_post_ids[actor_id].insert(0, post_id) # Insert at front for recency
                return post_id

        @mcp_manager.simulator_mcp.tool(name="like_post", description="点赞一个帖子")
        async def like_post(actor_id: str, target_post_id: str) -> str:
            """点赞一个帖子, actor_id 是你的id，target_post_id 是你要点赞的帖子id。重复点赞无效。"""
            async with self.lock:
                if target_post_id not in self.posts:
                    return "Error: Post not found."

                post = self.posts[target_post_id]
                if actor_id not in post.likes:
                    post.likes.append(actor_id)
                    return "Success"
                return "Already liked."

        @mcp_manager.simulator_mcp.tool(name="reply", description="回复帖子")
        async def reply(actor_id: str, target_post_id: str, content: str) -> str:
            """回复帖子, actor_id 是你的id，target_post_id 是你要回复的帖子id，content 是你要回复的内容"""
            async with self.lock:
                if target_post_id not in self.posts:
                    return "Error: Target post not found."

                reply_id = f"reply_{uuid.uuid4().hex[:8]}"
                new_reply = Post.Reply(
                    reply_id=reply_id,
                    author_id=actor_id,
                    original_post_id=target_post_id,
                    content=content,
                    created_tick=self.data_collector.current_tick_number
                )
                self.posts[target_post_id].replies.append(new_reply)
                return reply_id

        # vote: [-1, 1]
        @mcp_manager.simulator_mcp.tool(name="vote", description="投票")
        async def vote(actor_id: str, target_post_id: str, vote_value: float):
            """对一个帖子通过投票来表达支持或反对, actor_id 是你的id，target_post_id 是你要投票的帖子id，vote_value 是投票值, 范围为[-1, 1]，-1表示最反对，1表示最支持"""
            async with self.lock:
                if target_post_id not in self.posts:
                    return "Error: Target post not found."

                # Ensure vote_value is within range
                vote_value = max(-1.0, min(1.0, vote_value))

                vote_id = f"vote_{uuid.uuid4().hex[:8]}"
                new_vote = Post.Vote(
                    vote_id=vote_id,
                    voter_id=actor_id,
                    original_post_id=target_post_id,
                    vote=vote_value,
                    created_tick=self.data_collector.current_tick_number
                )
                # Optional: allow only one vote per person
                self.posts[target_post_id].votes.append(new_vote)
                return vote_id

        @mcp_manager.simulator_mcp.tool(name="follow", description="关注")
        async def follow(actor_id: str, target_actor_id: str):
            """关注另一个用户，可以获得更多该用户的帖子。actor_id 是你的id，target_actor_id 是你要关注的用户id。"""
            ctx = get_context()
            if self.graph.has_node(actor_id) and self.graph.has_node(target_actor_id):
                async with self.lock:
                    self.graph.add_edge(actor_id, target_actor_id)

                # 在图更新后，重新收集图的数据
                current_tick = ctx.request_context.lifespan_context['simulator'].tick_count
                self.data_collector.collect_structure_data_on_tick(
                    {"graph": nx.to_dict_of_lists(self.graph)},
                    current_tick,
                    deep_merge=True
                )

                return "Success"
            return "Error: Actor not found."

        @mcp_manager.simulator_mcp.tool(name="unfollow", description="取消关注")
        async def unfollow(actor_id: str, target_actor_id: str):
            """取消关注, actor_id 是你的id，target_actor_id 是你要取消关注的用户id。"""
            ctx = get_context()
            if self.graph.has_edge(actor_id, target_actor_id):
                async with self.lock:
                    self.graph.remove_edge(actor_id, target_actor_id)

                # 在图更新后，重新收集图的数据
                current_tick = ctx.request_context.lifespan_context['simulator'].tick_count
                self.data_collector.collect_structure_data_on_tick(
                    {"graph": nx.to_dict_of_lists(self.graph)},
                    current_tick,
                    deep_merge=True
                )

                return "Success"
            return "Error: Edge not found."

        # get actor posts
        @mcp_manager.simulator_mcp.tool(name="get_actor_posts", description="获取一个actor近期发表的帖子")
        async def get_actor_posts(target_actor_id: str, count: int = 5) -> list[dict]:
            """获取一个actor近期发表的帖子, target_actor_id 是你要获取的actor的id，count 是你要获取的帖子数量，默认5条"""
            post_ids = self.author_to_post_ids.get(target_actor_id, [])
            recent_posts = []
            for post_id in post_ids[:count]:
                if post := self.posts.get(post_id):
                    recent_posts.append(post.model_dump())
            return recent_posts

    async def register_network_tools(self, mcp_manager):
        # 健壮性检查：确保 mcp_manager 和 simulator_mcp 都存在
        if not mcp_manager or not hasattr(mcp_manager, 'simulator_mcp') or mcp_manager.simulator_mcp is None:
            print("Warning: Cannot register network tools - mcp_manager or simulator_mcp not available")
            return

        # 然后，使用 simulator_mcp.tool 装饰器注册工具
        @mcp_manager.simulator_mcp.tool(name="get_network_info", description="获取网络信息")
        async def get_network_info():
            if not self.graph:
                return {"error": "Graph not initialized"}

            try:
                diameter = nx.diameter(self.graph)
            except nx.NetworkXError:
                diameter = float('inf') # For disconnected graphs

            try:
                radius = nx.radius(self.graph)
            except nx.NetworkXError:
                radius = float('inf') # For disconnected graphs

            return {
                "node_count": self.graph.number_of_nodes(),
                "edge_count": self.graph.number_of_edges(),
                "is_directed": self.config.is_directed,
                "is_weighted": self.config.is_weighted,
                "distribution": self.config.distribution.type.value,
                "is_connected": nx.is_connected(self.graph) if not self.config.is_directed else nx.is_strongly_connected(self.graph),
                "diameter": diameter,
                "radius": radius,
                "average_clustering": nx.average_clustering(self.graph)
            }

        @mcp_manager.simulator_mcp.tool(name="centrality_analysis", description="计算网络的中心性")
        async def centrality_analysis():
            if not self.graph:
                return {"error": "Graph not initialized"}
            return {
                "degree": nx.degree_centrality(self.graph),
                "betweenness": nx.betweenness_centrality(self.graph),
                "closeness": nx.closeness_centrality(self.graph),
                "eigenvector": nx.eigenvector_centrality(self.graph, max_iter=1000), # Add max_iter for convergence
                "pagerank": nx.pagerank(self.graph),
            }

    async def register_tools(self, mcp_manager: MCPManager):
        # 健壮性检查：确保 mcp_manager 不为 None
        if mcp_manager is None:
            print("Warning: mcp_manager is None, skipping tool registration")
            return

        if self.config.social_media.enabled:
            await self.register_social_media_tools(mcp_manager)

        await self.register_network_tools(mcp_manager)




    @property
    def blueprint_prompt(self):
        prompt = f"""模拟世界是一个虚拟的社会网络，其初始拓扑结构由以下参数严格定义：
- 节点数量: {self.config.node_count}
- 网络分布类型: {self.config.distribution.type.value}
- 网络分布参数: {self.config.distribution.params.model_dump_json()}
- 是否为有向网络: {self.config.is_directed}
"""
        if self.config.social_media.enabled:
            prompt += "- 社交媒体功能已启用，Actors可以发布帖子、互动和建立社交关系。"

        prompt += "\n以上作为参考，请据此生成`world_logic`和`actors_guidance`。"
        return prompt

    async def _init_graph(self, experiment: 'Experiment'):
        # from core.experiment_manager import Experiment
        # experiment: Experiment = experiment
        # 在这里初始化一些参数，比如网络的初始状态，比如网络的初始状态
        GraphCreator = nx.Graph if not self.config.is_directed else nx.DiGraph
        # 根据配置，创建一个网络
        self.graph = GraphCreator()

        # 然后，获取actor列表, 将actor_ids作为节点
        actor_ids = list(experiment.actors.keys())
        if not actor_ids:
            return

        # 添加节点
        self.graph.add_nodes_from(actor_ids)

        # 添加边
        num_nodes = len(actor_ids)
        dist = self.config.distribution
        is_directed = self.config.is_directed
        # is_weighted = self.config.is_weighted

        if dist.type == NetworkDistributionType.random:
            p = dist.params.connection_probability
            edges = nx.gnp_random_graph(num_nodes, p, directed=is_directed).edges()
        elif dist.type == NetworkDistributionType.small_world:
            k = dist.params.k_neighbors
            p = dist.params.rewiring_probability
            edges = nx.watts_strogatz_graph(num_nodes, k, p).edges()
        elif dist.type == NetworkDistributionType.scale_free:
            m = dist.params.m_edges
            edges = nx.barabasi_albert_graph(num_nodes, m).edges()
        elif dist.type == NetworkDistributionType.complete:
            edges = nx.complete_graph(num_nodes, GraphCreator).edges()
        else:
            # 默认为 Connected Watts-Strogatz Graph
            edges = nx.connected_watts_strogatz_graph(num_nodes, 4, 0.1).edges()

        # 将边的节点id转换为actor_ids
        actor_map = {i: actor_id for i, actor_id in enumerate(actor_ids)}
        actual_edges = [(actor_map[u], actor_map[v]) for u,v in edges]
        self.graph.add_edges_from(actual_edges)


        # 更新actor的连接数
        for actor_id in actor_ids:
            # 这是一个有意的设计，因为 Structure 是世界的一部分
            if actor_id in experiment.actors:
                if self.config.is_directed:
                    connections_count = len(list(self.graph.successors(actor_id)))
                    followers_count = len(list(self.graph.predecessors(actor_id)))
                    experiment.actors[actor_id]['params']['following_count'] = connections_count
                    experiment.actors[actor_id]['params']['followers_count'] = followers_count
                else:
                    connections_count = len(list(self.graph.neighbors(actor_id)))
                    experiment.actors[actor_id]['params']['connections_count'] = connections_count
        print(f"Network initialized with {self.graph.number_of_nodes()} nodes and {self.graph.number_of_edges()} edges.")

    async def _init_social_media(self, experiment: 'Experiment'):
        self.posts = {}
        self.author_to_post_ids = {}
        self.post_counter = 0
        self.feed_impressions = {}
        # Populate interest cache from actor data
        self.actor_interests_cache = {}
        for actor_id, actor_data in experiment.actors.items():
            # Assuming interests are stored in attrs
            interests = actor_data.get("attrs", {}).get("interests", [])
            if isinstance(interests, list):
                self.actor_interests_cache[actor_id] = interests
            # Assuming embeddings are stored in params
            embedding = actor_data.get("params", {}).get("embedding", [])
            if isinstance(embedding, list):
                self.actor_embeddings_cache[actor_id] = embedding


    async def initialize_state(self, experiment: 'Experiment'):
        await self._init_graph(experiment)
        if self.config.social_media.enabled:
            await self._init_social_media(experiment)

        # 数据收集现由 Experiment.initialize() 统一处理
        # if self.graph:
        #     self.data_collector.collect_structure_data_on_tick(
        #         {"graph": nx.to_dict_of_lists(self.graph)},
        #         tick_number=0
        #     )

    async def _collect_candidate_posts(self, actor_id: str, current_tick: int) -> set[str]:
        """收集可能推荐给用户的候选帖子ID集合"""
        candidate_ids = set()

        # 1. 直接关注的用户发布的最新帖子 (最多取最新的50个)
        if self.graph.has_node(actor_id):
            following = list(self.graph.successors(actor_id)) if self.config.is_directed else list(self.graph.neighbors(actor_id))
            for followed_id in following:
                candidate_ids.update(self.author_to_post_ids.get(followed_id, [])[:50])

        # 2. 将热榜内容注入候选池
        trending_cfg = self.config.social_media.trending
        if trending_cfg.enabled and trending_cfg.inject_into_feed:
            trending_posts = await self._calculate_trending_posts(
                trending_cfg.injection_count,
                current_tick
            )
            for post in trending_posts:
                candidate_ids.add(post.post_id)

        # 2. 二度关系用户的热门内容 (简化：随机取一部分)
        # (This can be expanded to be more sophisticated)

        return candidate_ids

    async def _score_posts(self, actor_id: str, candidate_post_ids: set[str], current_tick: int) -> list[dict]:
        """为候选帖子计算综合得分"""
        cfg = self.config.social_media.recommendation
        scored_posts = []
        actor_interests = set(self.actor_interests_cache.get(actor_id, []))

        for post_id in candidate_post_ids:
            post = self.posts.get(post_id)
            if not post:
                continue

            score = 0.0

            # 1. 时间因子得分
            if cfg.chronological_weight > 0:
                ticks_old = current_tick - post.created_tick
                # 假设半衰期为配置的小时数 * (每小时的tick数，这里简化为10)
                half_life_ticks = cfg.time_decay_hours * 10
                time_score = math.exp(-0.693 * ticks_old / half_life_ticks) # 0.693 is ln(2)
                score += cfg.chronological_weight * time_score

            # 2. 互动量因子得分
            if cfg.engagement_weight > 0:
                engagement_score = (len(post.likes) * cfg.like_score + len(post.replies) * cfg.reply_score)
                # 归一化 (简化)
                normalized_engagement = min(engagement_score / 50.0, 1.0)
                score += cfg.engagement_weight * normalized_engagement

            # 3. 内容相似度因子得分
            if cfg.similarity_weight > 0:
                similarity_score = 0
                # A. 如果启用嵌入向量推荐
                if cfg.use_embedding_similarity:
                    # --- 嵌入向量推荐实现占位 ---
                    # 1. 获取用户和帖子的向量
                    actor_embedding = self.actor_embeddings_cache.get(actor_id)
                    post_embedding = post.embedding
                    # 2. 如果向量都存在，则计算余弦相似度
                    if actor_embedding and post_embedding:
                        # 这是一个简化的余弦相似度计算，实际应用中应使用如numpy或scipy的库
                        dot_product = sum(a * b for a, b in zip(actor_embedding, post_embedding))
                        norm_actor = math.sqrt(sum(a * a for a in actor_embedding))
                        norm_post = math.sqrt(sum(b * b for b in post_embedding))
                        if norm_actor > 0 and norm_post > 0:
                            similarity_score = dot_product / (norm_actor * norm_post)
                # B. 否则，使用基于标签的Jaccard相似度
                else:
                    if actor_interests:
                        post_tags = set(post.tags)
                        intersection = len(actor_interests.intersection(post_tags))
                        union = len(actor_interests.union(post_tags))
                        similarity_score = intersection / union if union > 0 else 0

                score += cfg.similarity_weight * similarity_score

            # 4. 网络结构因子得分 (简化：直接关注就是1)
            if cfg.network_weight > 0:
                if self.graph.has_edge(actor_id, post.author_id):
                    score += cfg.network_weight * 1.0

            scored_posts.append({"post": post, "score": score})

        return scored_posts


    async def generate_circumstance(self, actor: 'Actor0', engine: 'Experiment') -> str:
        print("generate_circumstance", self.config)
        print("generate_circumstance", self.config.social_media.enabled)
        if not self.config.social_media.enabled:
            return "社交媒体功能未启用。"

        actor_id = actor.id
        current_tick = self.data_collector.current_tick_number

        # --- Part 1: Network Highlights (Global Context) ---
        world_params = engine.world_params
        trending_topics = world_params.get('trending_topics', [])
        network_event = world_params.get('network_event')

        highlights_str = ""
        if trending_topics:
            highlights_str += f"当前热门话题: {', '.join(trending_topics)}\n"
        if network_event:
            highlights_str += f"网络大事件: {network_event}\n"

        # --- Part 2: Personal Status Summary (Actor-specific context) ---
        # Connection Stats
        followers_count = 0
        following_count = 0
        if self.graph and self.graph.has_node(actor_id):
            if self.config.is_directed:
                followers_count = self.graph.in_degree(actor_id)
                following_count = self.graph.out_degree(actor_id)
            else: # Undirected
                connections = self.graph.degree(actor_id)
                followers_count = connections
                following_count = connections

        # Content & Influence Stats
        my_post_ids = self.author_to_post_ids.get(actor_id, [])
        my_posts = [self.posts[pid] for pid in my_post_ids if pid in self.posts]
        total_likes_received = sum(len(p.likes) for p in my_posts)
        total_replies_received = sum(len(p.replies) for p in my_posts)

        # Simple influence score calculation
        influence_score = followers_count * 1.0 + total_likes_received * 0.1 + total_replies_received * 0.2

        recent_posts_str = "你最近没有发布任何帖子。"
        if my_posts:
            recent_posts_formatted = []
            for post in my_posts[:3]: # Show last 3
                recent_posts_formatted.append(f"  - '{post.content}' (Likes: {len(post.likes)}, Replies: {len(post.replies)})")
            recent_posts_str = "你最近发布的帖子:\n" + "\n".join(recent_posts_formatted)

        personal_summary_str = f"""你的状态摘要:
- 粉丝数: {followers_count}, 关注数: {following_count}
- 影响力分数: {influence_score:.1f}
- 累计发帖: {len(my_posts)} (收到总点赞: {total_likes_received}, 收到总回复: {total_replies_received})
{recent_posts_str}
"""

        # --- Part 3: Your Feed (External Context) ---
        seen_posts = self.feed_impressions.get(actor_id, set())
        candidate_ids = await self._collect_candidate_posts(actor_id, current_tick)
        fresh_candidate_ids = candidate_ids - seen_posts

        scored_posts = await self._score_posts(actor_id, fresh_candidate_ids, current_tick)
        scored_posts.sort(key=lambda x: x["score"], reverse=True)
        top_posts = [item["post"] for item in scored_posts[:self.config.social_media.recommendation.post_count]] # Take top 10 for the feed

        # TODO：在这里，将数据保存到这个actor的tick data中
        self.data_collector.collect_structure_data_on_tick({
            "feed": {
                actor_id: [p.model_dump() for p in top_posts]
            }
        }, deep_merge=True)



        feed_str = "你的信息流是空的。"
        if top_posts:
            feed_strings = []
            newly_seen = set()
            for post in top_posts:
                feed_strings.append(f"- Post by @{post.author_id} (ID: {post.post_id}): '{post.content}' (Likes: {len(post.likes)}, Replies: {len(post.replies)})")
                newly_seen.add(post.post_id)
            self.feed_impressions.setdefault(actor_id, set()).update(newly_seen)
            feed_str = "\n".join(feed_strings)

        # --- Final Assembly ---
        final_str = ""
        if highlights_str:
            final_str += "--- 全网热点 ---\n" + highlights_str.strip() + "\n\n"
        final_str += "--- 个人主页 ---\n" + personal_summary_str.strip() + "\n\n"
        final_str += "--- 你的信息流 ---\n" + feed_str.strip()

        return final_str.strip()


    def from_tick_data(self, data: dict):
        # 将dict转换为graph
        graph_data = data.get("graph", {})
        self.graph = nx.from_dict_of_lists(graph_data)

        # 恢复社交媒体状态
        posts_data = data.get("posts", {})
        self.posts = {post_id: Post.model_validate(post_data) for post_id, post_data in posts_data.items()}
        self.author_to_post_ids = data.get("author_to_post_ids", {})
        self.post_counter = data.get("post_counter", 0)
        self.feed_impressions = {k: set(v) for k, v in data.get("feed_impressions", {}).items()}
        self.actor_interests_cache = data.get("actor_interests_cache", {})
        self.actor_embeddings_cache = data.get("actor_embeddings_cache", {})

    def to_tick_data(self):
        # 将graph转换为dict
        if not self.graph:
            return {}

        return {
            "graph": nx.to_dict_of_lists(self.graph),
            "posts": {post_id: post.model_dump() for post_id, post in self.posts.items()},
            "author_to_post_ids": self.author_to_post_ids,
            "post_counter": self.post_counter,
            "feed_impressions": {k: list(v) for k, v in self.feed_impressions.items()},
            "actor_interests_cache": self.actor_interests_cache,
            "actor_embeddings_cache": self.actor_embeddings_cache
        }

    async def statistics(self, ticks, tick_count):
        """计算网络统计指标"""
        stats = {}

        # 只有当图已初始化时才计算网络指标
        if self.graph:
            # 1. 网络基本指标
            stats["节点数量"] = self.graph.number_of_nodes()
            stats["边数量"] = self.graph.number_of_edges()

            if stats["节点数量"] > 0:
                # 2. 平均连接数
                if self.config.is_directed:
                    # 对有向网络，计算平均出度和入度
                    all_out_degree = sum(dict(self.graph.out_degree()).values())
                    all_in_degree = sum(dict(self.graph.in_degree()).values())
                    stats["平均出度"] = all_out_degree / stats["节点数量"]
                    stats["平均入度"] = all_in_degree / stats["节点数量"]
                else:
                    # 对无向网络，计算平均度
                    all_degree = sum(dict(self.graph.degree()).values())
                    stats["平均连接数"] = all_degree / stats["节点数量"]

            # 3. 社区相关指标
            try:
                stats["平均聚类系数"] = nx.average_clustering(self.graph)
            except:
                stats["平均聚类系数"] = 0

            # 尝试计算网络直径，仅当网络连通时
            try:
                if nx.is_connected(self.graph):
                    stats["网络直径"] = nx.diameter(self.graph)
            except:
                pass

        # 社交媒体指标 (如果启用)
        if self.config.social_media.enabled:
            # 4. 帖子相关指标
            post_count = len(self.posts)
            stats["累计帖子数"] = post_count

            # 获取这个tick新创建的帖子
            new_posts = [p for p in self.posts.values() if p.created_tick == tick_count]
            stats["新增帖子数"] = len(new_posts)

            # 5. 互动指标
            total_likes = sum(len(post.likes) for post in self.posts.values())
            total_replies = sum(len(post.replies) for post in self.posts.values())
            total_votes = sum(len(post.votes) for post in self.posts.values())

            stats["累计点赞数"] = total_likes
            stats["累计回复数"] = total_replies
            stats["累计投票数"] = total_votes

            # 计算互动率 (每个用户平均互动次数)
            if stats["节点数量"] > 0:
                stats["人均互动次数"] = (total_likes + total_replies + total_votes) / stats["节点数量"]

        return stats




