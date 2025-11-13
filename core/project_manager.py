#!/usr/bin/env python
# -*- coding: utf-8 -*-

"""
ProjectManager - 项目元数据管理器

负责项目信息的加载、保存和管理。
"""

import asyncio
import json
import shutil
import time
from pathlib import Path
from typing import Dict, Any, Optional
import logging

logger = logging.getLogger(__name__)


class ProjectManager:
    """项目元数据管理器"""

    @staticmethod
    def get_project_dir(project_id: str) -> Path:
        """获取项目目录"""
        # 从当前文件 (__file__) 的位置计算出项目根目录
        # __file__ -> core/project_manager.py
        # .parent -> core/
        # .parent -> 根目录
        project_root = Path(__file__).resolve().parent.parent
        return project_root / "data" / "projects" / project_id

    @staticmethod
    def get_project_metadata_file(project_id: str) -> Path:
        """获取项目元数据文件路径"""
        return ProjectManager.get_project_dir(project_id) / "project.json"

    @staticmethod
    async def create_project_metadata(project_id: str, name: Optional[str] = None) -> Dict[str, Any]:
        """创建项目元数据文件"""
        project_dir = ProjectManager.get_project_dir(project_id)
        project_dir.mkdir(parents=True, exist_ok=True)

        default_name = f"项目 {project_id[-8:]}"
        project_metadata = {
            "project_id": project_id,
            "name": name or default_name,
            "is_default_name": name is None,  # 如果没有提供名称，则为默认名称
            "created_at": time.time(),
            "last_updated": time.time(),
        }

        metadata_file = ProjectManager.get_project_metadata_file(project_id)
        
        try:
            with open(metadata_file, "w", encoding="utf-8") as f:
                json.dump(project_metadata, f, ensure_ascii=False, indent=2)

            logger.info(f"Created project metadata for {project_id}")
            return project_metadata

        except Exception as e:
            logger.error(f"Error creating project metadata for {project_id}: {e}")
            raise

    @staticmethod
    async def get_project_metadata(project_id: str) -> Optional[Dict[str, Any]]:
        """获取项目元数据"""
        metadata_file = ProjectManager.get_project_metadata_file(project_id)

        if not metadata_file.exists():
            # 如果元数据文件不存在，尝试创建默认的
            logger.warning(f"Project metadata file not found for {project_id}, creating default")
            return await ProjectManager.create_project_metadata(project_id)

        try:
            with open(metadata_file, "r", encoding="utf-8") as f:
                metadata = json.load(f)
            return metadata

        except Exception as e:
            logger.error(f"Error loading project metadata for {project_id}: {e}")
            return None

    @staticmethod
    async def check_project_name_exists(name: str, exclude_project_id: Optional[str] = None) -> bool:
        """
        检查项目名称是否已存在

        Args:
            name: 要检查的项目名称
            exclude_project_id: 要排除的项目ID（用于更新时排除自己）

        Returns:
            如果名称已存在返回 True，否则返回 False
        """
        try:
            project_root = Path(__file__).resolve().parent.parent
            projects_dir = project_root / "data" / "projects"

            if not projects_dir.exists():
                return False

            normalized_name = name.strip().lower()

            for project_path in projects_dir.iterdir():
                if not project_path.is_dir():
                    continue

                project_id = project_path.name

                # 排除指定的项目ID
                if exclude_project_id and project_id == exclude_project_id:
                    continue

                metadata = await ProjectManager.get_project_metadata(project_id)
                if metadata:
                    existing_name = metadata.get("name", "")
                    if existing_name.strip().lower() == normalized_name:
                        return True

            return False

        except Exception as e:
            logger.error(f"Error checking project name uniqueness: {e}")
            return False

    @staticmethod
    async def update_project_name(project_id: str, name: str) -> bool:
        """更新项目名称"""
        metadata_file = ProjectManager.get_project_metadata_file(project_id)

        try:
            # 获取现有元数据
            metadata = await ProjectManager.get_project_metadata(project_id)
            if not metadata:
                logger.error(f"Cannot update name for non-existent project {project_id}")
                return False

            # 更新名称
            metadata["name"] = name
            metadata["is_default_name"] = False  # 用户修改后不再是默认名称
            metadata["last_updated"] = time.time()

            # 保存更新后的元数据
            with open(metadata_file, "w", encoding="utf-8") as f:
                json.dump(metadata, f, ensure_ascii=False, indent=2)

            logger.info(f"Updated name for project {project_id} to '{name}'")
            return True

        except Exception as e:
            logger.error(f"Error updating project name for {project_id}: {e}")
            return False

    @staticmethod
    async def project_exists(project_id: str) -> bool:
        """检查项目是否存在"""
        project_dir = ProjectManager.get_project_dir(project_id)
        return project_dir.exists()

    @staticmethod
    async def delete_project(project_id: str) -> bool:
        """
        删除项目的元数据与目录。

        在调用 SpaceManager 销毁沙箱后执行，用于清理残留文件。
        """

        project_dir = ProjectManager.get_project_dir(project_id)
        if not project_dir.exists():
            logger.info("Project directory already removed for %s", project_id)
            return True

        def _remove() -> None:
            shutil.rmtree(project_dir, ignore_errors=True)

        try:
            await asyncio.to_thread(_remove)
            logger.info("Deleted project directory for %s", project_id)
            return True
        except Exception as exc:  # pragma: no cover - 防御
            logger.error("Failed to delete project directory for %s: %s", project_id, exc)
            raise
