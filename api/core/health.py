"""
健康检查相关功能
"""

import time
from fastapi import APIRouter

# from api.agent_manager import agent_manager  # 暂时注释掉

router = APIRouter()


@router.get("/")
async def root():
    """健康检查端点"""
    return {"message": "Society Simulation Platform API", "status": "running"}


@router.get("/api/health")
async def health_check():
    """API健康检查"""
    # stats = agent_manager.get_stats()  # 暂时注释掉
    return {
        "status": "healthy",
        "timestamp": time.time(),
        "active_agents": 0,  # stats["active_agents"],
        "active_sessions": 0,  # stats["active_sessions"],
    }
