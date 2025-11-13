"""测试 AgentSetsService 的基础行为。"""

import sys
from pathlib import Path
import tempfile

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from core.services.agent_sets_service import AgentSetsService


def test_agent_sets_service():
    """手工回归 AgentSetsService 的核心能力。"""

    print("=" * 60)
    print("测试 AgentSetsService")
    print("=" * 60)

    with tempfile.TemporaryDirectory() as tmpdir:
        workspace_path = Path(tmpdir)
        service = AgentSetsService(workspace_path)
        print(f"\n✓ 服务初始化成功: {service.sets_dir}")

        print("\n[测试 1] create_set_with_components -> summary")
        summary = service.create_set_with_components(
            name="示例集合",
            description="用于基本测试",
            tags=["alpha", "beta"],
            types=[
                {
                    "id": "type_user",
                    "name": "普通用户",
                    "archetype": "llm",
                    "persona": "你是一个普通用户",
                    "state_schema": {
                        "type": "object",
                        "properties": {
                            "trust": {
                                "type": "number",
                                "minimum": 0,
                                "maximum": 1,
                            }
                        },
                        "required": ["trust"],
                    },
                }
            ],
            agents=[
                {"type": "type_user", "persona": "A"},
            ],
        )
        print(f"✓ 创建成功: {summary}")
        set_id = summary["id"]

        print("\n[测试 2] list_set_summaries -> pagination")
        summaries, total = service.list_set_summaries(page=0, page_size=10)
        print(f"✓ total={total}, summaries={summaries}")

        print("\n[测试 3] get_set_detail -> 带分页")
        detail = service.get_set_detail(set_id, types_page=0, agents_page=0)
        print(f"✓ detail.version={detail['version']}")
        print(f"  types_page={detail['types_page']}")
        print(f"  agents_page={detail['agents_page']}")

        print("\n[测试 4] apply_patches -> JSON Patch")
        patches = [
            {
                "op": "add",
                "path": "/agents/-",
                "value": {"type": "type_user", "persona": "B", "state": {"trust": 0.6}},
            }
        ]
        updated_detail = service.apply_patches(
            set_id,
            patches,
            return_detail=True,
            agents_page_size=10,
        )
        print(f"✓ 更新后 agents_count={updated_detail['counts']['agents']}")

        print("\n[测试 5] if_exists=merge -> 追加类型/实例")
        merged_summary = service.create_set_with_components(
            name="示例集合",
            description="覆盖描述",
            tags=["gamma"],
            types=[
                {
                    "id": "type_user",
                    "name": "普通用户 (v2)",
                    "archetype": "llm",
                    "persona": "你是更新后的 persona",
                    "state_schema": {
                        "type": "object",
                        "properties": {
                            "trust": {"type": "number", "minimum": 0, "maximum": 1},
                            "mood": {"type": "string"},
                        },
                        "required": ["trust"],
                    },
                },
                {
                    "id": "type_bot",
                    "name": "机器人",
                    "archetype": "rule",
                    "persona": "你是一个机器人",
                    "state_schema": {
                        "type": "object",
                        "properties": {},
                    },
                },
            ],
            agents=[
                {"type": "type_bot"},
            ],
            if_exists="merge",
        )
        print(f"✓ merge summary={merged_summary}")

        merged_detail = service.get_set_detail(set_id)
        print(f"  merged detail counts={merged_detail['counts']}")

        print("\n[测试 6] delete_set")
        service.delete_set(set_id)
        summaries, total = service.list_set_summaries()
        print(f"✓ 删除成功，剩余 total={total}, summaries={summaries}")

    print("\n" + "=" * 60)
    print("所有测试通过！ ✓")
    print("=" * 60)


if __name__ == "__main__":
    test_agent_sets_service()
