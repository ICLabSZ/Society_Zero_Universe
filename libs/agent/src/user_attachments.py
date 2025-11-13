"""
用户消息附件类型定义与工具函数。
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import asdict, dataclass, field
from typing import Any, Dict, Iterable, List, Optional, Sequence, Type, TypeVar


class AttachmentError(ValueError):
    """附件解析异常。"""


class UserAttachment(ABC):
    """用户消息附件抽象基类。"""

    attachment_type: str

    @abstractmethod
    def to_prompt_fragment(self) -> str:
        """转换为 LLM 提示片段。"""

    @abstractmethod
    def to_dict(self) -> Dict[str, Any]:
        """序列化为可持久化的数据结构。"""


@dataclass(slots=True)
class FileAttachment(UserAttachment):
    """文件附件信息。"""

    filename: str
    path: str
    original_name: Optional[str] = None
    size: Optional[int] = None
    md5: Optional[str] = None
    uploaded_at: Optional[str] = None
    attachment_type: str = field(init=False, default="file")

    def to_prompt_fragment(self) -> str:
        attributes = {
            "filename": self.original_name or self.filename,
            "path": self.path,
        }
        if self.size is not None:
            attributes["size"] = str(self.size)
        if self.md5:
            attributes["md5"] = self.md5
        parts = [f'{key}="{value}"' for key, value in attributes.items() if value]
        return f"<file {' '.join(parts)} />"

    def to_dict(self) -> Dict[str, Any]:
        data = asdict(self)
        data.pop("attachment_type", None)
        data["type"] = self.attachment_type
        return data


@dataclass(slots=True)
class QuoteAttachment(UserAttachment):
    """引用附件信息。"""

    label: str
    path: str
    attachment_type: str = field(init=False, default="quote")

    def to_prompt_fragment(self) -> str:
        label = self.label.strip() or self.path
        return f'<quote label="{label}" path="{self.path}" />'

    def to_dict(self) -> Dict[str, Any]:
        return {
            "type": self.attachment_type,
            "label": self.label,
            "path": self.path,
        }


AttachmentT = TypeVar("AttachmentT", bound=UserAttachment)


class AttachmentFactory:
    """附件对象工厂。"""

    _type_registry: Dict[str, Type[UserAttachment]] = {
        "file": FileAttachment,
        "quote": QuoteAttachment,
    }

    @classmethod
    def register(cls, attachment_type: str, attachment_cls: Type[UserAttachment]) -> None:
        cls._type_registry[attachment_type] = attachment_cls

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> UserAttachment:
        attachment_type = str(data.get("type") or "").strip().lower()
        if not attachment_type:
            raise AttachmentError("附件缺少 type 字段")

        attachment_cls = cls._type_registry.get(attachment_type)
        if attachment_cls is None:
            raise AttachmentError(f"不支持的附件类型: {attachment_type}")

        if attachment_cls is FileAttachment:
            return FileAttachment(
                filename=data.get("filename") or data.get("stored_name") or "",
                path=data.get("path") or "",
                original_name=data.get("original_name"),
                size=_safe_int(data.get("size")),
                md5=data.get("md5"),
                uploaded_at=data.get("uploaded_at"),
            )

        if attachment_cls is QuoteAttachment:
            return QuoteAttachment(
                label=data.get("label") or data.get("name") or "",
                path=data.get("path") or data.get("value") or "",
            )

        # 兜底：直接根据 dataclass 字段构造
        return attachment_cls(**{k: v for k, v in data.items() if k != "type"})

    @classmethod
    def from_iterable(cls, items: Iterable[Dict[str, Any]]) -> List[UserAttachment]:
        attachments: List[UserAttachment] = []
        for item in items:
            try:
                attachment = cls.from_dict(dict(item))
            except AttachmentError:
                continue
            if _is_valid_attachment(attachment):
                attachments.append(attachment)
        return attachments


def render_user_prompt(content: str, attachments: Sequence[UserAttachment]) -> str:
    """生成包含附件信息的提示文本。"""
    if not attachments:
        return content

    block_lines = ["<user_attachments>"]
    block_lines.extend(attachment.to_prompt_fragment() for attachment in attachments)
    block_lines.append("</user_attachments>")
    attachment_block = "\n".join(block_lines)

    trimmed = content.rstrip()
    if trimmed:
        return f"{trimmed}\n\n{attachment_block}"
    return attachment_block


def attachments_to_dicts(attachments: Sequence[UserAttachment]) -> List[Dict[str, Any]]:
    """附件对象列表转为可序列化的字典列表。"""
    return [attachment.to_dict() for attachment in attachments]


def _safe_int(value: Any) -> Optional[int]:
    try:
        if value is None:
            return None
        return int(value)
    except (ValueError, TypeError):
        return None


def _is_valid_attachment(attachment: UserAttachment) -> bool:
    if isinstance(attachment, FileAttachment):
        return bool(attachment.filename and attachment.path)
    if isinstance(attachment, QuoteAttachment):
        return bool(attachment.path)
    return True


__all__ = [
    "AttachmentError",
    "AttachmentFactory",
    "FileAttachment",
    "QuoteAttachment",
    "UserAttachment",
    "attachments_to_dicts",
    "render_user_prompt",
]
