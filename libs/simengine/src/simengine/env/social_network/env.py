"""
SocialNetworkEnv 类,代表一个社交网络环境。

v3.0 更新：
- 使用新的 @capability 装饰器替代 get_actions() 方法
- agent_managed_fields_schema 声明环境提供的 Agent 状态字段
- @action, @fov, @rule 装饰器自动收集元数据
"""
from __future__ import annotations
from typing import List, Dict, Any, TYPE_CHECKING, Optional
import uuid
import math
import time
import random
import logging

import networkx as nx

from ...environment import Environment
from ...decorators import env_type, action, fov, rule
from ...core_data import ExecutionContext
from ...agent.core import Agent
from ...logging import AgentEvent, EnvironmentEvent, summarize_text
from .models import SocialNetworkConfig, Post, Reply, Vote, NetworkDistributionType, CVTargetedParams

if TYPE_CHECKING:
    from ...core_data import World

logger = logging.getLogger(__name__)

# --- 社交网络环境 ---

SOCIAL_NETWORK_STATE_SCHEMA = {
    "type": "object",
    "title": "SocialNetworkEnvExtraState",
    "description": "环境的额外声明状态（不含内置核心状态，如 posts 等）。",
    "properties": {},
    "additionalProperties": False,
}

# 注意：根据约束，config_schema 不允许使用 $defs/$ref/oneOf 等高级特性
# 这里提供一个“扁平化”的、无需引用的简化 JSON Schema，覆盖常用字段
SOCIAL_NETWORK_CONFIG_SCHEMA = {
    "type": "object",
    "title": "SocialNetworkConfig",
    "properties": {
        "distribution": {
            "type": "object",
            "properties": {
                "type": {
                    "type": "string",
                    "enum": [
                        "random",
                        "small_world",
                        "scale_free",
                        "complete",
                        "cv_targeted",
                    ],
                },
                "params": {
                    "type": "object",
                    "properties": {
                        # random
                        "connection_probability": {"type": "number", "minimum": 0, "maximum": 1},
                        # small_world
                        "k_neighbors": {"type": "integer", "minimum": 1},
                        "rewiring_probability": {"type": "number", "minimum": 0, "maximum": 1},
                        # scale_free
                        "m_edges": {"type": "integer", "minimum": 1},
                        # cv_targeted
                        "target_cv_mean": {"type": "number", "minimum": 0, "maximum": 1},
                        "target_cv_std": {"type": "number", "minimum": 0, "maximum": 0.5},
                        "base_algorithm": {
                            "type": "string",
                            "enum": [
                                "random",
                                "small_world",
                                "scale_free",
                                "complete",
                                "cv_targeted",
                            ],
                        },
                        "base_params": {"type": "object"},
                        "max_iterations": {"type": "integer", "minimum": 1},
                        "convergence_threshold": {"type": "number", "minimum": 0.001, "maximum": 0.1},
                    },
                    "additionalProperties": False,
                },
            },
            "required": ["type"],
            "additionalProperties": False,
        },
        "is_directed": {"type": "boolean"},
        "social_media": {
            "type": "object",
            "properties": {
                "enabled": {"type": "boolean"},
                "recommendation": {
                    "type": "object",
                    "properties": {
                        "chronological_weight": {"type": "number", "minimum": 0, "maximum": 1},
                        "engagement_weight": {"type": "number", "minimum": 0, "maximum": 1},
                        "similarity_weight": {"type": "number", "minimum": 0, "maximum": 1},
                        "network_weight": {"type": "number", "minimum": 0, "maximum": 1},
                        "use_embedding_similarity": {"type": "boolean"},
                        "like_score": {"type": "number"},
                        "reply_score": {"type": "number"},
                        "time_decay_hours": {"type": "number"},
                        "post_count": {"type": "integer"},
                    },
                    "additionalProperties": False,
                },
                "trending": {
                    "type": "object",
                    "properties": {
                        "enabled": {"type": "boolean"},
                        "calculation_window_ticks": {"type": "integer", "minimum": 1},
                        "inject_into_feed": {"type": "boolean"},
                        "injection_count": {"type": "integer", "minimum": 0},
                    },
                    "additionalProperties": False,
                },
            },
            "additionalProperties": False,
        },
    },
    "required": ["distribution", "is_directed", "social_media"],
    "additionalProperties": False,
}


@env_type(
    type_name="social_network",
    # 使用简化版 JSON Schema，避免 $defs/$ref/oneOf
    config_schema=SOCIAL_NETWORK_CONFIG_SCHEMA,
    state_schema=SOCIAL_NETWORK_STATE_SCHEMA,
    # 🔑 v3.0: 声明环境管理的 Agent 状态字段
    # 这些字段会在 World.initialize_env_provided_fields() 时自动添加到每个 Agent
    agent_managed_fields_schema={
        "type": "object",
        "properties": {
            # 暂时不添加字段，如果需要可以添加如 position, social_score 等
            # 示例：
            # "social_influence": {
            #     "type": "number",
            #     "default": 0.0,
            #     "description": "Agent 在社交网络中的影响力分数",
            #     "agent_visible": True,      # LLM可见
            #     "agent_editable": False,    # Agent不可修改（由环境管理）
            #     "env_managed": True
            # }
        }
    },
    builtin_state_fields=[
        {
            "name": "posts",
            "type": "Dict[str, Dict[str, Any]]",
            "description": "社交网络中的帖子字典，键为 post_id，值为帖子详情（内容、作者、互动数据等）。",
        },
        {
            "name": "author_to_post_ids",
            "type": "Dict[str, List[str]]",
            "description": "按作者聚合的帖子 ID 列表，便于快速查询某个智能体发布的内容。",
        },
        {
            "name": "post_counter",
            "type": "int",
            "description": "累积的帖子计数器，用于生成新的 post_id。",
        },
        {
            "name": "trending_post_ids",
            "type": "List[str]",
            "description": "当前识别出的热门帖子 ID 列表，由环境规则动态计算。",
        },
    ],
    display_name="Social Network",
    description="一个模拟社交关系和信息传播的环境（含社交媒体功能）。",
)
class SocialNetworkEnv(Environment):
    """
    一个模拟社交网络的环境，管理网络图、用户生成内容（帖子）和互动。

    设计原则：
    1. __init__: 只负责配置接收和验证，配置信息存储在self._config中，不污染state
    2. initialize: 负责根据配置创建世界的初始状态
    3. self.graph: 作为独立属性存在，不存放在state中，通过snapshot接口序列化
    """

    def __init__(self, world: 'World'):
        """
        初始化方法：只负责配置接收和验证

        职责：
        1. 从world.environment_data中获取原始配置
        2. 使用pydantic验证配置
        3. 将验证后的配置存储在self._config中
        4. 初始化self.graph属性为None
        """
        super().__init__(world)

        # 从world.environment_data中获取配置
        raw_config = world.environment_data.get('state', {}).get('config', {})

        # 使用pydantic进行严格的配置解析和验证
        if isinstance(raw_config, SocialNetworkConfig):
            self._config = raw_config
        else:
            self._config = SocialNetworkConfig.model_validate(raw_config)

        # 初始化图属性（不存放在state中）
        self.graph: Optional[nx.DiGraph] = None

        logger.debug(f"SocialNetworkEnv配置已验证: {self._config.distribution.type}")

    # --- 1. 初始化 (由框架调用) ---

    def initialize(self, agents: List[Agent], world: 'World'):
        """
        创世方法：根据self._config真正构建世界的初始状态

        职责：
        1. 调用_generate_topology创建网络图
        2. 如果启用社交媒体功能，初始化相关状态
        """
        agent_ids = [agent.id for agent in agents]

        # 1. 生成网络拓扑
        self.graph = self._generate_topology(agent_ids)

        # 2. 初始化社交媒体状态（如果启用）
        if self._config.social_media.enabled:
            self.state["posts"] = {}
            self.state["author_to_post_ids"] = {}
            self.state["post_counter"] = 0

        logger.info(f"社交网络已初始化: {self.graph.number_of_nodes()} 个节点, "
                   f"{self.graph.number_of_edges()} 条边, "
                   f"平均CV值: {self._calculate_average_cv():.3f}")

    def _generate_topology(self, agent_ids: List[str]) -> nx.DiGraph:
        """
        生成网络拓扑的核心方法

        根据_config.distribution类型选择对应的生成算法：
        - 对于cv_targeted类型，实现基于CV值的迭代调整算法
        - 对于其他类型，使用传统networkx算法
        """
        if self._config.distribution.type == NetworkDistributionType.CV_TARGETED:
            return self._create_cv_targeted_graph(agent_ids, self._config.distribution.params)
        else:
            return self._create_traditional_graph(agent_ids, self._config)

    def _create_traditional_graph(self, agent_ids: List[str], config: SocialNetworkConfig) -> nx.DiGraph:
        """传统的网络图生成方法（重构后）"""
        graph = nx.DiGraph() if config.is_directed else nx.Graph()
        graph.add_nodes_from(agent_ids)

        dist = config.distribution
        num_nodes = len(agent_ids)

        if num_nodes == 0:
            return graph

        if dist.type == "random":
            edges = nx.gnp_random_graph(num_nodes, dist.params.connection_probability, directed=config.is_directed).edges()
        elif dist.type == "small_world":
            k = min(num_nodes - 1, dist.params.k_neighbors) # k 必须小于 n
            edges = nx.watts_strogatz_graph(num_nodes, k, dist.params.rewiring_probability).edges()
        elif dist.type == "scale_free":
            m = min(num_nodes - 1, dist.params.m_edges) # m 必须小于 n
            edges = nx.barabasi_albert_graph(num_nodes, m).edges()
        elif dist.type == "complete":
            edges = nx.complete_graph(num_nodes).edges()
        else:
            edges = []

        actor_map = {i: agent_id for i, agent_id in enumerate(agent_ids)}
        actual_edges = [(actor_map[u], actor_map[v]) for u, v in edges]

        # 确保返回有向图（统一接口）
        if not config.is_directed and isinstance(graph, nx.Graph):
            directed_graph = nx.DiGraph()
            directed_graph.add_nodes_from(agent_ids)
            # 为无向图的每条边添加双向边
            for u, v in actual_edges:
                directed_graph.add_edge(u, v)
                directed_graph.add_edge(v, u)
            return directed_graph
        else:
            graph.add_edges_from(actual_edges)
            return graph

    # --- 2. Agent 工具 (Agent可用的能力) ---

    @action(description="在社交网络上发布新帖子，支持标签和转发/回复功能")
    def publish_post(self, context: ExecutionContext, content: str, tags: List[str] = None,
                     reply_to: Optional[str] = None) -> str:
        """
        发布帖子Action（适配新架构）

        现在直接通过代理机制修改状态，不返回StatePatch
        """
        if tags is None:
            tags = []

        agent = context.caller
        log_ctx = context.log_context or context.world.get_log_context()
        post_counter = self.state.get("post_counter", 0)
        new_post_id = f"post_{post_counter + 1}"

        # 创建帖子对象
        new_post = Post(
            post_id=new_post_id,
            author_id=agent.id,
            content=content,
            tags=tags,
            created_tick=context.world.step,
            reply_to=reply_to
        )

        # 记录事件
        event_data = {
            "post_id": new_post_id,
            "content": content[:50] + "..." if len(content) > 50 else content,
            "tags": tags,
            "is_reply": reply_to is not None
        }
        context.log_event("publish_post", source=agent.id, data=event_data)

        # 直接修改状态（通过代理机制）
        self.state["posts"][new_post_id] = new_post.model_dump()

        # 更新作者帖子索引
        if "author_to_post_ids" not in self.state:
            self.state["author_to_post_ids"] = {}
        if agent.id not in self.state["author_to_post_ids"]:
            self.state["author_to_post_ids"][agent.id] = []
        self.state["author_to_post_ids"][agent.id].append(new_post_id)

        # 更新计数器
        self.state["post_counter"] = post_counter + 1

        content_summary = summarize_text(content)

        if log_ctx:
            log_ctx.log_env(
                "INFO",
                EnvironmentEvent.POST_CREATED.value,
                step=context.world.step,
                post_id=new_post_id,
                author_id=agent.id,
                content_preview=content_summary["preview"],
                content_length=content_summary["length"],
                tags=tags,
                reply_to=reply_to,
            )
            if content_summary["truncated"]:
                log_ctx.log_env(
                    "DEBUG",
                    EnvironmentEvent.POST_CREATED.value,
                    step=context.world.step,
                    post_id=new_post_id,
                    author_id=agent.id,
                    content=content,
                )
            log_ctx.log_agent(
                agent.id,
                "INFO",
                AgentEvent.ACTION_EXECUTED.value,
                step=context.world.step,
                action="publish_post",
                action_params={
                    "content_preview": content_summary["preview"],
                    "tags": tags,
                    "reply_to": reply_to,
                },
                action_result=f"post_created:{new_post_id}",
            )

        # 🔧 DEBUG: Posts system monitoring
        print(f"📝 [POSTS] Agent {agent.id}: Published new post")
        print(f"   Post ID: {new_post_id}")
        print(f"   Content: {content[:50]}..." if len(content) > 50 else f"   Content: {content}")
        print(f"   Tags: {tags}")
        print(f"   Total posts: {post_counter + 1}")

        return f"Successfully published post {new_post_id}"

    @action(description="点赞指定的帖子")
    def like_post(self, context: ExecutionContext, post_id: str) -> str:
        """点赞帖子Action（适配新架构）"""
        agent: Agent = context.caller
        log_ctx = context.log_context or context.world.get_log_context()

        # 🔧 DEBUG: 添加调试信息
        print(f"🔍 [DEBUG] like_post: agent={agent.id}, post_id={post_id}")
        print(f"🔍 [DEBUG] state type: {type(self.state)}")

        posts = self.state.get("posts", {})
        print(f"🔍 [DEBUG] posts type: {type(posts)}, count: {len(posts)}")

        post = posts.get(post_id)
        print(f"🔍 [DEBUG] post found: {post is not None}")

        if not post:
            logger.warning(f"Agent {agent.id} 尝试点赞不存在的帖子 {post_id}")
            # 获取当前可见的帖子ID作为提示
            visible_posts = self._get_real_posts_only(agent, context.world)
            valid_ids = [p.get('post_id') for p in visible_posts]
            valid_ids_hint = ", ".join(valid_ids)
            error_message = (
                f"错误：点赞失败。帖子 '{post_id}' 不存在。"
                f"请从你的推荐动态中选择一个有效的帖子ID。当前可见的帖子ID包括：{valid_ids_hint}。"
            )
            if log_ctx:
                log_ctx.log_env(
                    "WARNING",
                    EnvironmentEvent.ACTION_FAILED.value,
                    step=context.world.step,
                    agent_id=agent.id,
                    action="like_post",
                    post_id=post_id,
                    error="post_not_found",
                )
                log_ctx.log_agent(
                    agent.id,
                    "WARNING",
                    AgentEvent.ACTION_FAILED.value,
                    step=context.world.step,
                    action="like_post",
                    action_params={"post_id": post_id},
                    error="post_not_found",
                )
            return error_message

        current_likes = post.get("likes", [])
        if agent.id in current_likes:
            logger.debug(f"Agent {agent.id} 已经点赞过帖子 {post_id}")
            return f"Already liked post {post_id}"

        context.log_event("like_post", source=agent.id, data={"post_id": post_id})

        # 🔧 修复：使用正确的状态访问方式
        print(f"🔍 [DEBUG] 准备修改帖子 {post_id} 的likes")

        # 确保posts字典存在
        if "posts" not in self.state:
            self.state["posts"] = {}

        # 确保特定帖子存在
        if post_id not in self.state["posts"]:
            print(f"🔍 [DEBUG] 帖子 {post_id} 在state中不存在!")
            return f"Post {post_id} not found in state"

        # 确保likes字段存在
        if "likes" not in self.state["posts"][post_id]:
            self.state["posts"][post_id]["likes"] = []

        # 添加点赞
        self.state["posts"][post_id]["likes"].append(agent.id)

        # 🔧 DEBUG: Posts interaction monitoring
        current_likes = len(self.state["posts"][post_id]["likes"])
        print(f"👍 [POSTS] Agent {agent.id}: Liked post {post_id}")
        print(f"   Total likes now: {current_likes}")

        if log_ctx:
            log_ctx.log_env(
                "INFO",
                EnvironmentEvent.POST_LIKED.value,
                step=context.world.step,
                post_id=post_id,
                agent_id=agent.id,
                total_likes=current_likes,
            )
            log_ctx.log_agent(
                agent.id,
                "INFO",
                AgentEvent.ACTION_EXECUTED.value,
                step=context.world.step,
                action="like_post",
                action_params={"post_id": post_id},
                action_result="liked",
            )

        return f"Successfully liked post {post_id}"

    @action(description="关注另一个Agent，建立社交连接")
    def follow(self, context: ExecutionContext, target_agent_id: str) -> str:
        """关注其他Agent的Action（适配新架构）"""
        agent = context.caller
        log_ctx = context.log_context or context.world.get_log_context()

        # 验证目标Agent存在
        if target_agent_id not in context.world.agents_data:
            logger.warning(f"Agent {agent.id} 尝试关注不存在的Agent {target_agent_id}")
            # 获取当前可见的其他用户ID作为提示
            other_agents = self._get_other_agents_in_network(agent, context.world)
            valid_ids_hint = ", ".join(other_agents[:5]) # 最多显示5个作为示例
            error_message = (
                f"错误：关注失败。用户 '{target_agent_id}' 不存在。"
                f"请从你看到的信息中选择一个有效的用户ID，例如：{valid_ids_hint}。"
                f"不要编造用户ID。"
            )
            if log_ctx:
                log_ctx.log_env(
                    "WARNING",
                    EnvironmentEvent.ACTION_FAILED.value,
                    step=context.world.step,
                    agent_id=agent.id,
                    action="follow",
                    target_id=target_agent_id,
                    error="agent_not_found",
                )
                log_ctx.log_agent(
                    agent.id,
                    "WARNING",
                    AgentEvent.ACTION_FAILED.value,
                    step=context.world.step,
                    action="follow",
                    action_params={"target_agent_id": target_agent_id},
                    error="agent_not_found",
                )
            return error_message

        # 防止自己关注自己
        if agent.id == target_agent_id:
            logger.warning(f"Agent {agent.id} 尝试关注自己")
            if log_ctx:
                log_ctx.log_env(
                    "WARNING",
                    EnvironmentEvent.ACTION_FAILED.value,
                    step=context.world.step,
                    agent_id=agent.id,
                    action="follow",
                    target_id=target_agent_id,
                    error="self_follow",
                )
                log_ctx.log_agent(
                    agent.id,
                    "WARNING",
                    AgentEvent.ACTION_FAILED.value,
                    step=context.world.step,
                    action="follow",
                    action_params={"target_agent_id": target_agent_id},
                    error="self_follow",
                )
            return "Cannot follow yourself"

        # 检查是否已经关注
        if self.graph and self.graph.has_edge(agent.id, target_agent_id):
            logger.debug(f"Agent {agent.id} 已经关注了 {target_agent_id}")
            return f"Already following {target_agent_id}"

        # 直接修改self.graph（按设计文档要求）
        if self.graph is None:
            logger.error("网络图未初始化")
            if log_ctx:
                log_ctx.log_env(
                    "ERROR",
                    EnvironmentEvent.ACTION_FAILED.value,
                    step=context.world.step,
                    agent_id=agent.id,
                    action="follow",
                    target_id=target_agent_id,
                    error="graph_not_initialized",
                )
                log_ctx.log_agent(
                    agent.id,
                    "ERROR",
                    AgentEvent.ACTION_FAILED.value,
                    step=context.world.step,
                    action="follow",
                    action_params={"target_agent_id": target_agent_id},
                    error="graph_not_initialized",
                )
            return "Network graph not initialized"

        self.graph.add_edge(agent.id, target_agent_id)

        follower_cv = self._calculate_cv_for_node(self.graph, agent.id)
        followee_cv = self._calculate_cv_for_node(self.graph, target_agent_id)

        # 记录事件
        context.log_event("follow", source=agent.id, data={
            "target": target_agent_id,
            "follower_cv": follower_cv,
            "followee_cv": followee_cv
        })

        logger.info(f"Agent {agent.id} 关注了 {target_agent_id}")
        if log_ctx:
            log_ctx.log_env(
                "INFO",
                EnvironmentEvent.AGENT_FOLLOWED.value,
                step=context.world.step,
                follower_id=agent.id,
                followee_id=target_agent_id,
                follower_cv=follower_cv,
                followee_cv=followee_cv,
            )
            log_ctx.log_agent(
                agent.id,
                "INFO",
                AgentEvent.ACTION_EXECUTED.value,
                step=context.world.step,
                action="follow",
                action_params={"target_agent_id": target_agent_id},
                action_result=f"followed:{target_agent_id}",
            )
        return f"Successfully followed {target_agent_id}"

    @action(description="取消关注指定的Agent")
    def unfollow(self, context: ExecutionContext, target_agent_id: str) -> str:
        """取消关注Action"""
        agent = context.caller
        log_ctx = context.log_context or context.world.get_log_context()

        # 检查是否正在关注
        if not self.graph or not self.graph.has_edge(agent.id, target_agent_id):
            logger.debug(f"Agent {agent.id} 没有关注 {target_agent_id}")
            if log_ctx:
                log_ctx.log_env(
                    "WARNING",
                    EnvironmentEvent.ACTION_FAILED.value,
                    step=context.world.step,
                    agent_id=agent.id,
                    action="unfollow",
                    target_id=target_agent_id,
                    error="not_following",
                )
                log_ctx.log_agent(
                    agent.id,
                    "WARNING",
                    AgentEvent.ACTION_FAILED.value,
                    step=context.world.step,
                    action="unfollow",
                    action_params={"target_agent_id": target_agent_id},
                    error="not_following",
                )
            return f"Not following {target_agent_id}"

        # 直接修改self.graph
        self.graph.remove_edge(agent.id, target_agent_id)

        # 记录事件
        context.log_event("unfollow", source=agent.id, data={"target": target_agent_id})

        logger.info(f"Agent {agent.id} 取消关注了 {target_agent_id}")
        if log_ctx:
            log_ctx.log_env(
                "INFO",
                EnvironmentEvent.AGENT_UNFOLLOWED.value,
                step=context.world.step,
                follower_id=agent.id,
                followee_id=target_agent_id,
            )
            log_ctx.log_agent(
                agent.id,
                "INFO",
                AgentEvent.ACTION_EXECUTED.value,
                step=context.world.step,
                action="unfollow",
                action_params={"target_agent_id": target_agent_id},
                action_result=f"unfollowed:{target_agent_id}",
            )
        return f"Successfully unfollowed {target_agent_id}"

    # @agent_tool
    # def reply_to_post(self, context: ExecutionContext, post_id: str, content: str) -> str:
    #     """回复帖子Action（简化版）"""
    #     # 简化实现
    #     return f"Replied to post {post_id}"

    # @agent_tool
    # def report_post(self, context: ExecutionContext, post_id: str, reason: str) -> str:
    #     """举报帖子Action（简化版）"""
    #     # 简化实现
    #     return f"Reported post {post_id} for {reason}"

    # --- 3. 视野 (FoV) 函数 (Agent如何感知世界) ---

    @fov(description="获取个性化推荐动态，包含推荐帖子和可关注用户信息")
    async def get_recommended_feed(self, agent: Agent, world: 'World') -> str:
        """
        获取推荐动态并格式化为人类可读的字符串

        Returns:
            str: 格式化的推荐动态字符串，便于LLM理解
        """
        # 获取推荐帖子数据
        posts_data = self._get_real_posts_only(agent, world)

        # 🔍 DEBUG: 添加FoV调试信息
        print(f"🔍 [FoV DEBUG] Agent {agent.id} - posts_data count: {len(posts_data)}")
        for i, post in enumerate(posts_data):
            post_id = post.get('post_id', 'N/A')
            author_id = post.get('author_id', 'Unknown')
            print(f"🔍 [FoV DEBUG] Post {i+1}: ID={post_id}, Author={author_id}")

        if not posts_data:
            # 如果没有帖子，至少显示网络中的其他Agent供关注
            other_agents = self._get_other_agents_in_network(agent, world)
            if other_agents:
                # 只显示前5个用户，如果超过5个则添加省略号
                display_agents = other_agents[:5]
                agents_list = ', '.join(display_agents)
                if len(other_agents) > 5:
                    agents_list += '...'

                return f"📭 暂无推荐内容\\n\\n👥 **网络中的其他用户**: {agents_list} (共{len(other_agents)}人)\\n\\n🚨 **重要提醒**: 只能关注以下用户ID:\\n{chr(10).join([f'  • {aid}' for aid in other_agents])}\\n\\n❌ **禁止编造用户ID**: 不要使用agent_123, agent_456等虚假ID"
            else:
                return "📭 暂无推荐内容"

        # 格式化为人类可读的字符串
        feed_sections = []
        feed_sections.append("📱 **个性化推荐动态**")
        feed_sections.append("=" * 40)

        for i, post in enumerate(posts_data, 1):
            # 🔧 增加view_count统计 - 每次查看时增加计数
            post_id = post.get('post_id', 'N/A')
            self._increment_view_count(post_id)

            post_section = []

            # 帖子标题 - 显示真实的帖子ID
            post_section.append(f"**📄 帖子 ID: {post_id}**")

            # 作者信息 - 明确显示可关注的真实用户ID
            author = post.get("author_id", "Unknown")
            post_section.append(f"👤 **作者**: {author} (可关注用户ID: {author})")

            # 发布时间 (步骤)
            created_tick = post.get("created_tick", 0)
            post_section.append(f"⏰ **发布**: 第{created_tick}步")

            # 帖子内容
            content = post.get("content", "")

            # 🔧 处理special_tags - 如果有干预标签，追加到内容后面
            special_tags = post.get("special_tags", [])
            if special_tags:
                content += f" [系统标记: {', '.join(special_tags)}]"

            post_section.append(f"💬 **内容**: {content}")

            # 标签
            tags = post.get("tags", [])
            if tags:
                post_section.append(f"🏷️ **标签**: {', '.join(tags)}")

            # 互动数据
            likes_count = len(post.get("likes", []))
            replies_count = len(post.get("replies", []))
            view_count = post.get("view_count", 0)
            post_section.append(f"📊 **互动**: {likes_count}👍 {replies_count}💬 {view_count}👁️")

            # 如果是回复/转发
            reply_to = post.get("reply_to")
            if reply_to:
                post_section.append(f"↪️ **回复**: {reply_to}")

            feed_sections.append("\\n".join(post_section))

            # 添加分隔线
            if i < len(posts_data):
                feed_sections.append("-" * 30)

        # 添加底部提示
        feed_sections.append("")
        feed_sections.append("💡 **提示**: 你可以使用 like_post、publish_post、follow 等动作与这些内容互动")
        feed_sections.append("💡 **注意**: 关注他人时请使用帖子中显示的真实用户ID")

        formatted_feed = "\\n".join(feed_sections)

        # 监控输出
        print(f"📱 Agent {agent.id} FoV - Recommended Feed:")
        print(f"   Generated {len(posts_data)} posts in feed")
        print(f"   Feed length: {len(formatted_feed)} characters")

        # 🔍 DEBUG: 显示完整的FoV内容
        print(f"🔍 [FoV FULL] Agent {agent.id} sees:")
        print(formatted_feed[:500] + "..." if len(formatted_feed) > 500 else formatted_feed)

        return formatted_feed

    def _increment_view_count(self, post_id: str) -> None:
        """增加帖子的查看计数"""
        if "posts" in self.state and post_id in self.state["posts"]:
            # 确保view_count字段存在（向后兼容）
            if "view_count" not in self.state["posts"][post_id]:
                self.state["posts"][post_id]["view_count"] = 0

            self.state["posts"][post_id]["view_count"] += 1

            # 🔧 DEBUG: View count monitoring
            current_count = self.state["posts"][post_id]["view_count"]
            print(f"👁️ [VIEW COUNT] Post {post_id}: view_count increased to {current_count}")

    def _get_real_posts_only(self, agent: Agent, world: 'World') -> List[Dict[str, Any]]:
        """
        获取真实帖子数据（不生成任何示例数据）

        Args:
            agent: 当前Agent，用于过滤自己的帖子
            world: World对象

        Returns:
            List[Dict]: 真实帖子数据列表，如果没有则返回空列表
        """
        # 只从环境状态获取真实帖子，绝不生成mock数据
        real_posts = self.state.get("posts", {})
        if real_posts:
            # 🔧 修复：过滤掉当前Agent自己的帖子，不在推荐中显示
            filtered_posts = []
            for post_id, post_data in real_posts.items():
                author_id = post_data.get("author_id", "")
                if author_id != agent.id:  # 不推荐自己的帖子
                    filtered_posts.append(post_data)

            # 返回最新的几条帖子（排除自己的）
            recent_posts = filtered_posts[-3:] if filtered_posts else []
            return recent_posts

        # 如果没有真实帖子，返回空列表
        return []

    def _get_other_agents_in_network(self, current_agent: Agent, world: 'World') -> List[str]:
        """
        获取网络中的其他Agent ID列表（排除当前Agent）

        Returns:
            List[str]: 其他Agent的ID列表
        """
        all_agent_ids = list(world.agents_data.keys())
        other_agents = [aid for aid in all_agent_ids if aid != current_agent.id]

        # 🔍 DEBUG: 调试Agent列表
        print(f"🔍 [FoV DEBUG] All agents: {all_agent_ids}")
        print(f"🔍 [FoV DEBUG] Other agents for {current_agent.id}: {other_agents}")

        return other_agents

    @fov(description="获取当前网络上热门帖子的动态信息")
    async def get_trending_posts(self, world: 'World') -> str:
        """
        返回当前网络上热门帖子的格式化字符串

        Returns:
            str: 格式化的热门帖子字符串
        """
        # 获取真实的热门帖子
        posts_data = self._get_real_posts_only(None, world)

        if not posts_data:
            return "🔥 暂无热门内容"

        # 格式化热门帖子
        trending_sections = []
        trending_sections.append("🔥 **热门动态**")
        trending_sections.append("=" * 30)

        # 只显示前2条作为热门
        for i, post in enumerate(posts_data[:2], 1):
            # 🔧 增加view_count统计 - 查看热门帖子时也增加计数
            post_id = post.get('post_id', 'N/A')
            self._increment_view_count(post_id)

            likes_count = len(post.get("likes", []))
            replies_count = len(post.get("replies", []))
            view_count = post.get("view_count", 0)

            # 🔧 处理special_tags - 如果有干预标签，追加到内容后面
            content = post.get('content', '')[:60]
            special_tags = post.get("special_tags", [])
            if special_tags:
                content += f" [系统标记: {', '.join(special_tags)}]"

            post_info = [
                f"**🔥 热门 {i}**",
                f"👤 {post.get('author_id', 'Unknown')}",
                f"💬 {content}...",
                f"📊 {likes_count}👍 {replies_count}💬 {view_count}👁️"
            ]

            trending_sections.append("\\n".join(post_info))

            if i < 2:
                trending_sections.append("-" * 20)

        formatted_trending = "\\n".join(trending_sections)

        # 监控输出
        print(f"🔥 FoV - Trending Posts: Generated trending feed")

        return formatted_trending

    @fov(description="获取指定Agent的个人资料和社交统计信息")
    async def get_agent_profile(self, agent_id: str, world: 'World') -> str:
        """
        返回特定agent的格式化个人资料

        Returns:
            str: 格式化的个人资料字符串
        """
        # 尝试获取真实agent信息
        agent_data = world.agents_data.get(agent_id)
        if not agent_data:
            return f"❌ 用户 {agent_id} 不存在"

        # 格式化个人资料
        profile_sections = [
            f"👤 **用户资料: {agent_id}**",
            "=" * 30,
            f"🏷️ **类型**: {agent_data.get('type', 'unknown')}",
            f"🤖 **架构**: {agent_data.get('archetype', 'unknown')}",
        ]

        # 获取状态信息
        state = agent_data.get("state", {})
        if state.get("interests"):
            profile_sections.append(f"🎯 **兴趣**: {', '.join(state['interests'])}")

        if state.get("mood"):
            profile_sections.append(f"😊 **心情**: {state['mood']}")

        # 社交统计（从真实数据计算）
        followers_count = 0
        following_count = 0
        posts_count = 0

        # 如果有网络图，计算真实的关注者和关注数量
        if self.graph:
            followers_count = len(list(self.graph.predecessors(agent_id)))
            following_count = len(list(self.graph.successors(agent_id)))

        # 如果有帖子数据，计算真实的帖子数量
        author_posts = self.state.get("author_to_post_ids", {}).get(agent_id, [])
        posts_count = len(author_posts)

        profile_sections.extend([
            "",
            "📊 **社交统计**",
            f"👥 关注者: {followers_count}",
            f"👤 关注中: {following_count}",
            f"📝 帖子: {posts_count}"
        ])

        formatted_profile = "\\n".join(profile_sections)

        # 监控输出
        print(f"👤 FoV - Agent Profile: Generated profile for {agent_id}")

        return formatted_profile

    # --- 4. 框架集成接口 ---

    # 🔑 v3.0: get_actions() 方法已废弃
    # 所有 Action 现在通过 @action 装饰器自动收集
    # World._get_environment_actions() 会自动从 EnvironmentMeta.capabilities 中获取 action

    def snapshot(self) -> Dict[str, Any]:
        """
        快照接口：将非状态的复杂对象转换为可序列化字典

        职责：
        - 将self.graph转换为可序列化的字典格式
        - 保留所有网络拓扑信息以便恢复
        """
        snapshot_data = {}

        if self.graph is not None:
            # 使用networkx的标准序列化格式
            snapshot_data["graph"] = {
                "directed": self.graph.is_directed(),
                "nodes": list(self.graph.nodes()),
                "edges": list(self.graph.edges()),
                "node_count": self.graph.number_of_nodes(),
                "edge_count": self.graph.number_of_edges(),
                "cv_stats": {
                    "average_cv": self._calculate_average_cv(),
                    "node_cv_values": {
                        node: self._calculate_cv_for_node(self.graph, node)
                        for node in self.graph.nodes()
                    }
                }
            }
        else:
            snapshot_data["graph"] = None

        # 保存配置信息用于验证
        snapshot_data["config_hash"] = hash(str(self._config.model_dump()))
        snapshot_data["environment_type"] = "social_network"

        logger.debug(f"社交网络快照已创建：{len(snapshot_data)} 项数据")
        return snapshot_data

    def restore_from_snapshot(self, data: Dict[str, Any]) -> None:
        """
        恢复接口：从快照数据重建复杂对象

        职责：
        - 从快照数据重建self.graph对象
        - 验证数据完整性
        """
        if not data:
            logger.warning("快照数据为空，跳过恢复")
            return

        # 验证环境类型
        if data.get("environment_type") != "social_network":
            logger.error(f"快照类型不匹配：期望 social_network，实际 {data.get('environment_type')}")
            return

        # 恢复图结构
        graph_data = data.get("graph")
        if graph_data is None:
            self.graph = None
            logger.info("恢复了空的网络图")
        else:
            try:
                # 创建图对象
                if graph_data.get("directed", True):
                    self.graph = nx.DiGraph()
                else:
                    self.graph = nx.Graph()

                # 恢复节点和边
                nodes = graph_data.get("nodes", [])
                edges = graph_data.get("edges", [])

                self.graph.add_nodes_from(nodes)
                self.graph.add_edges_from(edges)

                # 验证恢复的数据
                restored_nodes = self.graph.number_of_nodes()
                restored_edges = self.graph.number_of_edges()
                expected_nodes = graph_data.get("node_count", 0)
                expected_edges = graph_data.get("edge_count", 0)

                if restored_nodes != expected_nodes or restored_edges != expected_edges:
                    logger.warning(f"快照恢复数据不一致：节点 {restored_nodes}/{expected_nodes}, "
                                 f"边 {restored_edges}/{expected_edges}")

                # 验证CV值（可选）
                current_cv = self._calculate_average_cv()
                expected_cv = graph_data.get("cv_stats", {}).get("average_cv", 0)
                if abs(current_cv - expected_cv) > 0.01:
                    logger.warning(f"恢复后CV值偏差较大：{current_cv:.3f} vs {expected_cv:.3f}")

                logger.info(f"成功恢复社交网络图：{restored_nodes} 节点，{restored_edges} 边，"
                           f"平均CV值 {current_cv:.3f}")

            except Exception as e:
                logger.error(f"快照恢复失败：{e}")
                self.graph = None

    def _collect_candidate_posts(self, agent_id: str, world: 'World') -> set[str]:
        """为推荐收集候选帖子ID的集合。"""
        # 简化实现
        return set()

    def _score_posts(self, agent: Agent, candidate_ids: set[str], world: 'World') -> list[dict]:
        """为给定 agent 的一组候选帖子打分。"""
        # 简化实现
        return []

    # --- 4. 环境规则 (世界的自主行为) ---

    @rule(description="基于真实数据更新热门话题")
    def update_trending_topics(self, context: ExecutionContext) -> str:
        """更新热门话题的规则（基于真实数据）"""
        # 基于真实帖子计算热门话题，而不是使用模拟数据
        posts = self.state.get("posts", {})
        if not posts:
            context.log_event("update_trending_topics", source="environment", data={"trending_ids": []})
            return "No real posts available for trending calculation"

        # 简单实现：按点赞数排序获取热门帖子
        post_items = list(posts.items())
        sorted_posts = sorted(post_items, key=lambda x: len(x[1].get("likes", [])), reverse=True)
        trending_post_ids = [post_id for post_id, _ in sorted_posts[:3]]  # 取前3个

        self.state["trending_post_ids"] = trending_post_ids
        context.log_event("update_trending_topics", source="environment", data={"trending_ids": trending_post_ids})
        return f"Updated trending topics from real data: {trending_post_ids}"

    @rule(description="模拟随时间降低旧帖子相关性的规则")
    def decay_post_hotness(self, context: ExecutionContext) -> str:
        """一个随时间降低旧帖子相关性的规则（简化版）"""
        context.log_event("decay_post_hotness", source="environment", data={"message": "正在模拟帖子相关性的衰减。"})
        return "Post hotness decay simulated"

    # --- CV值网络生成算法 ---

    def _create_cv_targeted_graph(self, agent_ids: List[str], params: CVTargetedParams) -> nx.DiGraph:
        """
        基于CV值的网络生成核心算法

        算法流程：
        1. 使用基础算法生成初始有向图
        2. 计算当前网络的CV值分布
        3. 迭代调整边连接，直到达到目标CV值分布
        """
        if len(agent_ids) < 2:
            graph = nx.DiGraph()
            graph.add_nodes_from(agent_ids)
            return graph

        # 第一步：生成基础图作为起点
        base_graph = self._create_base_graph_for_cv(agent_ids, params)

        # 第二步：迭代调整CV值
        optimized_graph = self._optimize_cv_distribution(base_graph, params)

        logger.info(f"CV值网络生成完成: 目标CV={params.target_cv_mean:.3f}, "
                   f"实际CV={self._calculate_average_cv_for_graph(optimized_graph):.3f}")

        return optimized_graph

    def _create_base_graph_for_cv(self, agent_ids: List[str], params: CVTargetedParams) -> nx.DiGraph:
        """为CV值优化创建基础图"""
        # 创建基础图配置
        base_config = SocialNetworkConfig(
            distribution=self._get_base_distribution(params),
            is_directed=True  # 强制使用有向图进行CV计算
        )

        return self._create_traditional_graph(agent_ids, base_config)

    def _get_base_distribution(self, params: CVTargetedParams):
        """获取基础图生成算法配置"""
        if params.base_algorithm == NetworkDistributionType.SMALL_WORLD:
            from .models import SmallWorldDistribution, SmallWorldParams
            return SmallWorldDistribution(params=SmallWorldParams(**params.base_params))
        elif params.base_algorithm == NetworkDistributionType.SCALE_FREE:
            from .models import ScaleFreeDistribution, ScaleFreeParams
            return ScaleFreeDistribution(params=ScaleFreeParams(**params.base_params))
        elif params.base_algorithm == NetworkDistributionType.RANDOM:
            from .models import RandomDistribution, RandomParams
            return RandomDistribution(params=RandomParams(**params.base_params))
        else:
            # 默认使用小世界网络
            from .models import SmallWorldDistribution, SmallWorldParams
            return SmallWorldDistribution()

    def _optimize_cv_distribution(self, graph: nx.DiGraph, params: CVTargetedParams) -> nx.DiGraph:
        """
        通过迭代调整优化CV值分布的核心算法

        策略：
        1. 计算当前CV值与目标的差距
        2. 根据差距选择调整操作：
           - CV值过低：将单向边转换为互关边
           - CV值过高：添加单向边或将互关边改为单向边
        """
        nodes = list(graph.nodes())
        target_cv = params.target_cv_mean
        convergence_threshold = params.convergence_threshold

        for iteration in range(params.max_iterations):
            current_cv = self._calculate_average_cv_for_graph(graph)

            # 检查收敛
            if abs(current_cv - target_cv) < convergence_threshold:
                logger.debug(f"CV优化收敛于第{iteration}次迭代，CV值: {current_cv:.3f}")
                break

            # 根据CV差距选择调整策略
            if current_cv < target_cv:
                # CV值过低，需要增加互关比例
                self._increase_mutual_connections(graph, nodes)
            else:
                # CV值过高，需要降低互关比例
                self._decrease_mutual_connections(graph, nodes)

            # 每100次迭代输出进度
            if iteration % 100 == 0:
                logger.debug(f"CV优化进度: 迭代{iteration}, 当前CV={current_cv:.3f}, 目标CV={target_cv:.3f}")

        return graph

    def _increase_mutual_connections(self, graph: nx.DiGraph, nodes: List[str]):
        """增加互关连接数量的策略"""
        # 策略1: 将现有单向边转换为双向边
        single_edges = []
        for u, v in graph.edges():
            if not graph.has_edge(v, u):  # 找到单向边
                single_edges.append((u, v))

        if single_edges:
            # 随机选择一条单向边变为双向边
            u, v = random.choice(single_edges)
            graph.add_edge(v, u)
        else:
            # 策略2: 在没有连接的节点间添加双向边
            unconnected_pairs = []
            for i, u in enumerate(nodes):
                for v in nodes[i+1:]:
                    if not graph.has_edge(u, v) and not graph.has_edge(v, u):
                        unconnected_pairs.append((u, v))

            if unconnected_pairs:
                u, v = random.choice(unconnected_pairs)
                graph.add_edge(u, v)
                graph.add_edge(v, u)

    def _decrease_mutual_connections(self, graph: nx.DiGraph, nodes: List[str]):
        """降低互关连接比例的策略"""
        # 策略1: 将双向边转换为单向边
        mutual_edges = []
        for u, v in graph.edges():
            if graph.has_edge(v, u):  # 找到互关边
                mutual_edges.append((u, v))

        if mutual_edges:
            # 随机选择一条互关边，移除其中一个方向
            u, v = random.choice(mutual_edges)
            if random.random() < 0.5:
                graph.remove_edge(v, u)
            else:
                graph.remove_edge(u, v)
        else:
            # 策略2: 添加单向连接增加总连接度
            unconnected_pairs = []
            for u in nodes:
                for v in nodes:
                    if u != v and not graph.has_edge(u, v):
                        unconnected_pairs.append((u, v))

            if unconnected_pairs:
                u, v = random.choice(unconnected_pairs)
                graph.add_edge(u, v)

    def _calculate_cv_for_node(self, graph: nx.DiGraph, node: str) -> float:
        """计算单个节点的CV值 (CV = M/D，M=互关数，D=总连接度)"""
        if not graph.has_node(node):
            return 0.0

        # 计算出度和入度
        out_edges = set(graph.successors(node))
        in_edges = set(graph.predecessors(node))

        # 计算互关数 (M)
        mutual_connections = len(out_edges.intersection(in_edges))

        # 计算总连接度 (D)
        total_degree = len(out_edges.union(in_edges))

        # CV = M/D (当D>0时)
        return mutual_connections / total_degree if total_degree > 0 else 0.0

    def _calculate_average_cv_for_graph(self, graph: nx.DiGraph) -> float:
        """计算整个网络的平均CV值"""
        if graph.number_of_nodes() == 0:
            return 0.0

        cv_values = [self._calculate_cv_for_node(graph, node) for node in graph.nodes()]
        return sum(cv_values) / len(cv_values)

    def _calculate_average_cv(self) -> float:
        """计算当前网络的平均CV值（用于日志）"""
        if self.graph is None:
            return 0.0
        return self._calculate_average_cv_for_graph(self.graph)

    # --- 测试用的 Rule 函数 ---

    @rule(description="简单的测试规则 - 测试基本功能和默认参数")
    async def test_simple_rule(self, world, message: str = "Hello from rule!") -> dict:
        """简单的测试规则 - 测试基本功能和默认参数"""
        print(f"🔧 [RULE TEST] Simple rule executed with message: {message}")

        # 获取当前状态信息
        posts_count = len(self.state.get("posts", {}))
        agents_count = len(world.agents_data)

        result = {
            "rule_type": "simple_test",
            "message": message,
            "posts_count": posts_count,
            "agents_count": agents_count,
            "timestamp": world.step
        }

        print(f"🔧 [RULE TEST] Simple rule result: {result}")
        return result

    @rule(description="复杂的测试规则 - 测试智能参数映射和内容干预功能")
    async def test_intervention_rule(self, world,
                                   target_hashtag: str,
                                   intervention_rate: float = 0.5,
                                   tag_to_apply: str = "flagged") -> dict:
        """复杂的测试规则 - 测试智能参数映射和实际干预"""
        print(f"🔧 [RULE TEST] Intervention rule: hashtag={target_hashtag}, rate={intervention_rate}, tag={tag_to_apply}")

        posts_to_flag = []
        total_posts = 0

        # 遍历所有帖子，查找包含目标hashtag的帖子
        all_posts = self.state.get("posts", {})
        for post_id, post_data in all_posts.items():
            total_posts += 1
            content = post_data.get("content", "")

            if target_hashtag in content:
                # 根据干预率决定是否标记
                import random
                if random.random() < intervention_rate:
                    # 🔧 修复：使用正确的状态访问方式
                    print(f"🔧 [RULE DEBUG] 准备标记帖子 {post_id}")

                    # 确保posts字典存在
                    if "posts" not in self.state:
                        self.state["posts"] = {}

                    # 确保特定帖子存在
                    if post_id not in self.state["posts"]:
                        print(f"🔧 [RULE DEBUG] 帖子 {post_id} 在state中不存在!")
                        continue

                    # 确保special_tags字段存在
                    if "special_tags" not in self.state["posts"][post_id]:
                        self.state["posts"][post_id]["special_tags"] = []

                    # 添加特殊标记到special_tags而不是普通tags
                    if tag_to_apply not in self.state["posts"][post_id]["special_tags"]:
                        self.state["posts"][post_id]["special_tags"].append(tag_to_apply)
                        posts_to_flag.append(post_id)
                        print(f"🔧 [RULE TEST] Tagged post {post_id} with special tag '{tag_to_apply}'")

        result = {
            "rule_type": "intervention",
            "target_hashtag": target_hashtag,
            "intervention_rate": intervention_rate,
            "tag_applied": tag_to_apply,
            "total_posts": total_posts,
            "posts_flagged": len(posts_to_flag),
            "flagged_post_ids": posts_to_flag,
            "timestamp": world.step
        }

        print(f"🔧 [RULE TEST] Intervention result: {result}")
        return result

    @rule(description="测试必需参数验证的规则")
    async def test_required_params_rule(self, world, required_param: str, optional_param: str = "default") -> dict:
        """测试必需参数验证的规则"""
        print(f"🔧 [RULE TEST] Required params rule: required={required_param}, optional={optional_param}")

        result = {
            "rule_type": "required_params_test",
            "required_param": required_param,
            "optional_param": optional_param,
            "validation": "success"
        }

        print(f"🔧 [RULE TEST] Required params result: {result}")
        return result
