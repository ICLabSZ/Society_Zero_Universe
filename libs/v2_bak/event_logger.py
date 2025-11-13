"""
SimEngine V2: EventLogger - Event tracking and auditing component.

Provides event logging capabilities for tracking what happens during simulation,
not just the resulting states. This enables debugging, analysis, and full
traceability of the simulation process.
"""

from typing import Dict, Any, List, Optional
from dataclasses import dataclass, field
from datetime import datetime
import logging

logger = logging.getLogger(__name__)


@dataclass
class Event:
    """Represents a single event in the simulation."""
    timestamp: datetime
    step: int
    node_id: Optional[str]
    event_type: str
    source: str  # Who/what triggered this event
    data: Dict[str, Any]
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert event to dictionary for serialization."""
        return {
            'timestamp': self.timestamp.isoformat(),
            'step': self.step,
            'node_id': self.node_id,
            'event_type': self.event_type,
            'source': self.source,
            'data': self.data
        }


class EventLogger:
    """
    Event logging system for simulation traceability.
    
    Collects events during simulation execution and provides
    methods to retrieve and clear them for persistence.
    """
    
    def __init__(self):
        """Initialize the event logger."""
        self.events: List[Event] = []
        self.current_step: int = 0
        self.current_node: Optional[str] = None
        
    def set_context(self, step: int, node_id: Optional[str] = None) -> None:
        """Set the current execution context for event logging.
        
        Args:
            step: Current simulation step
            node_id: Current node being executed (if applicable)
        """
        self.current_step = step
        self.current_node = node_id
        
    def log(self, event_type: str, source: str, data: Dict[str, Any]) -> None:
        """Log an event.
        
        Args:
            event_type: Type of event (e.g., 'agent_added', 'rule_executed', 'state_changed')
            source: Source of the event (e.g., agent ID, function name)
            data: Event-specific data
        """
        event = Event(
            timestamp=datetime.now(),
            step=self.current_step,
            node_id=self.current_node,
            event_type=event_type,
            source=source,
            data=data
        )
        self.events.append(event)
        logger.debug(f"Event logged: {event_type} from {source} at step {self.current_step}")
        
    def log_agent_added(self, agent_id: str, agent_type: str, archetype: str) -> None:
        """Convenience method for logging agent addition."""
        self.log(
            event_type='agent_added',
            source='WorldState.add_agent',
            data={
                'agent_id': agent_id,
                'agent_type': agent_type,
                'archetype': archetype
            }
        )
        
    def log_agent_removed(self, agent_id: str) -> None:
        """Convenience method for logging agent removal."""
        self.log(
            event_type='agent_removed',
            source='WorldState.remove_agent',
            data={'agent_id': agent_id}
        )
        
    def log_rule_execution(self, rule_name: str, target: str, result: Any) -> None:
        """Convenience method for logging rule execution."""
        self.log(
            event_type='rule_executed',
            source=f'rule:{rule_name}',
            data={
                'rule_name': rule_name,
                'target': target,
                'result': str(result) if result else None
            }
        )
        
    def log_state_change(self, target: str, attribute: str, old_value: Any, new_value: Any) -> None:
        """Convenience method for logging state changes."""
        self.log(
            event_type='state_changed',
            source=target,
            data={
                'attribute': attribute,
                'old_value': old_value,
                'new_value': new_value
            }
        )
        
    def drain_events(self) -> List[Event]:
        """Get all events and clear the buffer.
        
        Returns:
            List of all events since last drain
        """
        events = self.events.copy()
        self.events.clear()
        logger.debug(f"Drained {len(events)} events")
        return events
        
    def get_events(self) -> List[Event]:
        """Get all events without clearing the buffer.
        
        Returns:
            List of all current events
        """
        return self.events.copy()
        
    def clear(self) -> None:
        """Clear all events."""
        self.events.clear()
        logger.debug("Event logger cleared")
        
    def get_stats(self) -> Dict[str, Any]:
        """Get statistics about logged events.
        
        Returns:
            Dictionary with event statistics
        """
        event_types = {}
        for event in self.events:
            event_types[event.event_type] = event_types.get(event.event_type, 0) + 1
            
        return {
            'total_events': len(self.events),
            'event_types': event_types,
            'current_step': self.current_step,
            'current_node': self.current_node
        }