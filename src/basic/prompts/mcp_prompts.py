# prompts/mcp_prompts.py

MCP_ACTION_PROMPT_TEMPLATE = """
Available Tools:
{tools_prompt}

User Query: {query}
Query Parameters: {params}

{scratchpad_section}

{last_tool_result_section}

{instruction_section}

Based on the available tools, user query, scratchpad, and the last tool result, what is the next logical step?
Your response MUST be a JSON object:
{{
  "thought": "Your reasoning for the chosen action.",
  "action": "The name of the tool to use." # "finish" if the task is complete.
  # IF NOT YET FINISHED # "action_input": {{ "parameter_name": "value" ... }},
  # IF FINISHED # "final_answer": {final_output_guidance} # A comprehensive final answer to the User Query.
}}
"""

# MCP_FINAL_PROMPT_TEMPLATE is removed as its functionality is merged into MCP_ACTION_PROMPT_TEMPLATE


#   "thought": "Your detailed reasoning for the chosen action, outlining your step-by-step thinking.",
#   "action": "The name of the tool to use (e.g., 'namespace.tool_name') OR 'finish' if the task is complete and you can provide the final answer.",
#   "action_input": {{ "parameter_name": "value" }},  // REQUIRED if 'action' is a tool name. Omit this key entirely if 'action' is 'finish'.
#   "final_answer": "A comprehensive final answer to the user's query, synthesized from the preceding reasoning steps and tool results. // REQUIRED if 'action' is 'finish'. Omit this key entirely if 'action' is a tool name. {json_output_guidance}"