from typing import List, Dict, Any

def _process_properties(properties: Dict[str, Any], defs: Dict[str, Any]) -> List[Dict[str, Any]]:
    """辅助函数：处理一个 'properties' 字典，并返回一个UI字段列表"""
    fields_list = []
    if not properties:
        return []

    for prop_name, prop_schema in properties.items():
        field = None
        # 调整分发逻辑：
        # 1. 任何直接包含 '$ref' 的属性都应被视为一个组，需要递归处理。
        #    这包括了之前用 `type: "group"` 标记的字段，以及像 `recommendation` 这样嵌套的BaseModel。
        #    我们需排除 'anyOf'，因为它有自己的特殊处理方式。
        if "$ref" in prop_schema:
            field = _process_group_property(prop_name, prop_schema, defs)
        # 2. 'anyOf' 用于处理 Union 类型，生成下拉选择器。
        elif "anyOf" in prop_schema:
            field = _process_anyof_property(prop_name, prop_schema, defs)
        # 3. 其他所有情况（如 string, number, boolean）都作为简单属性处理。
        else:
            field = _process_simple_property(prop_name, prop_schema)

        if field:
            fields_list.append(field)

    return fields_list

def _process_simple_property(name: str, schema: Dict[str, Any]) -> Dict[str, Any]:
    """处理一个简单的、非嵌套的属性"""
    field_type = schema.get("type")

    # 特殊处理数字数组，用于经纬度等场景
    if field_type == "array" and schema.get("items", {}).get("type") == "number":
        field_type = "array-number"

    field = {
        "name": name,
        "label": schema.get("title", name.replace("_", " ").title()),
        "description": schema.get("description", ""),
        "type": field_type,
        "defaultValue": schema.get("default")
    }

    # 通用能力：检查并添加 'visible_if' 条件
    if "visible_if" in schema:
        field["visible_if"] = schema["visible_if"]

    return field

def _process_anyof_property(name: str, schema: Dict[str, Any], defs: Dict[str, Any]) -> Dict[str, Any]:
    """处理带有 anyOf 和 $ref 的复杂属性，将其转换为 'select' 类型"""
    select_field = {
        "name": name,
        "label": schema.get("title", name.replace("_", " ").title()),
        "description": schema.get("description", ""),
        "type": "select",
        "options": []
    }

    # 提取默认值
    default_discriminator = schema.get("default", {}).get("type")
    if default_discriminator:
        select_field["defaultValue"] = default_discriminator

    # 遍历 anyOf 中的引用，构建 options
    for ref_obj in schema.get("anyOf", []):
        ref_path = ref_obj.get("$ref")
        if not ref_path:
            continue

        # 从 "#/$defs/RandomDistribution" 中提取 "RandomDistribution"
        def_key = ref_path.split('/')[-1]
        sub_schema = defs.get(def_key)
        if not sub_schema:
            continue

        option = {
            "label": sub_schema.get("title"),
            # 'value' 通常是子 schema 中 'type' 属性的 const 值
            "value": sub_schema.get("properties", {}).get("type", {}).get("const"),
            "subFields": []
        }

        # 查找并处理与此选项关联的参数 (subFields)
        params_ref_obj = sub_schema.get("properties", {}).get("params", {})
        params_ref_path = params_ref_obj.get("$ref")
        if params_ref_path:
            params_key = params_ref_path.split('/')[-1]
            params_schema = defs.get(params_key)
            if params_schema and "properties" in params_schema:
                # 递归调用 _process_properties 来处理子字段
                option["subFields"] = _process_properties(params_schema["properties"], defs)

        select_field["options"].append(option)

    # 通用能力：检查并添加 'visible_if' 条件
    if "visible_if" in schema:
        select_field["visible_if"] = schema["visible_if"]

    return select_field

def _process_group_property(name: str, schema: Dict[str, Any], defs: Dict[str, Any]) -> Dict[str, Any]:
    """处理一个复杂的、可递归展开的对象属性，将其转换为带有子字段的'group'。"""
    ref_path = schema.get("$ref", "")
    def_key = ref_path.split('/')[-1]
    sub_schema = defs.get(def_key, {})
    properties = sub_schema.get("properties", {})

    group_field = {
        "name": name,
        "label": schema.get("title", name.replace("_", " ").title()),
        "description": schema.get("description", ""),
        "type": "group",
        # 递归调用 _process_properties 来处理组内的子字段
        "subFields": _process_properties(properties, defs)
    }

    # 通用能力：检查并添加 'visible_if' 条件
    if "visible_if" in schema:
        group_field["visible_if"] = schema["visible_if"]

    return group_field

# def transform_schema_for_ui(original_schema: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
#     """
#     主转换函数：将后端原始的 Pydantic/FastAPI schema 转换为前端友好的UI结构。

#     Args:
#         original_schema: 从后端获取的原始 schema 列表。

#     Returns:
#         一个为UI渲染优化的、简化的结构列表。
#     """
#     print("原始")
#     print(original_schema)
#     ui_friendly_schema = []
#     for structure_schema in original_schema:
#         config_schema = structure_schema.get("config", {})
#         properties = config_schema.get("properties", {})
#         defs = config_schema.get("$defs", {})

#         ui_structure = {
#             "name": structure_schema.get("name"),
#             "description": structure_schema.get("description"),
#             "fields": _process_properties(properties, defs)
#         }
#         ui_friendly_schema.append(ui_structure)

#     return ui_friendly_schema

# def process_structure_schema(schema: Dict[str, Any]) -> Dict[str, Any]:
#     return _process_properties()

def transform_schema_for_ui(structure_schema: Dict[str, Any]) -> List[Dict[str, Any]]:
    """
    主转换函数：将后端原始的 Pydantic/FastAPI schema 转换为前端友好的UI结构。

    Args:
        original_schema: 从后端获取的原始 schema 列表。

    Returns:
        一个为UI渲染优化的、简化的结构列表。
    """

    config_schema = structure_schema.get("config", {})
    properties = config_schema.get("properties", {})
    defs = config_schema.get("$defs", {})

    ui_structure = {
        "name": structure_schema.get("name"),
        "description": structure_schema.get("description"),
        "fields": _process_properties(properties, defs)
    }
    return ui_structure

def _build_prompt_string_recursive(properties: Dict[str, Any], defs: Dict[str, Any], defaults: Dict[str, Any], indent_level: int) -> str:
    """递归辅助函数，用于构建提示字符串。"""
    prompt_lines = []
    indent_str = "  " * indent_level

    for prop_name, prop_schema in properties.items():
        description = prop_schema.get("description") or prop_schema.get("title", "")
        default_value = defaults.get(prop_name)

        if "$ref" in prop_schema:
            ref_key = prop_schema["$ref"].split('/')[-1]
            sub_schema = defs.get(ref_key, {})
            sub_properties = sub_schema.get("properties", {})
            sub_defaults = default_value if isinstance(default_value, dict) else {}

            prompt_lines.append(f"{indent_str}{prop_name}: {{  # {description}")
            nested_prompt = _build_prompt_string_recursive(sub_properties, defs, sub_defaults, indent_level + 1)
            prompt_lines.append(nested_prompt)
            prompt_lines.append(f"{indent_str}}}")

        elif "anyOf" in prop_schema:
            description = prop_schema.get("description") or prop_schema.get("title", "")
            default_value = defaults.get(prop_name, {})
            default_type = default_value.get("type")

            all_options = [
                ref["$ref"].split('/')[-1] for ref in prop_schema.get("anyOf", []) if "$ref" in ref
            ]
            option_names = [defs.get(opt, {}).get("properties", {}).get("type", {}).get("const") for opt in all_options]
            option_names_str = f"options: [{', '.join(filter(None, option_names))}]"

            prompt_lines.append(f"{indent_str}{prop_name}: {{  # {description}. {option_names_str}")

            for ref_obj in prop_schema.get("anyOf", []):
                ref_key = ref_obj.get("$ref", "").split('/')[-1]
                sub_schema = defs.get(ref_key)
                if not sub_schema:
                    continue

                current_type = sub_schema.get("properties", {}).get("type", {}).get("const")
                if not current_type:
                    continue

                is_default = (current_type == default_type)

                # 提取此选项的参数定义
                params_ref = sub_schema.get("properties", {}).get("params", {}).get("$ref")
                if not params_ref:
                    # 处理没有参数的选项，例如 'ConnectedDistribution'
                    option_block_lines = [
                        f'# --- 选项: \'{current_type}\'{" (默认)" if is_default else ""} ---',
                        f'type: "{current_type}",',
                        'params: {}',
                        f'# -----------------------------------'
                    ]
                else:
                    params_key = params_ref.split('/')[-1]
                    params_schema = defs.get(params_key, {})
                    params_properties = params_schema.get("properties", {})

                    # 如果是默认选项，使用顶层的默认参数，否则从参数定义中提取默认值
                    if is_default:
                        current_params_defaults = default_value.get("params", {})
                    else:
                        current_params_defaults = {
                            p_name: p_schema.get("default")
                            for p_name, p_schema in params_properties.items()
                            if "default" in p_schema
                        }


                    # 为参数递归生成字符串
                    params_str = _build_prompt_string_recursive(
                        params_properties, defs, current_params_defaults, indent_level + 2
                    )

                    option_block_lines = [
                        f'# --- 选项: \'{current_type}\'{" (默认)" if is_default else ""} ---',
                        f'type: "{current_type}",',
                        'params: {',
                        params_str,
                        '}',
                        f'# -----------------------------------'
                    ]

                # 如果不是默认选项，则注释掉整个块
                processed_lines = []
                if not is_default:
                    for line in option_block_lines:
                        # 确保不重复添加#
                        if line.strip().startswith('#'):
                             processed_lines.append(line)
                        else:
                             processed_lines.append("#" + line)
                else:
                    processed_lines = option_block_lines

                # 为块添加适当的缩进
                option_block_str = "\n".join([f"{indent_str}  {line}" for line in processed_lines])
                prompt_lines.append(option_block_str)

            prompt_lines.append(f"{indent_str}}}")

        else:
            # 简单类型
            default_str = f'"{default_value}"' if isinstance(default_value, str) else str(default_value)
            comment = f"  # {description}" if description else ""
            prompt_lines.append(f"{indent_str}{prop_name}: {default_str},{comment}")

    # 过滤掉空的行
    return "\n".join(filter(None, prompt_lines))


def transform_schema_to_prompt(schema: Dict[str, Any]) -> str:
    """
    将 Pydantic/FastAPI 的 JSON schema 转换为一个为大模型优化的、
    包含默认值和注释的字符串。

    Args:
        schema: 从 Pydantic 模型导出的 JSON schema 字典。

    Returns:
        一个格式化的、用于提示工程的字符串。
    """
    defs = schema.get("$defs", {})
    properties = schema.get("properties", {})

    # 提取顶层的默认值
    top_level_defaults = {}
    for prop_name, prop_schema in properties.items():
        if "default" in prop_schema:
            top_level_defaults[prop_name] = prop_schema["default"]

    # 递归构建主体
    body = _build_prompt_string_recursive(properties, defs, top_level_defaults, 1)

    return f"{{\n{body}\n}}"



