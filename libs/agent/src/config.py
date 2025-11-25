"""Configuration helpers for the agent runtime."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

try:  # Python 3.11+
    import tomllib  # type: ignore[attr-defined]
except ModuleNotFoundError:  # pragma: no cover
    import tomli as tomllib  # type: ignore


@dataclass(slots=True)
class LLMConfig:
    base_url: str
    model: str
    api_key: str


_DEFAULT_CONFIG_PATH = Path(__file__).resolve().parents[1] / "config.toml"


def load_llm_config(path: Optional[str] = None) -> LLMConfig:
    """Load LLM configuration from a toml file or environment variables."""

    # Environment overrides highest priority
    env_base = os.environ.get("AGENT_LLM_BASE_URL")
    env_model = os.environ.get("AGENT_LLM_MODEL")
    env_key = os.environ.get("AGENT_LLM_API_KEY")

    config_data = {}

    config_path = path or os.environ.get("AGENT_LLM_CONFIG_PATH")
    if config_path:
        candidate = Path(config_path)
    else:
        candidate = _DEFAULT_CONFIG_PATH

    if candidate.exists():
        with candidate.open("rb") as f:
            config_data = tomllib.load(f).get("llm", {})

    base_url = env_base or config_data.get("base_url", os.getenv('OPENAI_BASE_URL'))
    model = env_model or config_data.get("model", "gpt-4o-mini")
    api_key = env_key or config_data.get("api_key", "")

    return LLMConfig(base_url=base_url, model=model, api_key=api_key)
