"""
SimEngine V2: Main SimEngine class - Clean single-responsibility entry point.

The SimEngine is the user-facing entry point that coordinates all components
without becoming a "god object". Each component has clear responsibilities.
"""

from typing import Dict, Any, Optional, Union, List
from pathlib import Path
import asyncio
import logging
import json
import yaml
import time

from core_data import WorldState, Agent, Environment, StatePatch
from function_registry import FunctionRegistry
from schedule import Schedule
from persistence import PersistenceManager
from event_logger import EventLogger

logger = logging.getLogger(__name__)


class SimEngine:
    """
    Clean, single-responsibility entry point for the simulation engine.
    Coordinates components without becoming a god object.
    """
    
    def __init__(self, save_dir: str, base_config: Union[str, dict] = None, **kwargs_configs):
        """
        Initialize the simulation engine with flexible configuration support.
        
        Args:
            save_dir: Directory to save experiment data
            base_config: Base configuration (file path or dict)
            **kwargs_configs: Additional configuration sources (file paths or dicts)
        """
        self.save_dir = save_dir
        
        # Load and merge configurations
        self.config = self._load_and_merge_configs(base_config, kwargs_configs)
        
        # Initialize components with clear responsibilities
        self.registries: List[FunctionRegistry] = []
        self.persistence_manager = PersistenceManager(save_dir)
        self.event_logger = EventLogger()  # Add event logger
        self.schedule: Optional[Schedule] = None
        self.current_world_state: Optional[WorldState] = None
        
        # Runtime state
        self.is_initialized = False
        
        logger.info(f"SimEngine initialized with save_dir: {save_dir}")
    
    def add_registry(self, registry: FunctionRegistry) -> None:
        """Add an external function registry to the engine.
        
        Args:
            registry: FunctionRegistry instance to add
        """
        from function_registry import get_registry_stats
        stats = get_registry_stats(registry)
        self.registries.append(registry)
        logger.info(f"Added registry with {stats['total_functions']} functions")
    
    @property
    def register(self) -> FunctionRegistry:
        """Get the primary function registry for decorator-based registration."""
        if not self.registries:
            # Create default registry if none added
            default_registry = FunctionRegistry()
            self.registries.append(default_registry)
        return self.registries[0]
    
    def _load_and_merge_configs(self, base_config: Union[str, dict], kwargs_configs: Dict[str, Any]) -> Dict[str, Any]:
        """Load and deeply merge multiple configuration sources.
        
        Args:
            base_config: Base configuration (file path or dict)
            kwargs_configs: Additional configuration sources
            
        Returns:
            Merged configuration dictionary
        """
        # Start with base config
        if base_config is None:
            merged_config = {}
        elif isinstance(base_config, dict):
            merged_config = base_config.copy()
        elif isinstance(base_config, str):
            merged_config = self._load_config_file(base_config)
        else:
            raise ValueError("base_config must be a file path (str), dict, or None")
        
        # Merge additional configs
        for config_name, config_source in kwargs_configs.items():
            if isinstance(config_source, dict):
                config_data = config_source
            elif isinstance(config_source, str):
                config_data = self._load_config_file(config_source)
            else:
                logger.warning(f"Skipping invalid config source: {config_name}")
                continue
            
            # Deep merge
            merged_config = self._deep_merge(merged_config, config_data)
            logger.debug(f"Merged config from: {config_name}")
        
        return merged_config
    
    def _deep_merge(self, base: Dict[str, Any], update: Dict[str, Any]) -> Dict[str, Any]:
        """Deeply merge two dictionaries.
        
        Args:
            base: Base dictionary
            update: Dictionary to merge into base
            
        Returns:
            Merged dictionary
        """
        result = base.copy()
        
        for key, value in update.items():
            if key in result and isinstance(result[key], dict) and isinstance(value, dict):
                result[key] = self._deep_merge(result[key], value)
            else:
                result[key] = value
        
        return result
    
    def _load_config_file(self, config_path: str) -> Dict[str, Any]:
        """Load configuration from a single file.
        
        Args:
            config_path: Path to configuration file
            
        Returns:
            Configuration dictionary
        """
        config_file = Path(config_path)
        
        if not config_file.exists():
            raise FileNotFoundError(f"Configuration file not found: {config_path}")
        
        try:
            if config_file.suffix.lower() in ['.yaml', '.yml']:
                with open(config_file, 'r') as f:
                    return yaml.safe_load(f)
            elif config_file.suffix.lower() == '.json':
                with open(config_file, 'r') as f:
                    return json.load(f)
            else:
                raise ValueError(f"Unsupported config file format: {config_file.suffix}")
        except Exception as e:
            logger.error(f"Failed to load config file {config_path}: {e}")
            raise
    
    async def _initialize(self) -> None:
        """Initialize the simulation components."""
        if self.is_initialized:
            return
        
        logger.info("Initializing simulation components...")
        
        # Create initial world state
        self.current_world_state = self._create_initial_world_state()
        
        # Compile schedule from configuration
        schedule_config = self.config.get('schedule', {})
        if not schedule_config:
            raise ValueError("No schedule configuration found")
        
        # Merge all registries for schedule creation
        primary_registry = self.register  # This ensures at least one registry exists
        
        # Merge functions from all registries into primary registry
        for registry in self.registries[1:]:  # Skip first (primary) registry
            # Merge environment functions
            primary_registry.env_fovs.update(registry.env_fovs)
            primary_registry.env_rules.update(registry.env_rules)
            primary_registry.env_empowers.update(registry.env_empowers)
            
            # Merge agent functions
            primary_registry.agent_rules.update(registry.agent_rules)
            primary_registry.agent_actions.update(registry.agent_actions)
            
            # Merge schedule functions
            primary_registry.selectors.update(registry.selectors)
            primary_registry.operators.update(registry.operators)
            primary_registry.converters.update(registry.converters)
        
        if len(self.registries) > 1:
            from function_registry import get_registry_stats
            stats = get_registry_stats(primary_registry)
            logger.info(f"Merged {len(self.registries)} registries with {stats['total_functions']} total functions")
        
        # Create schedule with merged registry
        self.schedule = Schedule(schedule_config, primary_registry)
        
        self.is_initialized = True
        logger.info("Simulation initialization completed")
    
    def _create_initial_world_state(self) -> WorldState:
        """Create the initial world state from configuration."""
        # Create agents
        agents = {}
        agents_config = self.config.get('agents', [])
        
        for agent_config in agents_config:
            agent_id = agent_config.get('id')
            if not agent_id:
                logger.warning("Agent configuration missing 'id', skipping...")
                continue
            
            agent = Agent(
                id=agent_id,
                type=agent_config.get('type', 'unknown'),           # Social role
                archetype=agent_config.get('archetype', 'rule'),    # Execution mechanism
                state=agent_config.get('state', {})
            )
            agents[agent_id] = agent
        
        # Create environment
        env_config = self.config.get('environment', {})
        environment = Environment(
            type=env_config.get('type', 'base'),
            state=env_config.get('state', {})
        )
        
        # Get global state
        globals_config = self.config.get('globals', {})
        
        world_state = WorldState(
            step=0,
            globals=globals_config,
            agents=agents,
            environment=environment
        )
        
        logger.info(f"Created initial world state with {len(agents)} agents")
        return world_state
    
    async def run(self, steps: int) -> None:
        """
        Run the simulation for the specified number of steps.
        Uses direct modification model - no patch collection/application.
        
        Args:
            steps: Number of simulation steps to execute
        """
        await self._initialize()
        
        if not self.schedule:
            raise RuntimeError("Schedule not initialized")
        
        logger.info(f"Starting simulation run for {steps} steps...")
        start_time = time.time()
        
        for step in range(steps):
            logger.info(f"--- Executing Step {self.current_world_state.step + 1} ---")
            
            # Update event logger context
            self.event_logger.set_context(step=self.current_world_state.step)
            
            # Execute one step through Schedule with event logging
            await self.schedule.execute_step(self.current_world_state, self.event_logger)
            
            # Advance step counter directly
            self.current_world_state.advance_step()
            
            # Save checkpoint with the already-modified state and events
            events = self.event_logger.drain_events()
            await self.persistence_manager.save_world_state(self.current_world_state, events=events)
            
            logger.info(f"Step {self.current_world_state.step} completed")
        
        total_time = time.time() - start_time
        logger.info(f"Simulation completed in {total_time:.2f} seconds")
        
        # Save final summary
        await self._save_experiment_summary(steps, total_time)
    
    async def resume(self, from_step: int = -1) -> None:
        """
        Resume simulation from a saved checkpoint.
        
        Args:
            from_step: Step to resume from. If -1, resumes from latest.
        """
        await self._initialize()
        
        # Find step to resume from
        available_steps = await self.persistence_manager.get_available_checkpoints()
        
        if not available_steps:
            logger.warning("No checkpoints found, cannot resume")
            return
        
        if from_step == -1:
            resume_step = max(available_steps)
        else:
            if from_step not in available_steps:
                raise ValueError(f"Step {from_step} checkpoint not found")
            resume_step = from_step
        
        logger.info(f"Resuming simulation from step {resume_step}")
        
        # Load world state from checkpoint
        self.current_world_state = await self.persistence_manager.load_world_state(resume_step)
        
        logger.info(f"Successfully resumed from step {resume_step}")
    
    async def create_parallel_world(self, from_step: int, branch_name: str) -> 'SimEngine':
        """
        Create a parallel world branch from a specific step.
        
        Args:
            from_step: Step to branch from
            branch_name: Name for the new branch
            
        Returns:
            New SimEngine instance for the parallel world
        """
        # Create branch using persistence manager
        branch_persistence = await self.persistence_manager.create_branch(from_step, branch_name)
        
        # Create new SimEngine for the branch
        branch_engine = SimEngine.__new__(SimEngine)
        branch_engine.save_dir = str(branch_persistence.save_dir)
        branch_engine.config = self.config.copy()
        branch_engine.registries = self.registries  # Share the same registries
        branch_engine.persistence_manager = branch_persistence
        branch_engine.schedule = None
        branch_engine.current_world_state = None
        branch_engine.is_initialized = False
        
        logger.info(f"Created parallel world branch '{branch_name}' from step {from_step}")
        return branch_engine
    
    async def _save_experiment_summary(self, steps_run: int, total_time: float) -> None:
        """Save experiment execution summary."""
        if not self.current_world_state:
            return
        
        summary = {
            'experiment_config': self.config,
            'execution_summary': {
                'steps_run': steps_run,
                'total_execution_time': total_time,
                'average_step_time': total_time / steps_run if steps_run > 0 else 0,
                'final_step': self.current_world_state.step
            },
            'world_state_summary': self.current_world_state.get_state_summary(),
            'function_registry_stats': self._get_registry_stats(),
            'completed_at': time.time()
        }
        
        await self.persistence_manager.save_summary(summary)
    
    def _get_registry_stats(self) -> Dict[str, Any]:
        """Get function registry statistics."""
        from function_registry import get_registry_stats
        return get_registry_stats(self.register)
    
    def get_experiment_info(self) -> Dict[str, Any]:
        """Get current experiment information."""
        info = {
            'save_dir': self.save_dir,
            'is_initialized': self.is_initialized,
            'registry_stats': self._get_registry_stats(),
            'num_registries': len(self.registries)
        }
        
        if self.current_world_state:
            info['current_world_state'] = self.current_world_state.get_state_summary()
        
        # Add persistence info
        info['persistence'] = self.persistence_manager.get_experiment_info()
        
        return info
    
    async def validate_configuration(self) -> List[str]:
        """
        Validate the loaded configuration.
        
        Returns:
            List of validation warnings/errors
        """
        issues = []
        
        # Check required sections
        required_sections = ['agents', 'environment', 'schedule']
        for section in required_sections:
            if section not in self.config:
                issues.append(f"Missing required section: '{section}'")
        
        # Validate agents
        agents_config = self.config.get('agents', [])
        agent_ids = set()
        
        for i, agent_config in enumerate(agents_config):
            if 'id' not in agent_config:
                issues.append(f"Agent {i} missing required 'id' field")
            else:
                agent_id = agent_config['id']
                if agent_id in agent_ids:
                    issues.append(f"Duplicate agent ID: '{agent_id}'")
                agent_ids.add(agent_id)
        
        # Validate schedule
        schedule_config = self.config.get('schedule', {})
        if 'nodes' not in schedule_config:
            issues.append("Schedule missing required 'nodes' field")
        else:
            nodes = schedule_config['nodes']
            node_ids = set()
            
            for node in nodes:
                if 'id' not in node:
                    issues.append("Schedule node missing required 'id' field")
                else:
                    node_id = node['id']
                    if node_id in node_ids:
                        issues.append(f"Duplicate schedule node ID: '{node_id}'")
                    node_ids.add(node_id)
                    
                    # Check dependencies reference valid nodes
                    for dep in node.get('dependencies', []):
                        if dep not in node_ids and dep not in [n.get('id') for n in nodes]:
                            issues.append(f"Node '{node_id}' depends on undefined node: '{dep}'")
        
        return issues
    
    def __repr__(self) -> str:
        return f"SimEngine(save_dir='{self.save_dir}', initialized={self.is_initialized})"