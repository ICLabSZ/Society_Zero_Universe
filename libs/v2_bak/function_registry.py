"""
SimEngine V2: FunctionRegistry - Clean registry without dependency injection chaos.

Simple registry that holds function references without being injected everywhere.
Functions are registered via decorators and retrieved by Schedule during compilation.
"""

from typing import Dict, Callable, Any, List
from functools import wraps
import inspect
import logging

logger = logging.getLogger(__name__)


class FunctionRegistry:
    """
    Clean function registry without dependency injection chaos.
    Stores function references to be retrieved during schedule compilation.
    """
    
    def __init__(self):
        # Environment functions
        self.env_fovs: Dict[str, Dict[str, Any]] = {}
        self.env_rules: Dict[str, Dict[str, Any]] = {}
        self.env_empowers: Dict[str, Dict[str, Any]] = {}
        
        # Agent functions
        self.agent_rules: Dict[str, Dict[str, Any]] = {}
        self.agent_actions: Dict[str, Dict[str, Any]] = {}
        
        # Schedule functions
        self.selectors: Dict[str, Dict[str, Any]] = {}
        self.operators: Dict[str, Dict[str, Any]] = {}
        self.converters: Dict[str, Dict[str, Any]] = {}
    
    @property
    def env(self):
        """Environment function registrar."""
        return EnvironmentRegistry(self)
    
    @property
    def agent(self):
        """Agent function registrar."""
        return AgentRegistry(self)
    
    @property
    def sched(self):
        """Schedule function registrar."""
        return ScheduleRegistry(self)


class EnvironmentRegistry:
    """Registry for environment-related functions."""
    
    def __init__(self, main_registry: FunctionRegistry):
        self._registry = main_registry
    
    def fov(self, desc: str = "", name: str = None):
        """Register a field of view function.
        
        Function signature: async def func(environment, world_state, params) -> List[str]
        """
        def decorator(func: Callable):
            func_name = name or func.__name__
            
            # Validate function signature
            sig = inspect.signature(func)
            params = list(sig.parameters.keys())
            if len(params) < 2:
                raise ValueError(f"FoV function {func_name} must have at least 2 parameters (environment, world_state)")
            
            # Store function with metadata
            self._registry.env_fovs[func_name] = {
                'function': func,
                'description': desc,
                'signature': sig
            }
            
            logger.debug(f"Registered environment FoV function: {func_name}")
            return func
        
        return decorator
    
    def rule(self, desc: str = "", name: str = None):
        """Register an environment rule function.
        
        Function signature: async def func(environment, world_state, params) -> List[StatePatch]
        """
        def decorator(func: Callable):
            func_name = name or func.__name__
            
            sig = inspect.signature(func)
            params = list(sig.parameters.keys())
            if len(params) < 2:
                raise ValueError(f"Environment rule {func_name} must have at least 2 parameters")
            
            self._registry.env_rules[func_name] = {
                'function': func,
                'description': desc,
                'signature': sig
            }
            
            logger.debug(f"Registered environment rule function: {func_name}")
            return func
        
        return decorator
    
    def empower(self, desc: str = "", name: str = None):
        """Register an environment empowerment function.
        
        Function signature: async def func(environment, world_state, agent_ids, params) -> List[StatePatch]
        """
        def decorator(func: Callable):
            func_name = name or func.__name__
            
            self._registry.env_empowers[func_name] = {
                'function': func,
                'description': desc,
                'signature': inspect.signature(func)
            }
            
            logger.debug(f"Registered environment empower function: {func_name}")
            return func
        
        return decorator


class AgentRegistry:
    """Registry for agent-related functions."""
    
    def __init__(self, main_registry: FunctionRegistry):
        self._registry = main_registry
    
    def rule(self, desc: str = "", name: str = None):
        """Register an agent rule function.
        
        Function signature: async def func(agent, world_state, params) -> List[StatePatch]
        """
        def decorator(func: Callable):
            func_name = name or func.__name__
            
            sig = inspect.signature(func)
            params = list(sig.parameters.keys())
            if len(params) < 2:
                raise ValueError(f"Agent rule {func_name} must have at least 2 parameters")
            
            self._registry.agent_rules[func_name] = {
                'function': func,
                'description': desc,
                'signature': sig
            }
            
            logger.debug(f"Registered agent rule function: {func_name}")
            return func
        
        return decorator
    
    def action(self, desc: str = "", name: str = None):
        """Register an agent action function.
        
        Function signature: async def func(agent_ids, world_state, params) -> List[StatePatch]
        """
        def decorator(func: Callable):
            func_name = name or func.__name__
            
            self._registry.agent_actions[func_name] = {
                'function': func,
                'description': desc,
                'signature': inspect.signature(func)
            }
            
            logger.debug(f"Registered agent action function: {func_name}")
            return func
        
        return decorator


class ScheduleRegistry:
    """Registry for schedule-related functions."""
    
    def __init__(self, main_registry: FunctionRegistry):
        self._registry = main_registry
    
    def selector(self, desc: str = "", name: str = None):
        """Register a selector function.
        
        Function signature: async def func(world_state, params) -> List[str]
        """
        def decorator(func: Callable):
            func_name = name or func.__name__
            
            sig = inspect.signature(func)
            params = list(sig.parameters.keys())
            if len(params) != 2:
                raise ValueError(f"Selector {func_name} must have exactly 2 parameters (world_state, params)")
            
            self._registry.selectors[func_name] = {
                'function': func,
                'description': desc,
                'signature': sig
            }
            
            logger.debug(f"Registered selector function: {func_name}")
            return func
        
        return decorator
    
    def operator(self, desc: str = "", name: str = None):
        """Register an operator function.
        
        Function signature: async def func(agent_ids, world_state, params) -> List[StatePatch]
        """
        def decorator(func: Callable):
            func_name = name or func.__name__
            
            sig = inspect.signature(func)
            params = list(sig.parameters.keys())
            if len(params) != 3:
                raise ValueError(f"Operator {func_name} must have exactly 3 parameters (agent_ids, world_state, params)")
            
            self._registry.operators[func_name] = {
                'function': func,
                'description': desc,
                'signature': sig
            }
            
            logger.debug(f"Registered operator function: {func_name}")
            return func
        
        return decorator
    
    def converter(self, desc: str = "", name: str = None):
        """Register a converter function.
        
        Function signature: async def func(results, params) -> Dict[str, Any]
        """
        def decorator(func: Callable):
            func_name = name or func.__name__
            
            sig = inspect.signature(func)
            params = list(sig.parameters.keys())
            if len(params) not in [2, 3]:  # Allow both old (2) and new (3) signatures
                raise ValueError(f"Converter {func_name} must have 2 parameters (results, params) or 3 parameters (results, params, context)")
            
            self._registry.converters[func_name] = {
                'function': func,
                'description': desc,
                'signature': sig
            }
            
            logger.debug(f"Registered converter function: {func_name}")
            return func
        
        return decorator


def get_registry_stats(registry: FunctionRegistry) -> Dict[str, Any]:
    """Get statistics about registered functions."""
    return {
        'environment': {
            'fovs': len(registry.env_fovs),
            'rules': len(registry.env_rules),
            'empowers': len(registry.env_empowers)
        },
        'agent': {
            'rules': len(registry.agent_rules),
            'actions': len(registry.agent_actions)
        },
        'schedule': {
            'selectors': len(registry.selectors),
            'operators': len(registry.operators),
            'converters': len(registry.converters)
        },
        'total_functions': (
            len(registry.env_fovs) + len(registry.env_rules) + len(registry.env_empowers) +
            len(registry.agent_rules) + len(registry.agent_actions) +
            len(registry.selectors) + len(registry.operators) + len(registry.converters)
        )
    }