"""文件预览策略实现，负责按扩展名读取或转换文件内容。"""

from __future__ import annotations

import asyncio
import aiofiles
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Set

from markitdown import MarkItDown

DEFAULT_MAX_PREVIEW_CHARS = 16_000

# 纯文本扩展名集合，命中后直接按 UTF-8 读取
PLAIN_TEXT_EXTENSIONS: Set[str] = {
    ".txt",
    ".md",
    ".markdown",
    ".py",
    ".js",
    ".ts",
    ".jsx",
    ".tsx",
    ".java",
    ".c",
    ".cpp",
    ".h",
    ".cs",
    ".go",
    ".rs",
    ".json",
    ".yaml",
    ".yml",
    ".xml",
    ".toml",
    ".ini",
    ".html",
    ".css",
    ".scss",
    ".less",
    ".sh",
    ".bat",
    ".ps1",
    ".log",
}

# MarkItDown 支持的扩展名，命中后使用转换器提取文本
MARKITDOWN_SUPPORTED_EXTENSIONS: Set[str] = {
    ".pdf",
    ".docx",
    ".doc",
    ".pptx",
    ".ppt",
    ".xlsx",
    ".xls",
}


@dataclass(frozen=True)
class PreviewOutcome:
    """文件预览结果结构体。"""

    content: str
    preview_type: str
    message: str
    truncated: bool

    def as_dict(self) -> Dict[str, Any]:
        """以字典形式返回，方便与调用方数据合并。"""

        return {
            "content": self.content,
            "preview_type": self.preview_type,
            "message": self.message,
            "truncated": self.truncated,
        }


class FilePreviewer:
    """负责根据扩展名读取或转换文件内容。"""

    def __init__(self, markitdown: MarkItDown, *, max_preview_chars: int = DEFAULT_MAX_PREVIEW_CHARS) -> None:
        self._markitdown = markitdown
        self._max_preview_chars = max_preview_chars

    async def preview(self, target: Path) -> Dict[str, Any]:
        """对单个文件执行预览并返回标准字段。"""

        suffix = target.suffix.lower()
        if suffix in PLAIN_TEXT_EXTENSIONS:
            return await self._preview_plain_text(target)
        if suffix in MARKITDOWN_SUPPORTED_EXTENSIONS:
            return await self._preview_markitdown(target)
        return PreviewOutcome(
            content="",
            preview_type="unsupported",
            message=self._build_unsupported_message(suffix, target.name),
            truncated=False,
        ).as_dict()

    async def _preview_plain_text(self, target: Path) -> Dict[str, Any]:
        """读取纯文本文件。"""

        try:
            async with aiofiles.open(target, "r", encoding="utf-8", errors="ignore") as fp:
                content = await fp.read()
        except Exception as exc:  # pragma: no cover
            return PreviewOutcome(
                content="",
                preview_type="error",
                message=f"读取文本文件时出错: {exc}",
                truncated=False,
            ).as_dict()

        return self._finalize_content(
            content=content,
            preview_type="text",
            message=f"以纯文本格式预览 {target.name}",
        )

    async def _preview_markitdown(self, target: Path) -> Dict[str, Any]:
        """使用 MarkItDown 转换富文本文件。"""

        try:
            content = await asyncio.to_thread(self._convert_markdown, target)
        except Exception as exc:  # pragma: no cover
            return PreviewOutcome(
                content="",
                preview_type="error",
                message=f"使用 MarkItDown 转换文件时出错: {exc}",
                truncated=False,
            ).as_dict()

        return self._finalize_content(
            content=content,
            preview_type="markdown",
            message=f"从 {target.name} 提取的 Markdown 预览",
        )

    def _convert_markdown(self, target: Path) -> str:
        """同步执行 MarkItDown 转换。"""

        converted = self._markitdown.convert(str(target))
        return converted.text_content or ""

    def _finalize_content(self, *, content: str, preview_type: str, message: str) -> Dict[str, Any]:
        """统一截断内容并构造最终返回。"""

        truncated = len(content) > self._max_preview_chars
        if truncated:
            content = content[: self._max_preview_chars]
            message = f"{message} (内容已截断)"
        return PreviewOutcome(
            content=content,
            preview_type=preview_type,
            message=message,
            truncated=truncated,
        ).as_dict()

    @staticmethod
    def _build_unsupported_message(suffix: str, filename: str) -> str:
        """构造不支持预览的提示文案。"""

        if suffix:
            return f"不支持预览此文件类型 ({suffix})，请下载 {filename} 后查看。"
        return f"不支持预览 {filename}，请下载后查看。"
