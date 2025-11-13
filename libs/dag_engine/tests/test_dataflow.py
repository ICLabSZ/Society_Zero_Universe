# libs/dag_engine/tests/test_dataflow.py

import unittest
import asyncio
from dag_engine.engine import DAG, DAGNode, DAGRunner

# --- Test Functions for Dataflow ---

async def produce_data(**kwargs):
    return {"initial_data": 100, "static_param": "hello"}

async def process_data(initial_data: int, **kwargs):
    if initial_data is None:
        raise ValueError("Input 'initial_data' not provided")
    return {"processed_data": initial_data * 2}

async def add_data(initial_data: int, **kwargs):
    if initial_data is None:
        raise ValueError("Input 'initial_data' not provided")
    return {"added_data": initial_data + 5}

async def combine_data(processed_data: int, added_data: int, **kwargs):
    if processed_data is None or added_data is None:
        raise ValueError("Required inputs not provided")
    return {"final_result": processed_data + added_data}

class TestDataflowDAGRunner(unittest.IsolatedAsyncioTestCase):

    def setUp(self):
        self.functions = {
            "produce": produce_data,
            "process": process_data,
            "add": add_data,
            "combine": combine_data,
        }

    async def test_successful_dataflow(self):
        """Tests that data is correctly passed between dependent nodes."""
        nodes = [
            DAGNode(node_id="A", func=self.functions["produce"]),
            DAGNode(node_id="B", func=self.functions["process"], dependencies={"A"}),
            DAGNode(node_id="C", func=self.functions["add"], dependencies={"A"}),
            DAGNode(node_id="D", func=self.functions["combine"], dependencies={"B", "C"})
        ]
        dag = DAG(nodes={n.node_id: n for n in nodes})
        runner = DAGRunner(dag, run_id="test_dataflow")
        
        final_state = await runner.run()

        self.assertIsNone(final_state.get("error"))
        outputs = final_state["outputs"]
        self.assertEqual(outputs["D"]["final_result"], 205) # (100*2) + (100+5)
        self.assertEqual(outputs["A"]["static_param"], "hello")

if __name__ == '__main__':
    unittest.main()
