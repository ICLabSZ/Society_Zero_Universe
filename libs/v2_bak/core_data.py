"""
SimEngine V2: Core data structures following the new architecture principles.

This module defines the fundamental data structures:
- WorldState: Immutable single source of truth
- Agent: Pure data container
- Environment: Pure data container  
- StatePatch: State change descriptor
"""

from typing import Dict, Any, List, Optional, Union, TYPE_CHECKING
from dataclasses import dataclass, field
import copy
import logging
from abc import ABC

if TYPE_CHECKING:
    from schedule import Schedule, StepFlow, StepNode

logger = logging.getLogger(__name__)


@dataclass
class Agent:
    """Pure data container for agent state - now mutable.
    
    Separates social role (type) from execution mechanism (archetype):
    - type: User-defined social identity (e.g., 'bank', 'user', 'government')
    - archetype: Framework-internal execution type ('rule' or 'llm')
    """
    id: str
    type: str  # Social role/identity (user-defined)
    archetype: str  # Execution mechanism ('rule' or 'llm')
    state: Dict[str, Any] = field(default_factory=dict)


@dataclass
class RuleAgent(Agent):
    """Rule-based agent with predefined archetype."""
    archetype: str = field(default="rule", init=False)
    
    def execute_rule(self, rule_name: str, params: Dict[str, Any]) -> Dict[str, Any]:
        """Execute a named rule with parameters."""
        # Placeholder for rule execution logic
        return {"rule": rule_name, "agent_id": self.id, "executed": True}


@dataclass
class LLMAgent(Agent):
    """LLM-driven agent with predefined archetype."""
    archetype: str = field(default="llm", init=False)
    
    def execute_instruction(self, instruction: str, context: Dict[str, Any]) -> Dict[str, Any]:
        """Execute an instruction using LLM capabilities."""
        # Placeholder for LLM instruction execution logic
        return {"instruction": instruction, "agent_id": self.id, "executed": True}


@dataclass
class Environment:
    """Pure data container for environment state - now mutable."""
    type: str
    state: Dict[str, Any] = field(default_factory=dict)


@dataclass
class StatePatch:
    """Describes a state change to be applied to WorldState."""
    target_id: str      # e.g., "agent_alice" or "environment" or "globals"
    attribute: str      # e.g., "state.money" or "market_price"
    operation: str      # "set", "add", "remove", "merge"
    value: Any
    source: str = ""    # Optional: source of the change for debugging


@dataclass(frozen=True)
class ExecutionContext:
    """Standardized execution context for all registered functions.
    
    Provides comprehensive context information while maintaining clear separation
    between static parameters and dynamic runtime context.
    """
    world: 'WorldState'              # Reference to current world state
    step: Optional['StepFlow']       # Reference to current StepFlow instance (None for direct calls)
    node: Optional['StepNode']       # Reference to current StepNode instance (None for direct calls)
    caller: Union['Schedule', Agent, Environment, str]  # Entity that initiated this function call
    event_logger: Optional['EventLogger'] = None  # Reference to event logger for traceability
    
    @property
    def step_number(self) -> int:
        """Get current step number from world state."""
        return self.world.step
    
    @property
    def node_inputs(self) -> Dict[str, Any]:
        """Get inputs from upstream nodes (empty dict if no node context)."""
        if self.node is None:
            return {}
        return getattr(self.node, 'inputs', {})
    
    def log_event(self, event_type: str, source: str, data: Dict[str, Any]) -> None:
        """Log an event if event logger is available.
        
        Args:
            event_type: Type of event
            source: Source of the event
            data: Event data
        """
        if self.event_logger:
            self.event_logger.log(event_type, source, data)


@dataclass
class WorldState:
    """Mutable single source of truth for simulation state - direct modification model."""
    step: int
    globals: Dict[str, Any] = field(default_factory=dict)
    agents: Dict[str, Agent] = field(default_factory=dict)
    environment: Environment = field(default_factory=lambda: Environment("base", {}))
    
    def apply_patch(self, patch: StatePatch) -> None:
        """Apply a single patch directly to this WorldState.
        
        Args:
            patch: The state change to apply
        """
        # Parse target and apply patch directly to self
        if patch.target_id == "globals":
            self._apply_patch_to_dict(self.globals, patch.attribute, patch.operation, patch.value)
        
        elif patch.target_id == "environment":
            env_dict = {"type": self.environment.type, "state": self.environment.state}
            self._apply_patch_to_dict(env_dict, patch.attribute, patch.operation, patch.value)
            # Update the environment object directly
            self.environment.type = env_dict["type"]
            self.environment.state = env_dict["state"]
        
        elif patch.target_id.startswith("agent_"):
            agent_id = patch.target_id[6:]  # Remove "agent_" prefix
            if agent_id in self.agents:
                agent = self.agents[agent_id]
                agent_dict = {"id": agent.id, "type": agent.type, "archetype": agent.archetype, "state": agent.state}
                self._apply_patch_to_dict(agent_dict, patch.attribute, patch.operation, patch.value)
                # Update the agent object directly
                agent.id = agent_dict["id"]
                agent.type = agent_dict["type"]
                agent.archetype = agent_dict["archetype"]
                agent.state = agent_dict["state"]
            else:
                logger.warning(f"Agent {agent_id} not found for patch: {patch}")
        
        else:
            logger.warning(f"Unknown target_id for patch: {patch.target_id}")
    
    def apply_patches(self, patches: List[StatePatch]) -> None:
        """Apply multiple patches in sequence directly to this WorldState.
        
        Args:
            patches: List of patches to apply
        """
        for patch in patches:
            try:
                self.apply_patch(patch)
            except Exception as e:
                logger.error(f"Failed to apply patch {patch}: {e}")
                # Continue with other patches
    
    def _apply_patch_to_dict(self, target_dict: Dict[str, Any], 
                            attribute: str, operation: str, value: Any) -> None:
        """Apply a patch to a dictionary using dot notation.
        
        Args:
            target_dict: Dictionary to modify
            attribute: Dot notation path (e.g., "state.money")
            operation: Operation type ("set", "add", "remove", "merge")
            value: Value to apply
        """
        # Parse nested attribute path
        parts = attribute.split('.')
        current = target_dict
        
        # Navigate to parent of target attribute
        for part in parts[:-1]:
            if part not in current:
                current[part] = {}
            current = current[part]
        
        final_attr = parts[-1]
        
        # Apply operation
        if operation == "set":
            current[final_attr] = value
        elif operation == "add":
            if final_attr not in current:
                current[final_attr] = 0
            current[final_attr] += value
        elif operation == "remove":
            if final_attr in current:
                del current[final_attr]
        elif operation == "merge":
            if final_attr not in current:
                current[final_attr] = {}
            if isinstance(value, dict):
                current[final_attr].update(value)
            else:
                current[final_attr] = value
        else:
            raise ValueError(f"Unknown operation: {operation}")
    
    def get_agent(self, agent_id: str) -> Optional[Agent]:
        """Get agent by ID."""
        return self.agents.get(agent_id)
    
    def get_agents_by_type(self, agent_type: str) -> List[Agent]:
        """Get all agents of a specific social type."""
        return [agent for agent in self.agents.values() if agent.type == agent_type]
    
    def get_agents_by_archetype(self, archetype: str) -> List[Agent]:
        """Get all agents of a specific archetype (execution mechanism)."""
        return [agent for agent in self.agents.values() if agent.archetype == archetype]
    
    def get_all_agents(self) -> List[Agent]:
        """Get all agents."""
        return list(self.agents.values())
    
    def add_agent(self, agent: Agent, event_logger: Optional['EventLogger'] = None) -> None:
        """Add an agent to the world state safely.
        
        Args:
            agent: Agent instance to add
            event_logger: Optional event logger for tracking
            
        Raises:
            ValueError: If agent with same ID already exists
        """
        if agent.id in self.agents:
            raise ValueError(f"Agent with ID '{agent.id}' already exists")
        
        # Validate archetype
        if agent.archetype not in ['rule', 'llm']:
            logger.warning(f"Unknown archetype '{agent.archetype}' for agent '{agent.id}'")
        
        self.agents[agent.id] = agent
        logger.debug(f"Added agent '{agent.id}' with type '{agent.type}' and archetype '{agent.archetype}'")
        
        # Log event if logger provided
        if event_logger:
            event_logger.log_agent_added(agent.id, agent.type, agent.archetype)
    
    def remove_agent(self, agent_id: str, event_logger: Optional['EventLogger'] = None) -> None:
        """Remove an agent from the world state safely.
        
        Args:
            agent_id: ID of agent to remove
            event_logger: Optional event logger for tracking
            
        Raises:
            ValueError: If agent doesn't exist
        """
        if agent_id not in self.agents:
            raise ValueError(f"Agent with ID '{agent_id}' does not exist")
        
        removed_agent = self.agents.pop(agent_id)
        logger.debug(f"Removed agent '{agent_id}' with type '{removed_agent.type}'")
        
        # Log event if logger provided
        if event_logger:
            event_logger.log_agent_removed(agent_id)
    
    def advance_step(self) -> None:
        """Increment step counter directly."""
        self.step += 1
    
    def get_state_summary(self) -> Dict[str, Any]:
        """Get a summary of the current state."""
        return {
            "step": self.step,
            "agent_count": len(self.agents),
            "agent_types": list(set(agent.type for agent in self.agents.values())),
            "agent_archetypes": list(set(agent.archetype for agent in self.agents.values())),
            "environment_type": self.environment.type,
            "globals_keys": list(self.globals.keys())
        }