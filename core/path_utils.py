"""
统一的路径处理和安全验证模块
提供安全、一致的路径验证、标准化和转换功能
"""

import os
import shlex
from pathlib import Path
from typing import Tuple, Optional, Union
import logging

from pathvalidate import (
    sanitize_filename,
    sanitize_filepath,
    is_valid_filename,
    is_valid_filepath,
    ValidationError,
)

logger = logging.getLogger(__name__)


class PathValidationError(Exception):
    """路径验证错误"""

    pass


class SecurePathHandler:
    """
    安全的路径处理器
    提供统一的路径验证、标准化和安全检查功能
    """

    # 工作区根目录 - 所有文件操作都限制在此目录内
    WORKSPACE_ROOT = "/workspace"

    # 允许的文件扩展名（可根据需要扩展）
    ALLOWED_EXTENSIONS = {
        ".py",
        ".js",
        ".ts",
        ".tsx",
        ".jsx",
        ".html",
        ".css",
        ".scss",
        ".sass",
        ".json",
        ".yaml",
        ".yml",
        ".xml",
        ".md",
        ".txt",
        ".csv",
        ".sql",
        ".sh",
        ".bat",
        ".ps1",
        ".dockerfile",
        ".gitignore",
        ".env",
        ".png",
        ".jpg",
        ".jpeg",
        ".gif",
        ".svg",
        ".ico",
        ".webp",
        ".pdf",
        ".doc",
        ".docx",
        ".xls",
        ".xlsx",
        ".ppt",
        ".pptx",
    }

    @classmethod
    def validate_and_normalize_path(
        cls, user_path: str
    ) -> Tuple[bool, str, Optional[str]]:
        """
        统一的路径验证和标准化

        Args:
            user_path: 用户提供的路径（相对或绝对）

        Returns:
            Tuple[bool, str, Optional[str]]: (is_valid, normalized_path, error_message)
        """
        try:
            # 1. 基本验证
            if not user_path or not user_path.strip():
                return False, "", "Empty path not allowed"

            # 去除首尾空格
            path = user_path.strip()

            # 2. 使用pathvalidate进行基本验证
            try:
                # 检查是否为有效的文件路径
                if not is_valid_filepath(path, platform="universal"):
                    # 尝试清理路径
                    sanitized = sanitize_filepath(path, platform="universal")
                    if sanitized != path:
                        logger.warning(f"Path sanitized: '{path}' -> '{sanitized}'")
                        path = sanitized
            except ValidationError as e:
                return False, "", f"Invalid path format: {str(e)}"

            # 3. 路径标准化
            normalized_path = os.path.normpath(path)

            # 4. 路径遍历攻击防护
            if ".." in normalized_path:
                return False, "", "Path traversal detected: '..' not allowed"

            # 5. 绝对路径检查
            if os.path.isabs(normalized_path):
                # 绝对路径必须在workspace内
                if not normalized_path.startswith(cls.WORKSPACE_ROOT):
                    return (
                        False,
                        "",
                        f"Absolute path must be within {cls.WORKSPACE_ROOT}",
                    )

                # 使用commonpath检查是否真的在workspace内
                try:
                    common = os.path.commonpath([cls.WORKSPACE_ROOT, normalized_path])
                    if common != cls.WORKSPACE_ROOT:
                        return False, "", f"Path outside workspace: {normalized_path}"
                except ValueError:
                    return False, "", f"Invalid path: {normalized_path}"
            else:
                # 相对路径转换为绝对路径进行检查
                abs_path = os.path.normpath(
                    os.path.join(cls.WORKSPACE_ROOT, normalized_path)
                )
                try:
                    common = os.path.commonpath([cls.WORKSPACE_ROOT, abs_path])
                    if common != cls.WORKSPACE_ROOT:
                        return (
                            False,
                            "",
                            f"Relative path resolves outside workspace: {normalized_path}",
                        )
                except ValueError:
                    return False, "", f"Invalid relative path: {normalized_path}"

                # 对于相对路径，返回相对形式（不加workspace前缀）
                # 这样调用者可以决定如何使用
                pass

            # 6. 文件扩展名检查（可选，根据需要启用）
            # file_ext = Path(normalized_path).suffix.lower()
            # if file_ext and file_ext not in cls.ALLOWED_EXTENSIONS:
            #     return False, "", f"File extension not allowed: {file_ext}"

            return True, normalized_path, None

        except Exception as e:
            logger.error(f"Path validation error: {e}")
            return False, "", f"Path validation failed: {str(e)}"

    @classmethod
    def safe_shell_quote(cls, path: str) -> str:
        """
        安全的shell参数转义

        Args:
            path: 需要转义的路径

        Returns:
            str: 转义后的安全路径
        """
        return shlex.quote(path)

    @classmethod
    def to_absolute_workspace_path(cls, path: str) -> str:
        """
        将路径转换为workspace内的绝对路径

        Args:
            path: 相对或绝对路径

        Returns:
            str: workspace内的绝对路径
        """
        is_valid, normalized_path, error = cls.validate_and_normalize_path(path)
        if not is_valid:
            raise PathValidationError(f"Invalid path: {error}")

        if os.path.isabs(normalized_path):
            return normalized_path
        else:
            return os.path.join(cls.WORKSPACE_ROOT, normalized_path)

    @classmethod
    def to_relative_workspace_path(cls, path: str) -> str:
        """
        将路径转换为相对于workspace的路径

        Args:
            path: 绝对或相对路径

        Returns:
            str: 相对于workspace的路径
        """
        is_valid, normalized_path, error = cls.validate_and_normalize_path(path)
        if not is_valid:
            raise PathValidationError(f"Invalid path: {error}")

        if os.path.isabs(normalized_path):
            if normalized_path.startswith(cls.WORKSPACE_ROOT):
                # 移除workspace前缀
                relative = os.path.relpath(normalized_path, cls.WORKSPACE_ROOT)
                return relative if relative != "." else ""
            else:
                raise PathValidationError(f"Path outside workspace: {normalized_path}")
        else:
            return normalized_path

    @classmethod
    def sanitize_filename(cls, filename: str) -> str:
        """
        清理文件名，移除不安全字符

        Args:
            filename: 原始文件名

        Returns:
            str: 清理后的安全文件名
        """
        result = sanitize_filename(filename, platform="universal")
        # 如果pathvalidate返回空字符串，使用默认名称
        return result if result.strip() else "untitled"

    @classmethod
    def is_safe_path(cls, path: str) -> bool:
        """
        快速检查路径是否安全

        Args:
            path: 待检查的路径

        Returns:
            bool: 路径是否安全
        """
        is_valid, _, _ = cls.validate_and_normalize_path(path)
        return is_valid


# 注意：便捷函数已移除，请直接使用 SecurePathHandler 类方法
