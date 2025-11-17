
import json
import re
import json_repair

class JSONParseError(Exception):
    def __init__(self, response: str, prompt: str):
        self.response = response
        self.prompt = prompt
        super().__init__(f"ResponseJSONParseError: {self.response[:100]}")

def safe_json_load(s: str) -> dict:
    """
    Safely parses a JSON string, attempting to extract JSON from a potentially larger string.
    Handles cases where the string might not be pure JSON, including markdown code blocks.
    """
    if not isinstance(s, str):
        # If s is already a dict (or list, etc.), return it directly.
        # This can happen if the LLM already returns a parsed JSON object.
        if isinstance(s, (dict, list)):
            return s
        raise TypeError(f"Input must be a string or a parsed JSON object (dict/list), got {type(s)}")

    try:
        return json.loads(s)
    except json.JSONDecodeError:
        # Attempt to extract from markdown-style JSON block
        match_md = re.search(r"```json\s*(\{.*?\})\s*```", s, re.DOTALL | re.IGNORECASE)
        if match_md:
            try:
                return json.loads(match_md.group(1))
            except json.JSONDecodeError:
                # Fall through if markdown extraction also fails
                pass

        # Attempt to extract the first valid-looking JSON object (curly braces)
        match_curly = re.search(r"(\{.*?\})", s, re.DOTALL)
        if match_curly:
            try:
                return json.loads(match_curly.group(0))
            except json.JSONDecodeError as e_inner:
                # If specific curly-brace extraction fails, it's more likely a fundamental issue
                raise ValueError(f"Failed to parse JSON even after regex extraction. Original error: {e_inner}. String excerpt: {s[:200]}") from e_inner

        # Attempt to extract the first valid-looking JSON array (square brackets)
        match_square = re.search(r"(\[.*?\])", s, re.DOTALL)
        if match_square:
            try:
                return json.loads(match_square.group(0))
            except json.JSONDecodeError as e_inner:
                 raise ValueError(f"Failed to parse JSON array even after regex extraction. Original error: {e_inner}. String excerpt: {s[:200]}") from e_inner

        # If all attempts fail, raise an error with a snippet of the string for context
        raise ValueError(f"Failed to parse JSON from string. String excerpt: {s[:200]}")


def save_json_load2(content: str) -> dict:

    content = content.strip()
    start_pos = content.find("{")
    end_pos = content.rfind("}")
    if end_pos != -1:
        # ✂️ 截取从开头到 } 的内容
        content = content[start_pos:end_pos + 1]
        # 🔄 转换成 json 对象
        try:
            content  = json_repair.loads(content)
        except json.JSONDecodeError as e:
            raise ValueError(f"JSON 解析错误: {content} \n >> {content}") from e
    else:
        raise JSONParseError(content, "save_json_load2")

    return content # type: ignore