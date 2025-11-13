#!/usr/bin/env python3
"""
将 1000_personas.txt 文件转换为 JSON 格式的脚本
"""

import json
import re
from pathlib import Path

def convert_personas(input_file: str, output_file: str):
    """
    将 personas 文本转换为 JSON 格式

    Args:
        input_file: 输入文本文件路径
        output_file: 输出 JSON 文件路径
    """
    input_path = Path(input_file)
    output_path = Path(output_file)

    if not input_path.exists():
        print(f"错误：输入文件 {input_file} 不存在")
        return

    personas = []

    with open(input_path, 'r', encoding='utf-8') as f:
        for line_num, line in enumerate(f, 1):
            line = line.strip()
            if not line:
                continue

            # 使用正则表达式匹配格式：数字. 描述
            match = re.match(r'^\d+\.\s*(.+)$', line)
            if match:
                persona_text = match.group(1)

                # 创建 JSON 对象
                persona_obj = {
                    "type": "social_user",
                    "persona": persona_text,
                    "id": f"agent_{line_num}"
                }

                personas.append(persona_obj)
            else:
                print(f"警告：第 {line_num} 行格式不正确，跳过: {line}")

    # 写入 JSON 文件
    with open(output_path, 'w', encoding='utf-8') as f:
        json.dump(personas, f, ensure_ascii=False, indent=2)

    print(f"转换完成！共转换了 {len(personas)} 个 personas")
    print(f"输出文件：{output_path}")

def main():
    """主函数"""
    script_dir = Path(__file__).parent
    input_file = script_dir / "1000_personas.txt"
    output_file = script_dir / "personas.json"

    convert_personas(input_file, output_file)

if __name__ == "__main__":
    main()