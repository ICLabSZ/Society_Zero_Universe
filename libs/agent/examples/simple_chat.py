"""Simple example demonstrating the agent API."""

import asyncio

from libs.agent.src.agent import Agent
from libs.agent.src.tool_service import tool
from libs.agent.src.session import InMemorySessionStore
from libs.agent.src.session_repository import SessionRepository
from libs.agent.src.caches import PassthroughCache


async def main() -> None:
    @tool(description="Echo the provided text")
    async def echo(text: str) -> str:
        return text

    session_store = InMemorySessionStore()
    session_repository = SessionRepository(
        session_store,
        checkpoint_cache=PassthroughCache(),
    )
    agent = Agent(
        session_store=session_store,
        session_repository=session_repository,
        tools=[echo],
    )

    session = await agent.start_session()
    stream = await session.stream_chat("请用 echo 工具返回 hello")

    async for chunk in stream:
        print("Chunk:", chunk)

    stored = await agent.session_store.load(session.session_id)
    print("会话事件条数", len(stored.events))


if __name__ == "__main__":
    asyncio.run(main())
