from simengine.decorators import logic

@logic.rule
def end_discussion(env):
    """结束当前讨论轮次"""
    return {"status": "completed"}