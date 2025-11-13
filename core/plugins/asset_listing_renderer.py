"""资产列表 Markdown 渲染相关的数据结构与渲染器。"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Iterable, Mapping, Optional, Sequence, Tuple


@dataclass(frozen=True)
class AssetPaginationView:
    """用于描述分页状态的值对象。"""

    page: int
    page_size: int
    total: Optional[int] = None
    has_more: Optional[bool] = None


@dataclass(frozen=True)
class AssetItemView:
    """资产条目的标准化视图。"""

    name: str
    identifier: str
    description: Optional[str] = None
    updated_at: Optional[str] = None
    extra: Mapping[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class AssetSectionView:
    """单个资产类别的渲染视图。"""

    kind: str
    title: str
    items: Sequence[AssetItemView] = field(default_factory=tuple)
    error: Optional[str] = None
    pagination: Optional[AssetPaginationView] = None


class AssetsMarkdownRenderer:
    """将资产视图信息渲染为 Markdown 字符串。"""

    def __init__(self, overview_title: str = "项目资产总览") -> None:
        self._overview_title = overview_title

    def render_sections(
        self,
        sections: Sequence[AssetSectionView],
        *,
        include_overview_heading: bool = True,
    ) -> str:
        """根据给定的资产分区渲染 Markdown 文本。"""
        lines = []
        if include_overview_heading:
            lines.append(f"# {self._overview_title}")
            lines.append("")

        for index, section in enumerate(sections):
            lines.extend(self._render_section(section))
            if index < len(sections) - 1:
                lines.append("")

        return "\n".join(lines).rstrip()

    def _render_section(self, section: AssetSectionView) -> Iterable[str]:
        """渲染单个分区。"""
        lines = [f"## {section.title}"]
        if section.error:
            lines.append(f"- 获取失败: {section.error}")
            return lines

        items = list(section.items)
        if not items:
            lines.append("- 暂无资产记录。")
            return self._append_pagination_if_needed(lines, section.pagination)

        for item in items:
            lines.extend(self._render_item(item))

        return self._append_pagination_if_needed(lines, section.pagination)

    def _render_item(self, item: AssetItemView) -> Iterable[str]:
        """渲染单条资产信息。"""
        lines = [f"- **名称**: {item.name} (ID: {item.identifier})"]
        description = (item.description or "").strip()
        lines.append(f"  - **描述**: {description or '暂无描述'}")
        updated = (item.updated_at or "").strip()
        lines.append(f"  - **更新于**: {updated or '未知'}")

        for label, value in self._iter_extra_fields(item.extra):
            lines.append(f"  - **{label}**: {value}")
        return lines

    @staticmethod
    def _iter_extra_fields(extra: Mapping[str, str]) -> Iterable[Tuple[str, str]]:
        for key, value in extra.items():
            if not key:
                continue
            yield key, value

    def _append_pagination_if_needed(
        self,
        lines: Iterable[str],
        pagination: Optional[AssetPaginationView],
    ) -> Iterable[str]:
        materialized = list(lines)
        if pagination is None:
            return materialized

        page_index = pagination.page if pagination.page >= 0 else 0
        total_label = (
            str(pagination.total)
            if pagination.total is not None and pagination.total >= 0
            else "未知"
        )
        if pagination.has_more is None:
            has_more_label = "未知"
        else:
            has_more_label = "是" if pagination.has_more else "否"
        materialized.append(
            f"- **分页**: 第 {page_index + 1} 页 / 每页 {max(pagination.page_size, 1)} 项，"
            f"总计 {total_label} 项，是否还有更多: {has_more_label}"
        )
        return materialized
