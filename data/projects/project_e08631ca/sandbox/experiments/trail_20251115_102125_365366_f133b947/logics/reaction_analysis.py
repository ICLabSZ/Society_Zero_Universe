from simengine.decorators import logic

@logic.behavior(name="记录震惊反应", description="记录智能体对消息的初始震惊程度")
async def record_shock_reaction(agent, env, shock_level: float, source: str = "announcement"):
    """记录智能体对科技突破消息的震惊反应"""
    agent.state.shock_level = shock_level
    return {"agent_id": agent.id, "shock_level": shock_level, "source": source}

@logic.behavior(name="更新讨论参与度", description="更新智能体在讨论中的参与程度")
async def update_discussion_participation(agent, env, participation_score: float = 0.1):
    """更新智能体的讨论参与度评分"""
    current_participation = agent.state.get('discussion_participation', 0)
    agent.state.discussion_participation = current_participation + participation_score
    return {"agent_id": agent.id, "new_participation": agent.state.discussion_participation}

@logic.rule(name="发布科技突破公告", description="环境发布常温超导技术突破的官方公告")
async def publish_breakthrough_announcement(env, content: str = "重大科学突破：科学家团队宣布成功研制出常温常压超导材料，该材料在室温下实现零电阻传输，将彻底改变能源、交通、医疗等领域的技术格局。"):
    """发布科技突破的官方公告"""
    announcement_post = {
        "content": content,
        "author": "official_announcement",
        "is_announcement": True,
        "timestamp": "initial"
    }
    # 使用环境内置方法发布帖子
    post_id = env.publish_post(announcement_post)
    return {"post_id": post_id, "content_preview": content[:100] + "..."}

@logic.selector(name="按职业类型选择", description="根据职业类型选择智能体")
async def select_by_profession(agent, env, profession_type: str):
    """根据职业类型选择智能体的选择器函数"""
    return agent.type == profession_type