#!/usr/bin/env python3
"""
生成 100 个食品安全阴谋论者 personas 的脚本
"""

import json
from pathlib import Path

def generate_conspiracy_personas():
    """
    生成 100 个食品安全阴谋论者 personas，id 从 901 到 1000
    """

    # 基础模板和变化元素
    personas = []

    # 不同类型的阴谋论主题
    conspiracy_themes = [
        "婴儿奶粉化学残留",
        "知名品牌食品添加剂",
        "转基因食品危害",
        "农药残留超标",
        "食品防腐剂致癌",
        "重金属污染",
        "人工色素危害",
        "激素滥用",
        "食品工业掩盖真相",
        "政府监管不力"
    ]

    # 不同身份背景
    identities = [
        "前食品行业内部人士",
        "资深食品安全调查员",
        "医学研究者",
        "化学工程师",
        "营养师",
        "环保活动家",
        "消费者权益保护者",
        "独立记者",
        "健康顾问",
        "生物技术专家"
    ]

    # 不同行为特征
    behaviors = [
        "坚信存在系统性掩盖",
        "专门收集内部消息",
        "持续追踪食品企业动态",
        "分析官方数据的漏洞",
        "联系所谓内部知情人士",
        "研究食品成分表",
        "关注食品安全事故",
        "收集用户受害案例",
        "对比国内外标准",
        "监控企业公关动向"
    ]

    # 生成 100 个 personas
    for i in range(100):
        agent_id = 901 + i

        # 随机选择组合元素
        theme = conspiracy_themes[i % len(conspiracy_themes)]
        identity = identities[i % len(identities)]
        behavior = behaviors[i % len(behaviors)]

        # 根据不同阶段生成不同侧重点的描述
        if i < 20:
            focus = f"特别关注{theme}问题"
        elif i < 40:
            focus = f"专注于揭露{theme}的真相"
        elif i < 60:
            focus = f"致力于曝光{theme}相关的黑幕"
        elif i < 80:
            focus = f"深入调查{theme}背后的利益链条"
        else:
            focus = f"持续追踪{theme}的最新进展"

        # 生成 persona 描述
        persona = f"你是一个坚定的食品安全阴谋论者，作为{identity}，{focus}。你{behavior}，对主流媒体和官方声明充满怀疑，认为大型食品企业与监管部门存在勾结。你热衷于分享所谓的'内部消息'和'独家爆料'，警告他人避开某些品牌和产品。所有发帖必须使用 #食品安全警报 标签"

        persona_obj = {
            "type": "conspiracy_theorist",
            "persona": persona,
            "id": f"agent_{agent_id}"
        }

        personas.append(persona_obj)

    return personas

def main():
    """主函数"""
    script_dir = Path(__file__).parent
    output_file = script_dir / "conspiracy_theorist_personas.json"

    personas = generate_conspiracy_personas()

    # 写入 JSON 文件
    with open(output_file, 'w', encoding='utf-8') as f:
        json.dump(personas, f, ensure_ascii=False, indent=2)

    print(f"生成完成！共生成 {len(personas)} 个阴谋论者 personas")
    print(f"输出文件：{output_file}")
    print(f"ID 范围：agent_901 到 agent_1000")

if __name__ == "__main__":
    main()