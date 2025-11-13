"""
SimEngine V2: PersistenceManager - Handles all disk I/O operations.

Single responsibility for reading and writing WorldState snapshots,
experiment summaries, and managing the experiment directory structure.
"""

from typing import Dict, Any, List, Optional, TYPE_CHECKING
from pathlib import Path
import json
import time
import asyncio
import logging
from dataclasses import asdict
from datetime import datetime

from core_data import WorldState, Agent, Environment

if TYPE_CHECKING:
    from event_logger import Event

logger = logging.getLogger(__name__)


class PersistenceManager:
    """
    Handles all persistence operations for the simulation.
    Single responsibility for disk I/O operations.
    """
    
    def __init__(self, save_dir: str):
        """
        Initialize persistence manager with save directory.
        
        Args:
            save_dir: Directory to save all simulation data
        """
        self.save_dir = Path(save_dir)
        self.save_dir.mkdir(parents=True, exist_ok=True)
        
        # Create subdirectories
        self.checkpoints_dir = self.save_dir / "checkpoints"
        self.metadata_dir = self.save_dir / "metadata"
        self.logs_dir = self.save_dir / "logs"
        
        for dir_path in [self.checkpoints_dir, self.metadata_dir, self.logs_dir]:
            dir_path.mkdir(parents=True, exist_ok=True)
        
        # Initialize metadata
        self.experiment_metadata = self._load_metadata()
    
    def _load_metadata(self) -> Dict[str, Any]:
        """Load experiment metadata from disk."""
        metadata_file = self.metadata_dir / "experiment.json"
        
        if metadata_file.exists():
            try:
                with open(metadata_file, 'r') as f:
                    metadata = json.load(f)
                logger.info("Loaded existing experiment metadata")
                return metadata
            except Exception as e:
                logger.warning(f"Failed to load metadata: {e}")
        
        # Return default metadata
        return {
            "created_at": time.time(),
            "experiment_name": "simulation_experiment",
            "total_steps": 0,
            "last_checkpoint_step": -1
        }
    
    def _save_metadata(self) -> None:
        """Save experiment metadata to disk."""
        metadata_file = self.metadata_dir / "experiment.json"
        
        self.experiment_metadata["last_updated"] = time.time()
        
        try:
            with open(metadata_file, 'w') as f:
                json.dump(self.experiment_metadata, f, indent=2)
        except Exception as e:
            logger.error(f"Failed to save metadata: {e}")
    
    async def save_world_state(self, world_state: WorldState, events: Optional[List['Event']] = None) -> None:
        """
        Save a complete WorldState as a checkpoint with optional events.
        
        Args:
            world_state: The WorldState to save
            events: Optional list of events to save
        """
        checkpoint_file = self.checkpoints_dir / f"step_{world_state.step:06d}.json"
        
        try:
            # Convert WorldState to serializable format
            state_dict = {
                "step": world_state.step,
                "timestamp": time.time(),
                "globals": world_state.globals,
                "agents": {
                    agent_id: {
                        "id": agent.id,
                        "type": agent.type,
                        "archetype": agent.archetype,  # Include archetype
                        "state": agent.state
                    } for agent_id, agent in world_state.agents.items()
                },
                "environment": {
                    "type": world_state.environment.type,
                    "state": world_state.environment.state
                }
            }
            
            # Add events if provided
            if events:
                state_dict["events"] = [
                    {
                        "timestamp": event.timestamp.isoformat(),
                        "step": event.step,
                        "node_id": event.node_id,
                        "event_type": event.event_type,
                        "source": event.source,
                        "data": event.data
                    } for event in events
                ]
            
            # Save to file
            with open(checkpoint_file, 'w') as f:
                json.dump(state_dict, f, indent=2, default=self._json_serializer)
            
            # Update metadata
            self.experiment_metadata["last_checkpoint_step"] = world_state.step
            self.experiment_metadata["total_steps"] = max(
                self.experiment_metadata["total_steps"], world_state.step)
            self._save_metadata()
            
            # Save events to separate event log if provided
            if events:
                await self.save_events(world_state.step, events)
            
            logger.info(f"Saved WorldState checkpoint for step {world_state.step} with {len(events) if events else 0} events")
            
        except Exception as e:
            logger.error(f"Failed to save WorldState for step {world_state.step}: {e}")
            raise
    
    async def load_world_state(self, step: int) -> WorldState:
        """
        Load a WorldState from a checkpoint.
        
        Args:
            step: Step number to load
            
        Returns:
            WorldState for the specified step
        """
        checkpoint_file = self.checkpoints_dir / f"step_{step:06d}.json"
        
        if not checkpoint_file.exists():
            raise FileNotFoundError(f"Checkpoint not found for step {step}")
        
        try:
            with open(checkpoint_file, 'r') as f:
                state_dict = json.load(f)
            
            # Reconstruct WorldState
            agents = {}
            for agent_id, agent_data in state_dict["agents"].items():
                agents[agent_id] = Agent(
                    id=agent_data["id"],
                    type=agent_data["type"],
                    archetype=agent_data.get("archetype", "rule"),  # Default to "rule" for backward compatibility
                    state=agent_data["state"]
                )
            
            environment = Environment(
                type=state_dict["environment"]["type"],
                state=state_dict["environment"]["state"]
            )
            
            world_state = WorldState(
                step=state_dict["step"],
                globals=state_dict["globals"],
                agents=agents,
                environment=environment
            )
            
            logger.info(f"Loaded WorldState for step {step}")
            return world_state
            
        except Exception as e:
            logger.error(f"Failed to load WorldState for step {step}: {e}")
            raise
    
    async def get_available_checkpoints(self) -> List[int]:
        """
        Get list of available checkpoint step numbers.
        
        Returns:
            Sorted list of step numbers
        """
        steps = []
        
        for checkpoint_file in self.checkpoints_dir.glob("step_*.json"):
            try:
                # Extract step number from filename
                step_str = checkpoint_file.stem.split('_')[1]
                steps.append(int(step_str))
            except (IndexError, ValueError):
                logger.warning(f"Invalid checkpoint filename: {checkpoint_file.name}")
                continue
        
        return sorted(steps)
    
    async def save_summary(self, summary_data: Dict[str, Any]) -> None:
        """
        Save experiment summary report.
        
        Args:
            summary_data: Summary data to save
        """
        summary_file = self.save_dir / "experiment_summary.json"
        
        try:
            with open(summary_file, 'w') as f:
                json.dump(summary_data, f, indent=2, default=self._json_serializer)
            
            logger.info(f"Saved experiment summary to {summary_file}")
            
        except Exception as e:
            logger.error(f"Failed to save summary: {e}")
            raise
    
    async def save_events(self, step: int, events: List['Event']) -> None:
        """
        Save events to a separate event log file.
        
        Args:
            step: Step number
            events: List of events to save
        """
        events_file = self.logs_dir / f"events_step_{step:06d}.json"
        
        try:
            events_data = [
                {
                    "timestamp": event.timestamp.isoformat(),
                    "step": event.step,
                    "node_id": event.node_id,
                    "event_type": event.event_type,
                    "source": event.source,
                    "data": event.data
                } for event in events
            ]
            
            with open(events_file, 'w') as f:
                json.dump(events_data, f, indent=2, default=self._json_serializer)
            
            logger.debug(f"Saved {len(events)} events for step {step}")
            
        except Exception as e:
            logger.warning(f"Failed to save events for step {step}: {e}")
    
    async def load_events(self, step: int) -> List[Dict[str, Any]]:
        """
        Load events from a specific step.
        
        Args:
            step: Step number
            
        Returns:
            List of event dictionaries
        """
        events_file = self.logs_dir / f"events_step_{step:06d}.json"
        
        if not events_file.exists():
            return []
        
        try:
            with open(events_file, 'r') as f:
                events_data = json.load(f)
            return events_data
            
        except Exception as e:
            logger.warning(f"Failed to load events for step {step}: {e}")
            return []
    
    async def save_log(self, step: int, log_data: Dict[str, Any]) -> None:
        """
        Save step-specific log data.
        
        Args:
            step: Step number
            log_data: Log data to save
        """
        log_file = self.logs_dir / f"step_{step:06d}.json"
        
        try:
            with open(log_file, 'w') as f:
                json.dump(log_data, f, indent=2, default=self._json_serializer)
            
        except Exception as e:
            logger.warning(f"Failed to save log for step {step}: {e}")
    
    def get_experiment_info(self) -> Dict[str, Any]:
        """
        Get experiment information and statistics.
        
        Returns:
            Dictionary with experiment info
        """
        # Use a simple sync version for checkpoints
        available_checkpoints = []
        for checkpoint_file in self.checkpoints_dir.glob("step_*.json"):
            try:
                step_str = checkpoint_file.stem.split('_')[1]
                available_checkpoints.append(int(step_str))
            except (IndexError, ValueError):
                continue
        available_checkpoints.sort()
        
        return {
            "save_dir": str(self.save_dir),
            "metadata": self.experiment_metadata.copy(),
            "available_checkpoints": available_checkpoints,
            "total_checkpoints": len(available_checkpoints),
            "disk_usage_mb": self._calculate_disk_usage()
        }
    
    def _calculate_disk_usage(self) -> float:
        """Calculate total disk usage in MB."""
        total_size = 0
        
        for file_path in self.save_dir.rglob("*"):
            if file_path.is_file():
                try:
                    total_size += file_path.stat().st_size
                except OSError:
                    continue
        
        return total_size / (1024 * 1024)  # Convert to MB
    
    def _json_serializer(self, obj):
        """Custom JSON serializer for complex objects."""
        if isinstance(obj, Path):
            return str(obj)
        elif hasattr(obj, '__dict__'):
            return obj.__dict__
        else:
            return str(obj)
    
    async def create_branch(self, from_step: int, branch_name: str) -> 'PersistenceManager':
        """
        Create a new branch from a checkpoint.
        
        Args:
            from_step: Step to branch from
            branch_name: Name of the new branch
            
        Returns:
            New PersistenceManager for the branch
        """
        # Create branch directory
        branch_dir = self.save_dir / "branches" / branch_name
        
        # Create new persistence manager for branch
        branch_manager = PersistenceManager(str(branch_dir))
        
        # Load and save the source state to the branch
        source_state = await self.load_world_state(from_step)
        await branch_manager.save_world_state(source_state)
        
        # Update branch metadata
        branch_manager.experiment_metadata.update({
            "branch_name": branch_name,
            "branched_from": str(self.save_dir),
            "branched_from_step": from_step,
            "branched_at": time.time()
        })
        branch_manager._save_metadata()
        
        logger.info(f"Created branch '{branch_name}' from step {from_step}")
        return branch_manager