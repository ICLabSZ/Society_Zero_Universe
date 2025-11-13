"""兼容层：继续向后兼容旧的导入路径。

真实实现已经迁移至 ``libs/simengine``，这里仅做转发。
"""

from simengine.llm_model_types import (  # noqa: F401
    ModelConfig,
    ModelProvider,
    ModelRuntime,
    ModelSelection,
)

__all__ = ["ModelConfig", "ModelProvider", "ModelRuntime", "ModelSelection"]
