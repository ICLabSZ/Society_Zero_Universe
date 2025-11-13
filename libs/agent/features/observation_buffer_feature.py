"""
Observation Buffer Feature

This feature automatically buffers long observations to save context space.
- Keeps only the most recent long observation visible
- Stores older long observations in files with buffer IDs
- Provides tools to retrieve buffered content when needed
- Uses content hashing to avoid duplicate buffering
"""

import hashlib
import time
import logging
from typing import List, Dict, Any, Set
from pathlib import Path
from dataclasses import dataclass, field

from my_act.base_feature import BaseFeature
from my_act.types import Tool, StructuredThoughtChunk
from my_act.agent_components import FeatureSetupContext

logger = logging.getLogger(__name__)


@dataclass
class BufferState:
    """Persistent state for observation buffering"""
    content_hash_to_buffer_id: Dict[str, str] = field(default_factory=dict)  # hash -> buffer_id
    buffer_counter: int = 0
    processed_observations: Set[str] = field(default_factory=set)  # hashes of already processed observations
    active_buffers: Set[str] = field(default_factory=set)  # currently active buffer_ids


class ObservationBufferFeature(BaseFeature):
    """
    Feature that automatically buffers long observations to manage context size.

    Key behaviors:
    - Detects observations longer than threshold
    - Keeps only the most recent N long observations visible
    - Buffers older ones to files with unique IDs
    - Uses content hashing to avoid duplicate processing
    - Provides tools for retrieving buffered content
    """

    def __init__(
        self,
        max_chars: int = 2000,  # Character threshold for "long" observations
        max_visible_long_obs: int = 1,  # Max long observations to keep visible
        buffer_dir_name: str = "observation_buffers"  # Directory name for buffers
    ):
        super().__init__(name="observation_buffer")
        self.max_chars = max_chars
        self.max_visible_long_obs = max_visible_long_obs
        self.buffer_dir_name = buffer_dir_name

        # Will be set during setup
        self.buffer_dir: Path = None
        self.state: BufferState = None
        self._agent_state = None

        # Runtime hash cache (not persisted)
        self._hash_cache: Dict[str, str] = {}  # cache_key -> content_hash

    async def _setup(self, context: FeatureSetupContext) -> None:
        """Initialize feature with agent state and file system"""
        self._agent_state = context.agent_state

        # Setup buffer directory
        self.buffer_dir = Path(self.buffer_dir_name)
        self.buffer_dir.mkdir(exist_ok=True)

        # Load or create state
        self.state = self._load_state()

        # Clean up orphaned buffer files on startup
        self._cleanup_orphaned_buffers()

        logger.info(f"ObservationBuffer initialized: {self.buffer_dir}, {len(self.state.active_buffers)} active buffers")
        # print(f"[BUFFER DEBUG] ObservationBufferFeature initialized - max_chars: {self.max_chars}, max_visible: {self.max_visible_long_obs}")

    def _load_state(self) -> BufferState:
        """Load persistent state from agent state"""
        state_data = self._agent_state.load("buffer_state")
        if not state_data:
            return BufferState()

        return BufferState(
            content_hash_to_buffer_id=state_data.get("content_hash_to_buffer_id", {}),
            buffer_counter=state_data.get("buffer_counter", 0),
            processed_observations=set(state_data.get("processed_observations", [])),
            active_buffers=set(state_data.get("active_buffers", []))
        )

    def _save_state(self):
        """Save state to agent state"""
        state_data = {
            "content_hash_to_buffer_id": self.state.content_hash_to_buffer_id,
            "buffer_counter": self.state.buffer_counter,
            "processed_observations": list(self.state.processed_observations),
            "active_buffers": list(self.state.active_buffers)
        }
        self._agent_state.save("buffer_state", state_data)

    def _cleanup_orphaned_buffers(self):
        """Remove buffer files that are no longer tracked in state"""
        if not self.buffer_dir.exists():
            return

        existing_files = set(f.stem for f in self.buffer_dir.glob("*.txt"))
        tracked_buffers = self.state.active_buffers

        orphaned = existing_files - tracked_buffers
        for buffer_id in orphaned:
            try:
                (self.buffer_dir / f"{buffer_id}.txt").unlink()
                logger.info(f"Cleaned up orphaned buffer: {buffer_id}")
            except Exception as e:
                logger.warning(f"Failed to clean up buffer {buffer_id}: {e}")

    async def on_before_llm(self, agent_context):
        """Buffer long observations before LLM call"""
        # print(f"[BUFFER DEBUG] on_before_llm called")

        # 获取所有turns（历史 + 当前）
        all_turns = agent_context.get_all_turns()
        # print(f"[BUFFER DEBUG] Found {len(all_turns)} total turns (including current)")

        if not all_turns:
            # print(f"[BUFFER DEBUG] No turns available")
            return

        # 收集所有长observation
        long_observations = []

        for turn_idx, turn in enumerate(all_turns):
            if not (hasattr(turn, 'assistant_answer') and turn.assistant_answer):
                # print(f"[BUFFER DEBUG] Turn {turn_idx} has no assistant_answer")
                continue

            components = turn.assistant_answer.components
            if not components:
                # print(f"[BUFFER DEBUG] Turn {turn_idx} has no components")
                continue

            # print(f"[BUFFER DEBUG] Checking turn {turn_idx} with {len(components)} components")

            for comp_idx, component in enumerate(components):
                # 检查组件类型和内容
                comp_type = getattr(component, 'component_type', 'unknown')
                chunk_type = getattr(component, 'chunk_type', None)

                # 更宽松的observation检测
                is_observation = (
                    comp_type == 'observation' or
                    comp_type == 'OBSERVATION' or
                    (chunk_type and str(chunk_type).lower().endswith('observation')) or
                    (hasattr(component, 'result') and hasattr(component, 'tool_name'))  # ObservationChunk特征
                )

                if is_observation:
                    # 获取观察内容
                    content = str(getattr(component, 'result', ''))
                    if len(content) > self.max_chars:
                        # print(f"[BUFFER DEBUG] Found long observation in turn {turn_idx}, comp {comp_idx}: {len(content)} chars (type: {comp_type})")
                        long_observations.append({
                            'turn_idx': turn_idx,
                            'comp_idx': comp_idx,
                            'component': component,
                            'content': content,
                            'hash': self._get_cached_hash(component, content)
                        })
                    # else:

                        # print(f"[BUFFER DEBUG] Found short observation in turn {turn_idx}, comp {comp_idx}: {len(content)} chars (type: {comp_type})")
                # else:
                    # print(f"[BUFFER DEBUG] Non-observation component in turn {turn_idx}, comp {comp_idx}: type={comp_type}, chunk_type={chunk_type}, has_result={hasattr(component, 'result')}, has_tool_name={hasattr(component, 'tool_name')}")

        # print(f"[BUFFER DEBUG] Found {len(long_observations)} long observations total")

        if len(long_observations) < 2:
            # print(f"[BUFFER DEBUG] Not enough long observations ({len(long_observations)} < 2), skipping buffering")
            return

        # Keep the most recent N observations visible, buffer the rest
        observations_to_buffer = long_observations[:-self.max_visible_long_obs]
        # print(f"[BUFFER DEBUG] Will buffer {len(observations_to_buffer)} observations, keep {self.max_visible_long_obs} visible")

        buffered_count = 0
        for i, obs_info in enumerate(observations_to_buffer):
            content_hash = obs_info['hash']
            # print(f"[BUFFER DEBUG] Processing observation {i+1}/{len(observations_to_buffer)}, hash: {content_hash[:8]}...")

            # Skip if already processed
            if content_hash in self.state.processed_observations:
                # Already buffered, replace with existing buffer ID
                buffer_id = self.state.content_hash_to_buffer_id.get(content_hash)
                if buffer_id:
                    # print(f"[BUFFER DEBUG] Reusing existing buffer: {buffer_id}")
                    old_content = obs_info['component'].result
                    obs_info['component'].result = f"BUFFERED_OBSERVATION(id={buffer_id}) - Use retrieve_buffered_observation tool to access full content"
                    # print(f"[BUFFER DEBUG] Replaced {len(old_content)} chars with buffer reference")
                continue

            # Create new buffer
            buffer_id = self._create_buffer(obs_info['content'])
            # print(f"[BUFFER DEBUG] Created new buffer: {buffer_id}")

            # Update state
            self.state.content_hash_to_buffer_id[content_hash] = buffer_id
            self.state.processed_observations.add(content_hash)
            self.state.active_buffers.add(buffer_id)

            # Replace observation content
            old_content = obs_info['component'].result
            obs_info['component'].result = f"BUFFERED_OBSERVATION(id={buffer_id}) - Use retrieve_buffered_observation tool to access full content"
            # print(f"[BUFFER DEBUG] Replaced {len(old_content)} chars with buffer reference")

            buffered_count += 1

        if buffered_count > 0:
            self._save_state()
            # print(f"[BUFFER DEBUG] Saved state with {len(self.state.active_buffers)} active buffers")
            yield StructuredThoughtChunk(
                text=f"[Buffer Manager] Buffered {buffered_count} long observations to save context space"
            )
        # else:
            # print(f"[BUFFER DEBUG] No new observations buffered")

    def _get_cache_key(self, component, content: str) -> str:
        """
        Generate a cache key for hash computation to avoid redundant calculations.

        Uses multiple strategies to uniquely identify observation content:
        1. Component object ID (most reliable for unchanged components)
        2. Content length + first/last chars (for quick change detection)
        3. Content checksum if component is reused with different content
        """
        # Strategy 1: Use component object ID as primary key
        obj_id = id(component)
        return str(obj_id)

        # Strategy 2: Add content fingerprint for collision detection
        content_len = len(content)
        if content_len > 100:
            # Use first 50 + last 50 chars as fingerprint
            fingerprint = content[:50] + content[-50:]
        else:
            fingerprint = content

        # Strategy 3: Include a simple checksum for extra safety
        checksum = hash(fingerprint) % 10000  # Keep it short

        return f"{obj_id}_{content_len}_{checksum}"

    def _get_cached_hash(self, component, content: str) -> str:
        """Get content hash from cache or compute and cache it"""
        cache_key = self._get_cache_key(component, content)

        if cache_key in self._hash_cache:
            return self._hash_cache[cache_key]

        # Cache miss - compute hash and store
        content_hash = self._calculate_content_hash(content)
        self._hash_cache[cache_key] = content_hash

        return content_hash

    def _calculate_content_hash(self, content: str) -> str:
        """Calculate hash of content, handling buffered observation references"""
        # Check if content is a buffered observation reference
        if content.startswith("READ_BUFFERED_OBSERVATION(id="):
            # Extract the original content part after the marker
            try:
                marker_end = content.find("), content is followed:\n")
                if marker_end != -1:
                    actual_content = content[marker_end + len("), content is followed:\n"):]
                    return hashlib.sha256(actual_content.encode('utf-8')).hexdigest()[:16]
            except:
                pass
        elif content.startswith("BUFFERED_OBSERVATION(id="):
            # This is a buffer reference, not actual content
            # Extract buffer_id and return a special hash
            try:
                start = content.find("id=") + 3
                end = content.find(")", start)
                if end != -1:
                    buffer_id = content[start:end]
                    return f"ref_{buffer_id}"
            except:
                pass

        # Regular content hashing
        return hashlib.sha256(content.encode('utf-8')).hexdigest()[:16]

    def _create_buffer(self, content: str) -> str:
        """Create a new buffer file and return buffer ID"""
        self.state.buffer_counter += 1
        buffer_id = f"obs_buf_{int(time.time())}_{self.state.buffer_counter}"

        buffer_path = self.buffer_dir / f"{buffer_id}.txt"
        try:
            with open(buffer_path, 'w', encoding='utf-8') as f:
                f.write(content)
            logger.info(f"Created buffer: {buffer_id} ({len(content)} chars)")
            return buffer_id
        except Exception as e:
            logger.error(f"Failed to create buffer {buffer_id}: {e}")
            raise

    def get_tools(self) -> List[Tool]:
        def retrieve_buffered_observation(buffer_id: str) -> str:
            """Retrieve the full content of a previously buffered observation"""
            try:
                buffer_path = self.buffer_dir / f"{buffer_id}.txt"
                if not buffer_path.exists():
                    return f"Error: Buffer {buffer_id} not found"

                with open(buffer_path, 'r', encoding='utf-8') as f:
                    content = f.read()

                # Return with special marker for potential re-buffering
                return f"READ_BUFFERED_OBSERVATION(id={buffer_id}), content is followed:\n{content}"

            except Exception as e:
                logger.error(f"Error reading buffer {buffer_id}: {e}")
                return f"Error reading buffer {buffer_id}: {str(e)}"

        def list_active_buffers() -> str:
            """List all currently active buffer IDs"""
            if not self.state.active_buffers:
                return "No active buffers"

            buffer_list = []
            for buffer_id in sorted(self.state.active_buffers):
                buffer_path = self.buffer_dir / f"{buffer_id}.txt"
                if buffer_path.exists():
                    size = buffer_path.stat().st_size
                    buffer_list.append(f"- {buffer_id} ({size} bytes)")
                else:
                    buffer_list.append(f"- {buffer_id} (file missing)")

            return f"Active buffers ({len(buffer_list)}):\n" + "\n".join(buffer_list)

        return [
            Tool(
                name="retrieve_buffered_observation",
                description="Retrieve the full content of a previously buffered long observation by its ID.",
                params={"buffer_id": {"type": "string", "description": "The buffer ID (e.g., 'obs_buf_1234_1')"}},
                func=retrieve_buffered_observation,
                required_params=["buffer_id"],
            ),
            Tool(
                name="list_active_buffers",
                description="List all currently active buffer IDs for debugging purposes.",
                params={},
                func=list_active_buffers,
                required_params=[],
            )
        ]

    def get_instruction(self) -> str:
        return f"""## Observation Buffer System
Long observations (>{self.max_chars} characters) are automatically buffered to save context space.
You can only see the most recent {self.max_visible_long_obs} long observation(s) directly.
For older long observations, you'll see a BUFFERED_OBSERVATION(id=xxx) reference.
Use the `retrieve_buffered_observation` tool to access the full content when needed."""

    async def cleanup(self) -> None:
        """
        Clean up resources on feature shutdown.
        Buffer files are now treated as persistent assets and are not deleted on cleanup
        to allow state to be preserved across sessions.
        """
        # logger.info("Skipping buffer file cleanup to preserve persistent assets.")
        await super().cleanup()