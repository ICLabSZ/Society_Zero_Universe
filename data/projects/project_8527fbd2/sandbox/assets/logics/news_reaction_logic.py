from simengine.decorators import logic

@logic.behavior(name="发布科技新闻", description="在社交网络发布惊天科技消息")
async def publish_breakthrough_news(env, news_content: str = "科学家宣布成功实现常温超导技术，将彻底改变能源和交通领域"):
    """发布重大科技新闻到社交网络"""
    post_id = env.publish_post(
        author_id="system_news",
        content=news_content,
        hashtags=["#科技突破", "#常温超导", "#能源革命"]
    )
    return {"post_id": post_id, "news_content": news_content}

@logic.behavior(name="处理新闻反应", description="智能体看到新闻后的情绪和认知处理")
async def process_news_reaction(agent, env, news_post_id: str):
    """智能体处理看到的科技新闻，更新情绪状态"""
    # 获取新闻内容
    news_post = env.state.posts.get(news_post_id, {})
    
    # 根据智能体类型更新不同的状态
    if agent.type == "tech_enthusiast":
        agent.state.excitement_level = 0.9
        agent.state.trust_in_news = 0.8
        agent.state.sharing_intent = 0.95
    elif agent.type == "skeptic":
        agent.state.skepticism_level = 0.7
        agent.state.verification_need = 0.9
        agent.state.trust_in_news = 0.3
    elif agent.type == "environmentalist":
        agent.state.environmental_concern = 0.6
        agent.state.cautious_optimism = 0.5
        agent.state.trust_in_news = 0.4
    elif agent.type == "general_public":
        agent.state.practical_concern = 0.7
        agent.state.confusion_level = 0.6
        agent.state.trust_in_news = 0.5
    elif agent.type == "industry_worker":
        agent.state.professional_concern = 0.8
        agent.state.technical_interest = 0.9
        agent.state.trust_in_news = 0.7
    
    return {"reaction_processed": True, "agent_type": agent.type}

@logic.behavior(name="表达观点", description="智能体在社交网络表达对新闻的看法")
async def express_opinion(agent, env, news_post_id: str):
    """智能体发表对科技新闻的看法"""
    news_post = env.state.posts.get(news_post_id, {})
    
    # 根据智能体类型生成不同的评论
    if agent.type == "tech_enthusiast":
        comment = "这太令人兴奋了！常温超导将彻底改变我们的生活方式，期待更便宜的能源和更快的交通！"
    elif agent.type == "skeptic":
        comment = "需要更多权威验证。这种突破性声明需要经过同行评审和独立验证，建议保持谨慎态度。"
    elif agent.type == "environmentalist":
        comment = "希望这项技术真正环保。新技术应该全面评估环境影响，避免产生新的生态问题。"
    elif agent.type == "general_public":
        comment = "电费会降价吗？交通会更方便吗？希望新技术能让日常生活更美好。"
    elif agent.type == "industry_worker":
        comment = "技术实施面临很多挑战。作为行业从业者，既期待突破又担心现有的基础设施如何适应。"
    
    # 发布评论
    reply_id = env.reply_to_post(
        author_id=agent.id,
        post_id=news_post_id,
        content=comment
    )
    
    return {"reply_id": reply_id, "comment": comment, "agent_type": agent.type}

@logic.rule(name="传播热门新闻", description="将科技新闻推送给所有智能体")
async def spread_breaking_news(env, news_post_id: str):
    """规则：将重大新闻标记为热门，确保所有智能体都能看到"""
    # 将新闻加入热门列表
    if "trending_post_ids" not in env.state:
        env.state.trending_post_ids = []
    
    if news_post_id not in env.state.trending_post_ids:
        env.state.trending_post_ids.append(news_post_id)
    
    return {"news_spread": True, "trending_count": len(env.state.trending_post_ids)}