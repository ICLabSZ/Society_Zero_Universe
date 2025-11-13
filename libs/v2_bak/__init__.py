"""
SimEngine V2: Clean, principle-driven simulation engine.

This version implements the core design principles:
- Single source of truth (immutable WorldState)
- Separation of data and logic (pure data containers vs stateless functions)
- Centralized control (Schedule-driven execution)  
- Dependency inversion (clean interfaces)
- KISS principle (single-responsibility classes)
"""

from .sim_engine import SimEngine
from .core_data import WorldState, Agent, Environment, StatePatch
from .function_registry import FunctionRegistry
from .schedule import Schedule
from .persistence import PersistenceManager

__version__ = "2.0.0"
__all__ = [
    "SimEngine",
    "WorldState", "Agent", "Environment", "StatePatch", 
    "FunctionRegistry",
    "Schedule",
    "PersistenceManager"
]