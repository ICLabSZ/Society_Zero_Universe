
def dict_to_str(d) -> str:
    """
    将字典或类字典对象转换为字符串表示形式
    支持处理字典、列表、嵌套结构等多种情况
    """
    if d is None:
        return ""

    if isinstance(d, dict):
        return ", ".join([f"{k}: {str(v)}" for k, v in d.items()])
    elif isinstance(d, list):
        if not d:
            return "[]"
        if isinstance(d[0], dict):
            # 处理字典列表
            return "[" + ", ".join(["{" + dict_to_str(item) + "}" for item in d]) + "]"
        else:
            # 处理普通列表
            return ", ".join([str(item) for item in d])
    else:
        # 尝试将对象转换为字典
        try:
            return dict_to_str(vars(d))
        except:
            return str(d)

# def str_to_dict(s: str) -> dict:
#     return {k: v for k, v in [line.split(": ") for line in s.split("\n")]}

