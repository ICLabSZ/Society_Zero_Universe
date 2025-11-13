"""SandboxFeature 已废弃。请改用 SpacePlugin。"""

class SandboxFeature:  # pragma: no cover - 占位兼容
    def __init__(self, *args, **kwargs) -> None:
        raise RuntimeError(
            "SandboxFeature 已移除，请使用 core.space_plugin.SpacePlugin 配合 SpaceManager。"
        )
