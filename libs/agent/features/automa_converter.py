
import json
import yaml  # Using YAML for clean, human-readable output

class AutomaToReplayHelper:
    """
    A helper tool to convert Automa workflow JSONs into a human-readable
    ReplayFeature step template. It handles direct conversions and
    flags complex, unsupported blocks for manual intervention.
    """

    # Map Automa block labels to our MCP tool names and default parameters
    AUTOMA_TO_MCP_MAP = {
        "event-click": {"tool": "browser_click", "param_map": {"selector": "element"}},
        "forms": {"tool": "browser_type", "param_map": {"selector": "element", "value": "text"}},
        "new-tab": {"tool": "browser_navigate", "param_map": {"url": "url"}},
        "get-text": {"tool": "browser_get_data", "param_map": {"selector": "element"}, "extra_params": {"attribute": "innerText"}},
        "attribute-value": {"tool": "browser_get_data", "param_map": {"selector": "element", "attributeName": "attribute"}},
        "element-scroll": {"tool": "browser_scroll", "param_map": {"selector": "element", "scrollY": "y", "scrollX": "x"}},
        "delay": {"tool": "time_sleep", "param_map": {"time": "seconds"}}, # Assuming we have a sleep tool
    }

    def __init__(self, automa_json_string: str):
        self.automa_data = json.loads(automa_json_string)
        # The node structure can be nested differently, need to find the right path
        if "drawflow" in self.automa_data and "Home" in self.automa_data["drawflow"]["drawflow"]:
             self.nodes = self.automa_data["drawflow"]["drawflow"]["Home"]["data"]
        elif "drawflow" in self.automa_data and "nodes" in self.automa_data["drawflow"]:
            self.nodes = self.automa_data["drawflow"]["nodes"]
        else:
            self.nodes = {}
        
        # For vueflow format, we need to build a lookup
        if isinstance(self.nodes, list):
            self.nodes = {node['id']: node for node in self.nodes}


    def convert(self) -> str:
        """
        Generates a human-readable template string from the Automa workflow.
        """
        output_steps = []
        warnings = []

        # Note: Automa workflows are a graph. A real implementation needs to
        # follow the `connections` or `edges`. For this PoC, we'll iterate linearly,
        # which works for simple workflows.
        
        sorted_nodes = sorted(self.nodes.values(), key=lambda n: n.get('pos_x', 0))

        for i, node in enumerate(sorted_nodes):
            step_id = f"step_{i+1}"
            node_label = node.get("name") or node.get("label")
            node_data = node.get("data", {})

            handler = getattr(self, f"handle_{node_label.replace('-', '_')}", self.handle_unsupported)
            step_template, warning = handler(step_id, node_data)

            if step_template:
                output_steps.append(step_template)
            if warning:
                warnings.append(warning)

        header = "# Automa to Replay Conversion Helper\n"
        warnings_header = "\n# --- Warnings and Manual Actions --- \n"
        steps_header = "\n# --- Generated Replay Steps --- \n"

        final_output = (
            header + 
            warnings_header + "\n".join(f"# - {w}" for w in warnings) +
            steps_header + "\n".join(output_steps)
        )
        
        return final_output

    def handle_unsupported(self, step_id: str, data: dict) -> (str, str):
        label = data.get('label', 'unknown_type')
        warning = f"Unsupported Automa block '{label}' found. It has been skipped."
        return None, warning

    def handle_javascript_code(self, step_id: str, data: dict) -> (str, str):
        """Handles the 'javascript-code' block by creating a placeholder."""
        js_code = data.get("code", "No code found.")
        
        warning = f"Step {step_id}: Manual Action Required for 'javascript-code' block."
        
        placeholder = f"""
#
# --- MANUAL ACTION REQUIRED for Step {step_id} ---
# REASON: This step uses custom JavaScript which cannot be automatically converted.
#         You must manually implement this logic as a new custom tool or a 
#         sequence of existing tools.
#
# ORIGINAL JAVASCRIPT:
# --------------------
# {js_code.replace('\n', '\n# ')}
# --------------------
#
# SUGGESTED REPLAY STEP (PLACEHOLDER):
- id: {step_id}
  tool: YOUR_CUSTOM_TOOL_HERE
  params: {{}}
  description: 'MANUAL TODO: Implement logic from JavaScript block.'
"""
        return placeholder, warning

    def _generate_step(self, step_id: str, automa_label: str, node_data: dict) -> (str, str):
        """Generic handler for simple mapped blocks."""
        if automa_label not in self.AUTOMA_TO_MCP_MAP:
            return self.handle_unsupported(step_id, {"label": automa_label})

        mapping = self.AUTOMA_TO_MCP_MAP[automa_label]
        tool_name = mapping["tool"]
        params = {}
        warning = None

        for automa_param, mcp_param in mapping["param_map"].items():
            if automa_param in node_data:
                params[mcp_param] = node_data[automa_param]
        
        if "extra_params" in mapping:
            params.update(mapping["extra_params"])

        # Special handling for typing, suggest parameterization
        if automa_label == "forms" and 'text' in params:
            warning = f"Step {step_id} ('{tool_name}'): Contains hardcoded text \"{params['text']}\". Consider replacing it with a `{{flow_input.variable_name}}`."

        step_dict = {
            "id": step_id,
            "tool": tool_name,
            "params": params,
            "description": node_data.get("description", f"Execute {tool_name}")
        }
        
        # Use yaml.dump for a clean, multiline string representation
        # Note: The output is a string, not direct YAML object.
        step_str = yaml.dump([step_dict], sort_keys=False, indent=2, allow_unicode=True)
        return step_str, warning

    def handle_event_click(self, step_id: str, data: dict) -> (str, str):
        return self._generate_step(step_id, "event-click", data)

    def handle_forms(self, step_id: str, data: dict) -> (str, str):
        return self._generate_step(step_id, "forms", data)

    def handle_get_text(self, step_id: str, data: dict) -> (str, str):
        return self._generate_step(step_id, "get-text", data)

    def handle_attribute_value(self, step_id: str, data: dict) -> (str, str):
        return self._generate_step(step_id, "attribute-value", data)

    def handle_new_tab(self, step_id: str, data: dict) -> (str, str):
        return self._generate_step(step_id, "new-tab", data)

    def handle_loop_data(self, step_id: str, data: dict) -> (str, str):
        loop_id = data.get("loopId", "unknown_loop")
        warning = f"Step {step_id}: Unsupported 'loop-data' block found (Loop ID: {loop_id})."
        placeholder = f"""
#
# --- UNSUPPORTED LOOP BLOCK for Step {step_id} ---
# REASON: The ReplayFeature does not support loops.
#         The steps that were inside this loop are listed below for manual review.
#         You may need to create a single custom tool that performs this entire loop's logic.
#
# Loop ID: {loop_id}
# Iterates {data.get('maxLoop', 'N')} times.
# --- (MANUAL IMPLEMENTATION REQUIRED) ---
"""
        return placeholder, warning

    def handle_conditions(self, step_id: str, data: dict) -> (str, str):
        warning = f"Step {step_id}: Unsupported 'conditions' block found. Only the primary path will be followed."
        placeholder = f"""
#
# --- UNSUPPORTED CONDITIONS BLOCK for Step {step_id} ---
# REASON: The ReplayFeature does not support conditional branching (IF/ELSE).
#         The converter will attempt to follow the primary success path, but manual review is required.
# --- (MANUAL IMPLEMENTATION REQUIRED) ---
"""
        return placeholder, warning

    # Add more handlers here...

def convert_automa_workflow(automa_json_content: str) -> str:
    """
    Takes the JSON content of an Automa workflow export and returns a
    human-readable ReplayStep template.
    """
    if not automa_json_content:
        return "# Error: Input JSON content is empty."
        
    try:
        helper = AutomaToReplayHelper(automa_json_content)
        return helper.convert()
    except Exception as e:
        return f"# Error during conversion: {e}"

