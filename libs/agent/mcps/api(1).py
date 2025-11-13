# fastmcp_service.py
from datetime import datetime, timezone
from typing import Any, Dict

import httpx
from fastmcp import FastMCP

# MCP 服务作为组合根暴露工具
mcp = FastMCP("Yunzhonghe BigData Service")

BASE_URL: str = "https://bigdata-gateway.yunzhonghe.com/api/open/v1/big/select/"
ORDER_STATS_ENDPOINT: str = "earvxhye"
AFTER_SALES_ENDPOINT: str = "czyjiyjb"
OPERATION_ENDPOINT: str = "rhefyjpm"
DEFAULT_TIMEOUT_SECONDS: float = 15.0

ApiPayload = Dict[str, str]
ApiResponse = Dict[str, Any]


def _build_url(endpoint: str) -> str:
    return f"{BASE_URL}{endpoint}"


def _build_payload(current: str, size: str, start_date: str, end_date: str) -> ApiPayload:
    # 确保分页与时间参数始终按接口要求使用字符串
    return {
        "current": str(current),
        "size": str(size),
        "start date": str(start_date),
        "end date": str(end_date),
    }


def _build_operation_payload(current: str, size: str, start_date: str, end_date: str, category_name: str  | None = None, customer_name: str | None = None):
    # 运营接口的payload构建，包含额外的品类和客户参数
    x: Dict[str, str]=  {
        "current": str(current),
        "size": str(size),
        "start_date": str(start_date),
        "end_date": str(end_date),

    }
    if category_name:
        x["category_name"] = category_name
    if customer_name:
        x["customer_name" ] = customer_name
    return x


async def _post_json(endpoint: str, body: ApiPayload) -> ApiResponse:
    headers: Dict[str, str] = {"Content-Type": "application/json"}
    async with httpx.AsyncClient(timeout=DEFAULT_TIMEOUT_SECONDS) as client:
        response = await client.post(_build_url(endpoint), headers=headers, json=body)
        response.raise_for_status()
        return response.json()


@mcp.tool
async def query_order_stats(
    current: str,
    size: str,
    start_date: str = "2025-01-01",
    end_date: str = "2025-10-02",
) -> ApiResponse:
    """
    查询订单统计数据。

    - 请求方式: POST
    - 接口路径: /earvxhye
    - 参数:
        * current: 当前页码（字符串类型）
        * size: 每页数据量（字符串类型）
        * start_date: 起始日期（ISO 8601 字符串，默认 2025-01-01）
        * end_date: 结束日期（ISO 8601 字符串，默认 2025-10-02）
    """
    payload = _build_payload(current, size, start_date, end_date)
    return await _post_json(ORDER_STATS_ENDPOINT, payload)


@mcp.tool
async def query_after_sales_stats(
    current: str,
    size: str,
    start_date: str = "2025-01-01",
    end_date: str = "2025-10-02",
) -> ApiResponse:
    """
    查询售后工单统计数据。

    - 请求方式: POST
    - 接口路径: /czyjiyjb
    - 参数:
        * current: 当前页码（字符串类型）
        * size: 每页数据量（字符串类型）
        * start_date: 起始日期（ISO 8601 字符串，默认 2025-01-01）
        * end_date: 结束日期（ISO 8601 字符串，默认 2025-10-02）
    """
    payload = _build_payload(current, size, start_date, end_date)
    return await _post_json(AFTER_SALES_ENDPOINT, payload)

@mcp.tool
def get_current_datetime() -> Dict[str, str]:
    """
    获取当前日期与时间（UTC）。

    - 返回:
        * iso_timestamp: ISO 8601 格式的完整时间戳
        * date: 当日日期（YYYY-MM-DD）
        * time: 当日时间（HH:MM:SS）
    """
    now = datetime.now(tz=timezone.utc)
    return {
        "iso_timestamp": now.isoformat(),
        "date": now.strftime("%Y-%m-%d"),
        "time": now.strftime("%H:%M:%S"),
    }

@mcp.tool
async def query_operation_stats(
    current: str,
    size: str,
    start_date: str = "2024-01-01",
    end_date: str = "2025-10-02",
    category_name: str = "",
    customer_name: str = "",
) -> ApiResponse:
    """
    查询运营统计数据。

    - 请求方式: POST
    - 接口路径: /rhefyjpm
    - 参数:
        * current: 当前页码（字符串类型）
        * size: 每页数据量（字符串类型）
        * start_date: 起始日期（ISO 8601 字符串，默认 2025-01-01）
        * end_date: 结束日期（ISO 8601 字符串，默认 2025-10-02）
        * category_name: 品类名称（字符串类型，默认为空）
        * customer_name: 客户名称（字符串类型，默认为空）
    """
    payload = _build_operation_payload(current, size, start_date, end_date, category_name, customer_name)
    return await _post_json(OPERATION_ENDPOINT, payload)



if __name__ == "__main__":
    mcp.run()
