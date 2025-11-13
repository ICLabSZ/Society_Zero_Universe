"""
JSON处理工具函数
"""

import json


def safe_json_dumps(obj):
    """安全的JSON序列化，处理不可序列化的对象"""
    try:
        return json.dumps(obj, ensure_ascii=False)
    except TypeError:
        # 如果对象不能直接序列化，转换为字符串
        if isinstance(obj, dict):
            safe_obj = {}
            for k, v in obj.items():
                safe_obj[str(k)] = str(v) if not isinstance(v, (dict, list)) else v
            return json.dumps(safe_obj, ensure_ascii=False)
        else:
            return json.dumps(
                {"type": "error", "content": f"无法序列化对象: {str(obj)}"},
                ensure_ascii=False,
            )
