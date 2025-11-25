from fastapi import Request, HTTPException
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

class AuthMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        # 排除不需要认证的路径
        if (request.url.path == "/api/v5/ping" or
            request.url.path.startswith("/docs") or
            request.url.path.startswith("/api/auth") or
            request.url.path.startswith("/api/email") or
            request.url.path == "/api/v5/structures"):
            return await call_next(request)

        # OPTIONS请求（CORS预检请求）不需要认证
        if request.method == "OPTIONS":
            return await call_next(request)

        # 从请求头中获取用户ID
        user_id = request.headers.get("X-User-ID")

        # 如果没有用户ID，设置为None
        if not user_id:
            user_id = None

        # 将用户ID添加到请求状态中，以便后续处理函数使用
        request.state.user_id = user_id

        # 继续处理请求
        response = await call_next(request)
        return response