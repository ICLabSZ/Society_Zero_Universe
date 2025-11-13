"""
SimEngine V2: Schedule - The centralized brain of the simulation.

This module implements the new layered scheduling architecture:
- Schedule: Plan manager that holds StepFlow instances
- StepFlow: Single-step execution engine with DAG support
- StepNode: Compiled execution nodes with full data flow support

The architecture follows the comprehensive refactor guide principles.
"""

from typing import Dict, Any, List, Protocol, Callable, Optional, Union
import asyncio
import logging
import time
from dataclasses import dataclass, field

from core_data import WorldState, StatePatch, ExecutionContext, Agent

logger = logging.getLogger(__name__)


# Protocol definitions for Selectors, Operators, and Converters with ExecutionContext
class Selector(Protocol):
    """Protocol for selector functions - returns Agent objects directly."""
    async def __call__(self, params: Dict[str, Any], context: ExecutionContext) -> List[Agent]:
        """Select agents based on parameters and context.
        
        Returns:
            List of Agent objects (not IDs)
        """
        ...


class Operator(Protocol):
    """Protocol for operator functions - receives Agent objects directly."""
    async def __call__(self, agents: List[Agent], params: Dict[str, Any], context: ExecutionContext) -> Dict[str, Any]:
        """Execute operation on selected targets, directly modify world_state via context.
        
        Args:
            targets: Selected entities (agent IDs, Agent objects, or special identifiers)
            params: Static parameters from configuration
            context: Standardized execution context
            
        Returns:
            Execution information and results
        """
        ...


class Converter(Protocol):
    """Protocol for converter functions - uses ExecutionContext."""
    async def __call__(self, operator_results: List[Dict[str, Any]], params: Dict[str, Any], context: ExecutionContext) -> Dict[str, Any]:
        """Convert operator results into output for step context.
        
        Args:
            operator_results: Results from all operators in this node
            params: Static parameters from configuration
            context: Standardized execution context
            
        Returns:
            Converted output data
        """
        ...


@dataclass
class StepNode:
    """Compiled step node for execution with full data flow support."""
    id: str
    selector_func: Selector
    operator_funcs: List[Operator]          # Changed to support multiple operators
    converter_func: Optional[Converter]     # Added converter support
    inputs_config: Dict[str, Any]           # Added inputs configuration
    selector_params: Dict[str, Any]
    operators_params: List[Dict[str, Any]]  # Changed to list for multiple operators
    converter_params: Dict[str, Any]        # Added converter parameters
    dependencies: List[str]
    inputs: Dict[str, Any] = field(default_factory=dict)  # Runtime inputs from upstream nodes


class StepFlow:
    """Single-step flow execution engine.
    
    Responsibilities:
    - Hold a compiled DAG for a single simulation step
    - Execute the DAG with proper dependency resolution
    - Manage step-local context and data flow
    """
    
    def __init__(self, step_number: int, step_config: dict, function_registry: 'FunctionRegistry'):
        """Initialize StepFlow with step-specific configuration.
        
        Args:
            step_number: The step number this flow represents
            step_config: Configuration for this specific step
            function_registry: Registry containing all registered functions
        """
        self.step_number = step_number
        self.config = step_config
        self.registry = function_registry
        self.step_nodes: List[StepNode] = []
        self.dependencies: Dict[str, List[str]] = {}
        self.step_context: Dict[str, Any] = {}
        
        # Compile step configuration into executable nodes
        self._compile_step()
    
    def _compile_step(self) -> None:
        """Compile step configuration into executable StepNodes."""
        nodes_config = self.config.get('nodes', [])
        
        for node_config in nodes_config:
            try:
                step_node = self._compile_step_node(node_config)
                self.step_nodes.append(step_node)
                
                # Build dependency graph
                node_id = node_config['id']
                deps = node_config.get('dependencies', [])
                self.dependencies[node_id] = deps
                
            except Exception as e:
                logger.error(f"Failed to compile step node {node_config.get('id', 'unknown')}: {e}")
                raise
        
        logger.debug(f"Compiled step {self.step_number} with {len(self.step_nodes)} nodes")
    
    def _compile_step_node(self, node_config: Dict[str, Any]) -> StepNode:
        """Compile a single step node configuration with full data flow support."""
        node_id = node_config['id']
        
        # Compile selector
        selector_config = node_config.get('selector', {})
        selector_func, selector_params = self._compile_selector(selector_config)
        
        # Compile multiple operators 
        operators_config = node_config.get('operators', [])  # Now expects a list
        if not operators_config:
            # Backward compatibility: check for single 'operator' field
            single_operator = node_config.get('operator')
            if single_operator:
                operators_config = [single_operator]
        
        operator_funcs = []
        operators_params = []
        for op_config in operators_config:
            op_func, op_params = self._compile_operator(op_config)
            operator_funcs.append(op_func)
            operators_params.append(op_params)
        
        # Compile converter
        converter_config = node_config.get('converter', {})
        converter_func, converter_params = self._compile_converter(converter_config)
        
        # Get inputs configuration
        inputs_config = node_config.get('inputs', {})
        
        # Get dependencies
        dependencies = node_config.get('dependencies', [])
        
        return StepNode(
            id=node_id,
            selector_func=selector_func,
            operator_funcs=operator_funcs,
            converter_func=converter_func,
            inputs_config=inputs_config,
            selector_params=selector_params,
            operators_params=operators_params,
            converter_params=converter_params,
            dependencies=dependencies
        )
    
    def _compile_selector(self, selector_config: Dict[str, Any]) -> tuple[Selector, Dict[str, Any]]:
        """Compile selector configuration into callable function."""
        selector_type = selector_config.get('type', 'all_agents')
        params = {k: v for k, v in selector_config.items() if k != 'type'}
        
        # Built-in selectors
        if selector_type == 'all_agents':
            return self._all_agents_selector, params
        elif selector_type == 'by_type':
            return self._by_type_selector, params
        elif selector_type == 'by_archetype':
            return self._by_archetype_selector, params
        elif selector_type == 'by_id':
            return self._by_id_selector, params
        elif selector_type == 'environment':
            return self._environment_selector, params
        elif selector_type == 'custom':
            # Custom registered selector
            func_name = selector_config.get('function')
            if func_name and func_name in self.registry.selectors:
                selector_func = self.registry.selectors[func_name]['function']
                return selector_func, params
            else:
                raise ValueError(f"Custom selector function '{func_name}' not found")
        else:
            raise ValueError(f"Unknown selector type: {selector_type}")
    
    def _compile_operator(self, operator_config: Dict[str, Any]) -> tuple[Operator, Dict[str, Any]]:
        """Compile operator configuration into callable function."""
        operator_type = operator_config.get('type')
        params = {k: v for k, v in operator_config.items() if k != 'type'}
        
        if operator_type == 'rule':
            rule_name = operator_config.get('rule_name')
            if rule_name:
                return self._create_rule_operator(rule_name), params
            else:
                raise ValueError("Rule operator missing 'rule_name'")
        
        elif operator_type == 'action':
            action_name = operator_config.get('action_name')
            if action_name:
                return self._create_action_operator(action_name), params
            else:
                raise ValueError("Action operator missing 'action_name'")
        
        elif operator_type == 'instruct':
            return self._instruct_operator, params
        
        elif operator_type == 'custom':
            func_name = operator_config.get('function')
            if func_name and func_name in self.registry.operators:
                operator_func = self.registry.operators[func_name]['function']
                return operator_func, params
            else:
                raise ValueError(f"Custom operator function '{func_name}' not found")
        
        else:
            raise ValueError(f"Unknown operator type: {operator_type}")
    
    def _compile_converter(self, converter_config: Dict[str, Any]) -> tuple[Optional[Converter], Dict[str, Any]]:
        """Compile converter configuration into callable function."""
        if not converter_config:
            return None, {}
        
        converter_type = converter_config.get('type')
        params = {k: v for k, v in converter_config.items() if k != 'type'}
        
        if converter_type == 'aggregate':
            return self._aggregate_converter, params
        elif converter_type == 'filter':
            return self._filter_converter, params
        elif converter_type == 'summary':
            return self._summary_converter, params
        elif converter_type == 'passthrough':
            return self._passthrough_converter, params
        elif converter_type == 'custom':
            func_name = converter_config.get('function')
            if func_name and func_name in self.registry.converters:
                converter_func = self.registry.converters[func_name]['function']
                return converter_func, params
            else:
                raise ValueError(f"Custom converter function '{func_name}' not found")
        else:
            raise ValueError(f"Unknown converter type: {converter_type}")
    
    async def execute(self, world_state: WorldState, parent_context: ExecutionContext) -> Dict[str, Any]:
        """Execute this step's DAG, directly modify world_state, return execution metrics.
        
        Args:
            world_state: Current world state to modify directly
            parent_context: Execution context from parent Schedule
            
        Returns:
            Execution metrics and results for this step
        """
        logger.debug(f"Executing step {self.step_number} with {len(self.step_nodes)} nodes")
        
        # Reset step context
        self.step_context = {}
        start_time = time.time()
        
        try:
            # Use DAG execution with proper dependency resolution
            execution_results = await self._execute_dag_nodes(world_state, parent_context)
            
        except ImportError:
            logger.warning("DAG engine not available, falling back to sequential execution")
            # Fallback to sequential execution
            execution_results = await self._execute_sequential(world_state, parent_context)
        
        execution_time = time.time() - start_time
        
        return {
            "step_number": self.step_number,
            "nodes_executed": len(self.step_nodes),
            "execution_time": execution_time,
            "step_context": self.step_context.copy(),
            "results": execution_results
        }
    
    async def _execute_dag_nodes(self, world_state: WorldState, parent_context: ExecutionContext) -> List[Dict[str, Any]]:
        """Execute nodes using DAG dependency resolution."""
        # For now, implement basic topological sort
        # In full implementation, this would use a proper DAG execution engine
        
        executed = set()
        results = []
        
        # Simple dependency resolution - execute nodes when all dependencies are met
        while len(executed) < len(self.step_nodes):
            progress_made = False
            
            for node in self.step_nodes:
                if node.id in executed:
                    continue
                
                # Check if all dependencies are satisfied
                deps_satisfied = all(dep in executed for dep in node.dependencies)
                
                if deps_satisfied:
                    result = await self._execute_node(node, world_state, parent_context)
                    results.append(result)
                    executed.add(node.id)
                    progress_made = True
            
            if not progress_made:
                raise RuntimeError("Circular dependency detected in step nodes")
        
        return results
    
    async def _execute_sequential(self, world_state: WorldState, parent_context: ExecutionContext) -> List[Dict[str, Any]]:
        """Execute nodes sequentially without dependency resolution."""
        results = []
        
        for node in self.step_nodes:
            result = await self._execute_node(node, world_state, parent_context)
            results.append(result)
        
        return results
    
    async def _execute_node(self, node: StepNode, world_state: WorldState, parent_context: ExecutionContext) -> Dict[str, Any]:
        """Execute a single step node with full data flow support."""
        logger.debug(f"Executing node: {node.id}")
        
        # Create execution context for this node
        node_context = ExecutionContext(
            world=world_state,
            step=self,
            node=node,
            caller=parent_context.caller,
            event_logger=parent_context.event_logger  # Pass event logger from parent
        )
        
        # Resolve inputs from step context
        node.inputs = self._resolve_inputs(node.inputs_config)
        
        try:
            # Phase 1: Selector - Select targets
            targets = await node.selector_func(node.selector_params, node_context)
            
            # Phase 2: Operators - Execute operations on targets
            operator_results = []
            for i, (operator_func, operator_params) in enumerate(zip(node.operator_funcs, node.operators_params)):
                # Render template parameters
                rendered_params = self._render_template(operator_params, world_state, node.inputs)
                
                # Execute operator
                result = await operator_func(targets, rendered_params, node_context)
                operator_results.append(result)
            
            # Phase 3: Converter - Convert results for step context
            converted_output = {}
            if node.converter_func:
                converted_output = await node.converter_func(operator_results, node.converter_params, node_context)
            
            # Update step context with outputs
            if converted_output:
                self.step_context[node.id] = converted_output
            
            return {
                "node_id": node.id,
                "targets_count": len(targets),
                "operators_executed": len(operator_results),
                "operator_results": operator_results,
                "converted_output": converted_output
            }
            
        except Exception as e:
            logger.error(f"Failed to execute node {node.id}: {e}")
            raise
    
    def _resolve_inputs(self, inputs_config: Dict[str, Any]) -> Dict[str, Any]:
        """Resolve inputs from step context based on configuration."""
        resolved = {}
        
        for input_name, input_spec in inputs_config.items():
            if isinstance(input_spec, str):
                # Simple reference: "node_id.output_key"
                if '.' in input_spec:
                    node_id, output_key = input_spec.split('.', 1)
                    if node_id in self.step_context:
                        resolved[input_name] = self.step_context[node_id].get(output_key)
                else:
                    # Direct step context reference
                    resolved[input_name] = self.step_context.get(input_spec)
            
            elif isinstance(input_spec, dict):
                # Complex input specification with default values, transforms, etc.
                source = input_spec.get('source')
                default = input_spec.get('default')
                
                if source and '.' in source:
                    node_id, output_key = source.split('.', 1)
                    if node_id in self.step_context:
                        resolved[input_name] = self.step_context[node_id].get(output_key, default)
                    else:
                        resolved[input_name] = default
                else:
                    resolved[input_name] = default
        
        return resolved
    
    def _render_template(self, params: Dict[str, Any], world_state: WorldState, inputs: Dict[str, Any]) -> Dict[str, Any]:
        """Render template parameters with dynamic values supporting dot notation access."""
        rendered = {}
        
        # Build template context with dot-notation support
        template_context = {
            'step': world_state.step,
            'inputs': inputs,
            'context': self.step_context,
            'globals': world_state.globals
        }
        
        for key, value in params.items():
            if isinstance(value, str) and '{' in value and '}' in value:
                try:
                    # Use custom template renderer that supports dot notation
                    rendered[key] = self._resolve_template_string(value, template_context)
                except (KeyError, TypeError, AttributeError) as e:
                    # If template rendering fails, use original value
                    logger.warning(f"Template rendering failed for '{value}': {e}")
                    rendered[key] = value
            else:
                rendered[key] = value
        
        return rendered
    
    def _resolve_template_string(self, template: str, context: Dict[str, Any]) -> str:
        """Resolve template string with dot notation support.
        
        Supports patterns like:
        - {step} -> context['step']
        - {inputs.market_data} -> context['inputs']['market_data'] 
        - {globals.market_prices.food} -> context['globals']['market_prices']['food']
        - {context.node_id.result} -> context['context']['node_id']['result']
        """
        import re
        
        # Find all template variables: {variable} or {object.property.subproperty}
        template_pattern = r'\{([^}]+)\}'
        matches = re.finditer(template_pattern, template)
        
        result = template
        for match in matches:
            var_path = match.group(1).strip()  # e.g., "inputs.policy_impact"
            placeholder = match.group(0)  # e.g., "{inputs.policy_impact}"
            
            try:
                # Resolve dot notation path
                value = self._resolve_dot_path(var_path, context)
                
                # Replace placeholder with resolved value
                result = result.replace(placeholder, str(value))
                
            except (KeyError, TypeError, AttributeError):
                # If resolution fails, leave placeholder as is
                logger.debug(f"Could not resolve template variable: {var_path}")
                continue
        
        return result
    
    def _resolve_dot_path(self, path: str, context: Dict[str, Any]) -> Any:
        """Resolve a dot-notation path like 'inputs.policy_impact' in context.
        
        Args:
            path: Dot-separated path like 'inputs.policy_impact'
            context: Context dictionary to search in
            
        Returns:
            The resolved value
            
        Raises:
            KeyError: If path cannot be resolved
        """
        parts = path.split('.')
        current = context
        
        for part in parts:
            if isinstance(current, dict):
                if part not in current:
                    raise KeyError(f"Key '{part}' not found in context")
                current = current[part]
            elif hasattr(current, part):
                current = getattr(current, part)
            else:
                raise AttributeError(f"Attribute '{part}' not found")
        
        return current
    
    # Built-in selector implementations
    async def _all_agents_selector(self, params: Dict[str, Any], context: ExecutionContext) -> List[Agent]:
        """Select all agents."""
        return list(context.world.agents.values())
    
    async def _by_type_selector(self, params: Dict[str, Any], context: ExecutionContext) -> List[Agent]:
        """Select agents by social type."""
        agent_type = params.get('agent_type', '')
        return [agent for agent in context.world.agents.values() 
                if agent.type == agent_type]
    
    async def _by_archetype_selector(self, params: Dict[str, Any], context: ExecutionContext) -> List[Agent]:
        """Select agents by execution archetype."""
        archetype = params.get('archetype', '')
        return [agent for agent in context.world.agents.values() 
                if agent.archetype == archetype]
    
    async def _by_id_selector(self, params: Dict[str, Any], context: ExecutionContext) -> List[Agent]:
        """Select specific agents by ID."""
        agent_ids = params.get('agent_ids', [])
        if isinstance(agent_ids, str):
            agent_ids = [agent_ids]
        return [agent for aid in agent_ids 
                if (agent := context.world.agents.get(aid)) is not None]
    
    async def _environment_selector(self, params: Dict[str, Any], context: ExecutionContext) -> List[Agent]:
        """Special selector for environment operations - returns empty list."""
        # Environment is not an agent, handled specially by operators
        return []
    
    # Built-in operator implementations  
    def _create_rule_operator(self, rule_name: str):
        """Create a rule operator for the given rule name."""
        async def rule_operator(agents: List[Agent], params: Dict[str, Any], context: ExecutionContext) -> Dict[str, Any]:
            results = []
            
            # Special handling for environment selector
            if len(agents) == 0 and context.node and 'environment' in str(context.node.selector_func):
                # Execute environment rule
                if rule_name in self.registry.env_rules:
                    rule_func = self.registry.env_rules[rule_name]['function']
                    result = await rule_func(context.world.environment, context.world, params)
                    results.append({"target": "environment", "rule": rule_name, "result": result})
            else:
                # Execute agent rules directly on Agent objects
                for agent in agents:
                    if rule_name in self.registry.agent_rules:
                        rule_func = self.registry.agent_rules[rule_name]['function']
                        result = await rule_func(agent, context.world, params)
                        results.append({"target": agent.id, "rule": rule_name, "result": result})
            
            return {"rule_name": rule_name, "executions": results}
        
        return rule_operator
    
    def _create_action_operator(self, action_name: str):
        """Create an action operator for the given action name."""
        async def action_operator(agents: List[Agent], params: Dict[str, Any], context: ExecutionContext) -> Dict[str, Any]:
            results = []
            
            for agent in agents:
                if action_name in self.registry.agent_actions:
                    action_func = self.registry.agent_actions[action_name]['function']
                    result = await action_func(agent, context.world, params)
                    results.append({"target": agent.id, "action": action_name, "result": result})
            
            return {"action_name": action_name, "executions": results}
        
        return action_operator
    
    async def _instruct_operator(self, agents: List[Agent], params: Dict[str, Any], context: ExecutionContext) -> Dict[str, Any]:
        """Built-in instruction operator for LLM agents."""
        instruction = params.get('instruction', '')
        results = []
        
        for agent in agents:
            if agent.archetype == 'llm':
                # For now, just log the instruction - in full implementation would call LLM
                logger.info(f"Instructing agent {agent.id}: {instruction}")
                results.append({"target": agent.id, "instruction": instruction, "response": "Acknowledged"})
        
        return {"instruction": instruction, "executions": results}
    
    # Built-in converter implementations
    async def _aggregate_converter(self, operator_results: List[Dict[str, Any]], params: Dict[str, Any], context: ExecutionContext) -> Dict[str, Any]:
        """Aggregate operator results."""
        aggregation_type = params.get('type', 'count')
        
        if aggregation_type == 'count':
            total_executions = sum(len(result.get('executions', [])) for result in operator_results)
            return {"total_executions": total_executions}
        
        elif aggregation_type == 'success_rate':
            total = 0
            successful = 0
            for result in operator_results:
                for execution in result.get('executions', []):
                    total += 1
                    if execution.get('result'):
                        successful += 1
            
            rate = successful / total if total > 0 else 0
            return {"success_rate": rate, "successful": successful, "total": total}
        
        return {"aggregation_type": aggregation_type, "results": operator_results}
    
    async def _filter_converter(self, operator_results: List[Dict[str, Any]], params: Dict[str, Any], context: ExecutionContext) -> Dict[str, Any]:
        """Filter operator results based on criteria."""
        filter_key = params.get('key', 'result')
        filter_value = params.get('value')
        
        filtered_results = []
        for result in operator_results:
            for execution in result.get('executions', []):
                if execution.get(filter_key) == filter_value:
                    filtered_results.append(execution)
        
        return {"filtered_results": filtered_results, "count": len(filtered_results)}
    
    async def _summary_converter(self, operator_results: List[Dict[str, Any]], params: Dict[str, Any], context: ExecutionContext) -> Dict[str, Any]:
        """Create a summary of operator results."""
        total_operators = len(operator_results)
        total_executions = sum(len(result.get('executions', [])) for result in operator_results)
        
        summary = {
            "total_operators": total_operators,
            "total_executions": total_executions,
            "operator_types": [result.get('rule_name') or result.get('action_name') or result.get('instruction') 
                              for result in operator_results if result.get('rule_name') or result.get('action_name') or result.get('instruction')],
            "timestamp": context.world.step
        }
        
        return summary
    
    async def _passthrough_converter(self, operator_results: List[Dict[str, Any]], params: Dict[str, Any], context: ExecutionContext) -> Dict[str, Any]:
        """Pass through operator results without modification."""
        return {"operator_results": operator_results, "passthrough": True}


class Schedule:
    """The centralized plan manager of the simulation.
    
    Now acts as a plan manager that holds StepFlow instances.
    Responsibilities:
    - Compile schedule configuration into StepFlow instances
    - Coordinate multi-step execution
    - Provide unified interface for simulation engine
    """
    
    def __init__(self, schedule_config: Dict[str, Any], function_registry: 'FunctionRegistry'):
        """Initialize Schedule with configuration and compile StepFlow instances.
        
        Args:
            schedule_config: Configuration dictionary for the schedule
            function_registry: Registry containing all registered functions
        """
        self.config = schedule_config
        self.registry = function_registry
        self.step_flows: List[StepFlow] = []
        
        # Compile configuration into StepFlow instances
        self._compile_schedule()
    
    def _compile_schedule(self) -> None:
        """Compile schedule configuration into StepFlow instances."""
        # For simplicity, create a single StepFlow with all nodes
        # In full implementation, this could create multiple StepFlows for different phases
        
        step_flow = StepFlow(0, self.config, self.registry)
        self.step_flows.append(step_flow)
        
        logger.info(f"Compiled schedule with {len(step_flow.step_nodes)} nodes")
    
    async def execute_step(self, world_state: WorldState, event_logger: Optional['EventLogger'] = None) -> Dict[str, Any]:
        """Execute one complete simulation step using StepFlow.
        
        Args:
            world_state: Current world state to modify directly
            event_logger: Optional event logger for tracking events
            
        Returns:
            Execution results and metrics
        """
        logger.info(f"Executing step {world_state.step} with {len(self.step_flows)} step flows")
        
        # Create execution context with event logger
        from event_logger import EventLogger
        context = ExecutionContext(
            world=world_state,
            step=None,  # Will be set by StepFlow
            node=None,  # Will be set by individual nodes
            caller=self,
            event_logger=event_logger
        )
        
        # Execute the first (and currently only) StepFlow
        if self.step_flows:
            step_flow = self.step_flows[0]
            result = await step_flow.execute(world_state, context)
            logger.info("Step execution completed")
            return result
        else:
            logger.warning("No step flows configured")
            return {"step_number": world_state.step, "nodes_executed": 0}