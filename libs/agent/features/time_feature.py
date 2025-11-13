from datetime import datetime
from typing import Dict, Any
import pytz

from my_act.base_feature import BaseFeature


class TimeFeature(BaseFeature):
    """Time Feature - 提供当前时间"""

    def __init__(self, timezone: str = "Asia/Shanghai"):
        super().__init__("time")
        self.timezone = timezone

    async def _setup(self) -> None:
        pass

    def get_runtime_context(self) -> Dict[str, Any]:
        """返回当前时间"""
        tz = pytz.timezone(self.timezone)
        now = datetime.now(tz)
        return {
            "current_time": now.strftime("%Y-%m-%d %H:%M:%S"),
            "timezone": self.timezone,
        }
