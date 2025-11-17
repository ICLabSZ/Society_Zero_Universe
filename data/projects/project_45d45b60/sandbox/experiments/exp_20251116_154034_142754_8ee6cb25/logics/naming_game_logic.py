from simengine.decorators import logic

@logic.behavior(name="update_interaction_memory", description="更新智能体的交互记忆")
async def update_interaction_memory(agent, env, opponent_id: str, opponent_choice: str, my_choice: str, result: str, score_delta: int, memory_size: int = 5):
    """更新智能体的交互记忆，保持最近memory_size次交互记录"""
    # 更新累计得分
    agent.state.cumulative_score += score_delta
    
    # 创建新的交互记录
    new_memory_entry = {
        "round": agent.state.current_round,
        "opponent_used": opponent_choice,
        "i_used": my_choice,
        "result": result,
        "my_score": agent.state.cumulative_score
    }
    
    # 更新记忆，保持最近memory_size次记录
    current_memory = agent.state.memory
    current_memory.append(new_memory_entry)
    if len(current_memory) > memory_size:
        current_memory = current_memory[-memory_size:]
    
    agent.state.memory = current_memory
    agent.state.current_round += 1
    
    return {"updated_memory_size": len(current_memory), "new_score": agent.state.cumulative_score}

@logic.rule(name="evaluate_naming_match", description="评估名字匹配结果并分配得分")
async def evaluate_naming_match(env, agent1_id: str, agent1_choice: str, agent2_id: str, agent2_choice: str):
    """评估两个智能体的名字选择是否匹配，并计算得分"""
    if agent1_choice == agent2_choice:
        # 匹配成功
        result = "success"
        score_delta = 100
    else:
        # 匹配失败
        result = "failure" 
        score_delta = -50
    
    return {
        "match_result": result,
        "score_delta": score_delta,
        "agent1_choice": agent1_choice,
        "agent2_choice": agent2_choice
    }

@logic.selector(name="random_pairing_selector", description="随机配对选择器")
async def random_pairing_selector(env, agent_ids: list):
    """随机将智能体配对"""
    import random
    
    # 打乱智能体顺序
    shuffled_agents = agent_ids.copy()
    random.shuffle(shuffled_agents)
    
    # 创建配对
    pairs = []
    for i in range(0, len(shuffled_agents), 2):
        if i + 1 < len(shuffled_agents):
            pairs.append((shuffled_agents[i], shuffled_agents[i+1]))
    
    return {"pairs": pairs, "total_pairs": len(pairs)}