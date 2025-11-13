# libs/dag_engine/engine.py
import asyncio
import json
import logging
import time
import copy
from dataclasses import dataclass, field
from typing import Dict, Any, Callable, List, Set, Coroutine, Tuple

# --- 1. Core Data Structures ---

@dataclass
class DAGNode:
    """Represents a single node in the DAG."""
    node_id: str
    func: Callable[..., Coroutine[Any, Any, Any]]
    dependencies: Set[str] = field(default_factory=set)
    params: Dict[str, Any] = field(default_factory=dict)

@dataclass
class DAG:
    """Represents the entire DAG structure."""
    nodes: Dict[str, DAGNode] = field(default_factory=dict)

    def build_dependency_maps(self) -> Tuple[Dict[str, int], Dict[str, List[str]]]:
        """Builds the in-degree and adjacency list for the DAG and detects cycles."""
        adj = {node_id: [] for node_id in self.nodes}
        in_degree = {node_id: 0 for node_id in self.nodes}

        for node_id, node in self.nodes.items():
            for dep_id in node.dependencies:
                if dep_id not in self.nodes:
                    raise ValueError(f"Node '{node_id}' has an unknown dependency: '{dep_id}'")
                adj[dep_id].append(node_id)
                in_degree[node_id] += 1
        
        # Cycle detection using Kahn's algorithm
        in_degree_copy = in_degree.copy()
        queue = [node_id for node_id, degree in in_degree_copy.items() if degree == 0]
        count = 0
        while queue:
            current_node_id = queue.pop(0)
            count += 1
            for neighbor_id in adj[current_node_id]:
                in_degree_copy[neighbor_id] -= 1
                if in_degree_copy[neighbor_id] == 0:
                    queue.append(neighbor_id)

        if count != len(self.nodes):
            raise ValueError("Cycle detected in DAG.")

        return in_degree, adj

# --- 2. The Event-Driven Asynchronous Runner ---

class DAGRunner:
    """
    Executes a DAG asynchronously using an event-driven scheduler.
    """
    def __init__(self, dag: DAG, run_id: str = None):
        self.dag = dag
        self.run_id = run_id or f"{int(time.time())}"
        self.logger = self._setup_logger()
        try:
            self.in_degree_template, self.adj = self.dag.build_dependency_maps()
        except ValueError as e:
            self.logger.error(f"DAG initialization failed: {e}")
            # Re-raise the exception after logging to ensure the caller knows about the failure.
            raise e

    def _setup_logger(self) -> logging.Logger:
        logger = logging.getLogger(f"DAGRunner_{self.run_id}")
        logger.setLevel(logging.INFO)
        if not logger.handlers:
            import os
            log_dir = "logs"
            os.makedirs(log_dir, exist_ok=True)
            log_file = os.path.join(log_dir, f"dag_{self.run_id}.log")
            handler = logging.FileHandler(log_file)
            formatter = logging.Formatter('%(asctime)s - %(levelname)s - %(message)s')
            handler.setFormatter(formatter)
            logger.addHandler(handler)
        return logger

    async def _worker_wrapper(self, node_id: str, context: Dict[str, Any], completion_queue: asyncio.Queue):
        node = self.dag.nodes[node_id]
        self.logger.info(f"Starting execution of node '{node.node_id}'.")
        try:
            kwargs = node.params.copy()
            kwargs['context'] = context
            result = await node.func(**kwargs)
            await completion_queue.put(("success", node_id, result or {}))
            self.logger.info(f"Node '{node.node_id}' finished successfully.")
        except Exception as e:
            self.logger.error(f"Node '{node.node_id}' failed: {e}", exc_info=False)
            await completion_queue.put(("failure", node_id, e))

    async def _scheduler(
        self,
        completion_queue: asyncio.Queue,
        context: Dict[str, Any],
        in_degree: Dict[str, int],
        completed_nodes: Set[str],
        running_tasks: Dict[str, asyncio.Task],
        on_state_update: Callable[[Dict[str, Any]], Coroutine[Any, Any, None]]
    ):
        while running_tasks:
            status, node_id, result = await completion_queue.get()

            running_tasks.pop(node_id)

            if status == "failure":
                self.logger.error(f"Scheduler: Halting execution due to failure in node '{node_id}'.")
                for task in running_tasks.values():
                    task.cancel()
                raise result

            context.update(result)
            completed_nodes.add(node_id)

            if on_state_update:
                state = {"context": context, "completed_nodes": list(completed_nodes)}
                await on_state_update(state)

            for child_id in self.adj[node_id]:
                in_degree[child_id] -= 1
                if in_degree[child_id] == 0:
                    self.logger.info(f"Scheduler: Node '{child_id}' is now runnable.")
                    new_task = asyncio.create_task(
                        self._worker_wrapper(child_id, context, completion_queue)
                    )
                    running_tasks[child_id] = new_task

    async def run(
        self,
        initial_context: Dict[str, Any] = None,
        on_state_update: Callable[[Dict[str, Any]], Coroutine[Any, Any, None]] = None,
    ) -> Dict[str, Any]:
        if not self.adj:
            self.logger.error("Cannot run DAG due to initialization error.")
            return {}

        context = initial_context or {}
        completed_nodes: Set[str] = set()
        running_tasks: Dict[str, asyncio.Task] = {}
        completion_queue = asyncio.Queue()
        in_degree = self.in_degree_template.copy()

        self.logger.info(f"--- Starting DAG Execution (Run ID: {self.run_id}) ---")

        initial_nodes = [node_id for node_id, degree in in_degree.items() if degree == 0]
        if not initial_nodes:
            self.logger.info("No initial nodes to run.")
            return {"context": context, "completed_nodes": [], "error": "No initial nodes"}

        self.logger.info(f"Initial nodes: {initial_nodes}")
        for node_id in initial_nodes:
            task = asyncio.create_task(
                self._worker_wrapper(node_id, context, completion_queue)
            )
            running_tasks[node_id] = task

        final_state = {"context": context, "completed_nodes": [], "error": None}
        try:
            await self._scheduler(completion_queue, context, in_degree, completed_nodes, running_tasks, on_state_update)
            self.logger.info("--- DAG Execution Finished Successfully ---")
            final_state["completed_nodes"] = list(completed_nodes)
        except Exception as e:
            self.logger.error(f"--- DAG Execution Failed: {e} ---")
            final_state["error"] = str(e)
            final_state["completed_nodes"] = list(completed_nodes)
        
        return final_state

# --- 3. Configuration Loader ---

def load_dag_from_config(config: Dict[str, Any], functions: Dict[str, Callable]) -> DAG:
    dag = DAG()
    for node_config in config.get("nodes", []):
        node_id = node_config.get("id")
        func_name = node_config.get("function")
        if not node_id or not func_name:
            raise ValueError("Node config must have 'id' and 'function'")
        if func_name not in functions:
            raise ValueError(f"Function '{func_name}' not found.")
        if not asyncio.iscoroutinefunction(functions[func_name]):
            raise TypeError(f"Function '{func_name}' must be an async function.")
            
        dag.nodes[node_id] = DAGNode(
            node_id=node_id,
            func=functions[func_name],
            dependencies=set(node_config.get("dependencies", [])),
            params=node_config.get("params", {})
        )
    return dag
