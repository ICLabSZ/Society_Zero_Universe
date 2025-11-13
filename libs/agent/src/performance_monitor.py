"""
性能监控和内存使用优化模块

这个模块提供了性能监控、内存使用跟踪和优化功能，用于分析和优化 Feature 系统的性能。

主要功能：
1. 内存使用监控和报告
2. 性能指标收集和分析
3. 对象池管理
4. 缓存优化
5. 性能瓶颈识别
6. Feature 系统性能分析
7. 流式输出和组件转换优化

需求实现：
- 需求 3.1: 分析 Feature 系统对性能的影响
- 需求 3.2: 优化流式输出和组件转换的效率

优化策略：
1. 对象池化减少内存分配
2. 智能缓存减少重复计算
3. 流式处理优化减少内存峰值
4. 组件转换批处理优化
5. Feature 钩子执行优化
"""

import gc
import time
import psutil
import threading
import weakref
from typing import Dict, Any, List, Optional, Callable, TypeVar, Generic
from dataclasses import dataclass, field
from collections import defaultdict, deque
from contextlib import contextmanager
import logging

T = TypeVar("T")


@dataclass
class MemorySnapshot:
    """内存快照数据"""

    timestamp: float
    process_memory_mb: float
    system_memory_percent: float
    gc_objects: int
    gc_collections: Dict[int, int]
    feature_objects: Dict[str, int] = field(default_factory=dict)


@dataclass
class PerformanceMetrics:
    """性能指标数据"""

    operation_name: str
    start_time: float
    end_time: float
    duration: float
    memory_before: float
    memory_after: float
    memory_delta: float
    success: bool
    error_message: Optional[str] = None
    metadata: Dict[str, Any] = field(default_factory=dict)


class ObjectPool(Generic[T]):
    """对象池，用于重用对象以减少内存分配"""

    def __init__(self, factory: Callable[[], T], max_size: int = 100):
        """初始化对象池

        Args:
            factory: 对象创建工厂函数
            max_size: 池的最大大小
        """
        self._factory = factory
        self._max_size = max_size
        self._pool: deque = deque()
        self._created_count = 0
        self._reused_count = 0
        self._lock = threading.Lock()

    def acquire(self) -> T:
        """从池中获取对象"""
        with self._lock:
            if self._pool:
                self._reused_count += 1
                return self._pool.popleft()
            else:
                self._created_count += 1
                return self._factory()

    def release(self, obj: T) -> None:
        """将对象返回到池中"""
        with self._lock:
            if len(self._pool) < self._max_size:
                # 重置对象状态（如果有重置方法）
                if hasattr(obj, "reset"):
                    obj.reset()
                self._pool.append(obj)

    def get_stats(self) -> Dict[str, Any]:
        """获取池统计信息"""
        with self._lock:
            return {
                "pool_size": len(self._pool),
                "max_size": self._max_size,
                "created_count": self._created_count,
                "reused_count": self._reused_count,
                "reuse_rate": self._reused_count
                / max(self._created_count + self._reused_count, 1),
            }

    def clear(self) -> None:
        """清空对象池"""
        with self._lock:
            self._pool.clear()


class LRUCache:
    """简单的 LRU 缓存实现"""

    def __init__(self, max_size: int = 128):
        self.max_size = max_size
        self.cache: Dict[Any, Any] = {}
        self.access_order: deque = deque()
        self._lock = threading.Lock()
        self.hits = 0
        self.misses = 0

    def get(self, key: Any, default: Any = None) -> Any:
        """获取缓存值"""
        with self._lock:
            if key in self.cache:
                # 更新访问顺序
                self.access_order.remove(key)
                self.access_order.append(key)
                self.hits += 1
                return self.cache[key]
            else:
                self.misses += 1
                return default

    def put(self, key: Any, value: Any) -> None:
        """设置缓存值"""
        with self._lock:
            if key in self.cache:
                # 更新现有值
                self.cache[key] = value
                self.access_order.remove(key)
                self.access_order.append(key)
            else:
                # 添加新值
                if len(self.cache) >= self.max_size:
                    # 移除最久未使用的项
                    oldest_key = self.access_order.popleft()
                    del self.cache[oldest_key]

                self.cache[key] = value
                self.access_order.append(key)

    def clear(self) -> None:
        """清空缓存"""
        with self._lock:
            self.cache.clear()
            self.access_order.clear()
            self.hits = 0
            self.misses = 0

    def get_stats(self) -> Dict[str, Any]:
        """获取缓存统计信息"""
        with self._lock:
            total_requests = self.hits + self.misses
            return {
                "size": len(self.cache),
                "max_size": self.max_size,
                "hits": self.hits,
                "misses": self.misses,
                "hit_rate": self.hits / max(total_requests, 1),
                "utilization": len(self.cache) / self.max_size,
            }


class PerformanceMonitor:
    """性能监控器，用于跟踪和分析系统性能"""

    def __init__(self, max_metrics_history: int = 1000):
        """初始化性能监控器

        Args:
            max_metrics_history: 保留的最大性能指标历史记录数
        """
        self.max_metrics_history = max_metrics_history
        self.metrics_history: deque = deque(maxlen=max_metrics_history)
        self.memory_snapshots: deque = deque(maxlen=100)
        self.feature_timings: Dict[str, List[float]] = defaultdict(list)
        self.hook_timings: Dict[str, List[float]] = defaultdict(list)
        self.object_pools: Dict[str, ObjectPool] = {}
        self.caches: Dict[str, LRUCache] = {}
        self._lock = threading.Lock()
        self._logger = logging.getLogger(__name__)

        # 弱引用跟踪活跃对象
        self._tracked_objects: Dict[str, weakref.WeakSet] = defaultdict(weakref.WeakSet)

        # Feature 系统性能分析
        self.feature_initialization_times: Dict[str, float] = {}
        self.feature_memory_usage: Dict[str, List[float]] = defaultdict(list)
        self.component_conversion_times: List[float] = []
        self.streaming_chunk_counts: Dict[str, int] = defaultdict(int)
        self.turn_processing_times: List[float] = []

        # 优化统计
        self.optimization_stats = {
            "object_pool_hits": 0,
            "object_pool_misses": 0,
            "cache_hits": 0,
            "cache_misses": 0,
            "memory_optimizations": 0,
            "gc_forced_collections": 0,
        }

        # 启动内存监控线程
        self._monitoring = True
        self._monitor_thread = threading.Thread(
            target=self._monitor_memory, daemon=True
        )
        self._monitor_thread.start()

        # 初始化优化的对象池和缓存
        self.create_optimized_pools()
        self.create_optimized_caches()

    def track_object(self, obj: Any, category: str) -> None:
        """跟踪对象以进行内存监控"""
        self._tracked_objects[category].add(obj)

    def get_object_pool(
        self, name: str, factory: Callable[[], T], max_size: int = 100
    ) -> ObjectPool[T]:
        """获取或创建对象池"""
        if name not in self.object_pools:
            self.object_pools[name] = ObjectPool(factory, max_size)
        return self.object_pools[name]

    def get_cache(self, name: str, max_size: int = 128) -> LRUCache:
        """获取或创建缓存"""
        if name not in self.caches:
            self.caches[name] = LRUCache(max_size)
        return self.caches[name]

    @contextmanager
    def measure_operation(
        self, operation_name: str, metadata: Optional[Dict[str, Any]] = None
    ):
        """测量操作性能的上下文管理器"""
        start_time = time.time()
        memory_before = self._get_memory_usage()
        success = True
        error_message = None

        try:
            yield
        except Exception as e:
            success = False
            error_message = str(e)
            raise
        finally:
            end_time = time.time()
            memory_after = self._get_memory_usage()

            metric = PerformanceMetrics(
                operation_name=operation_name,
                start_time=start_time,
                end_time=end_time,
                duration=end_time - start_time,
                memory_before=memory_before,
                memory_after=memory_after,
                memory_delta=memory_after - memory_before,
                success=success,
                error_message=error_message,
                metadata=metadata or {},
            )

            with self._lock:
                self.metrics_history.append(metric)

    def record_feature_timing(self, feature_name: str, duration: float) -> None:
        """记录 Feature 执行时间"""
        with self._lock:
            timings = self.feature_timings[feature_name]
            timings.append(duration)
            # 保持最近 100 次记录
            if len(timings) > 100:
                timings.pop(0)

    def record_hook_timing(self, hook_name: str, duration: float) -> None:
        """记录钩子执行时间"""
        with self._lock:
            timings = self.hook_timings[hook_name]
            timings.append(duration)
            # 保持最近 100 次记录
            if len(timings) > 100:
                timings.pop(0)

    def record_feature_initialization(
        self, feature_name: str, duration: float, memory_usage: float
    ) -> None:
        """记录 Feature 初始化性能"""
        with self._lock:
            self.feature_initialization_times[feature_name] = duration
            self.feature_memory_usage[feature_name].append(memory_usage)

    def record_component_conversion(self, duration: float) -> None:
        """记录组件转换时间"""
        with self._lock:
            self.component_conversion_times.append(duration)
            # 保持最近 1000 次记录
            if len(self.component_conversion_times) > 1000:
                self.component_conversion_times.pop(0)

    def record_streaming_chunk(self, chunk_type: str) -> None:
        """记录流式块处理"""
        with self._lock:
            self.streaming_chunk_counts[chunk_type] += 1

    def record_turn_processing(self, duration: float) -> None:
        """记录 Turn 处理时间"""
        with self._lock:
            self.turn_processing_times.append(duration)
            # 保持最近 500 次记录
            if len(self.turn_processing_times) > 500:
                self.turn_processing_times.pop(0)

    def record_optimization_event(self, event_type: str) -> None:
        """记录优化事件"""
        with self._lock:
            if event_type in self.optimization_stats:
                self.optimization_stats[event_type] += 1

    def _get_memory_usage(self) -> float:
        """获取当前内存使用量（MB）"""
        try:
            process = psutil.Process()
            return process.memory_info().rss / 1024 / 1024
        except:
            return 0.0

    def _monitor_memory(self) -> None:
        """内存监控线程"""
        while self._monitoring:
            try:
                snapshot = self._create_memory_snapshot()
                with self._lock:
                    self.memory_snapshots.append(snapshot)

                # 每 30 秒监控一次
                time.sleep(30)
            except Exception as e:
                self._logger.error(f"Memory monitoring error: {e}")
                time.sleep(60)  # 出错时延长间隔

    def _create_memory_snapshot(self) -> MemorySnapshot:
        """创建内存快照"""
        try:
            process = psutil.Process()
            memory_info = process.memory_info()

            # 获取 GC 信息
            gc_stats = gc.get_stats()
            gc_collections = {i: stat["collections"] for i, stat in enumerate(gc_stats)}

            # 统计跟踪的对象数量
            feature_objects = {}
            for category, weak_set in self._tracked_objects.items():
                feature_objects[category] = len(weak_set)

            return MemorySnapshot(
                timestamp=time.time(),
                process_memory_mb=memory_info.rss / 1024 / 1024,
                system_memory_percent=psutil.virtual_memory().percent,
                gc_objects=len(gc.get_objects()),
                gc_collections=gc_collections,
                feature_objects=feature_objects,
            )
        except Exception as e:
            self._logger.error(f"Error creating memory snapshot: {e}")
            return MemorySnapshot(
                timestamp=time.time(),
                process_memory_mb=0.0,
                system_memory_percent=0.0,
                gc_objects=0,
                gc_collections={},
                feature_objects={},
            )

    def get_performance_report(self) -> Dict[str, Any]:
        """获取性能报告"""
        with self._lock:
            # 计算总体统计
            total_operations = len(self.metrics_history)
            if total_operations == 0:
                return {"error": "No performance data available"}

            successful_operations = sum(1 for m in self.metrics_history if m.success)
            total_duration = sum(m.duration for m in self.metrics_history)
            total_memory_delta = sum(m.memory_delta for m in self.metrics_history)

            # 按操作类型分组统计
            operation_stats = defaultdict(
                lambda: {"count": 0, "total_duration": 0, "total_memory": 0}
            )
            for metric in self.metrics_history:
                stats = operation_stats[metric.operation_name]
                stats["count"] += 1
                stats["total_duration"] += metric.duration
                stats["total_memory"] += metric.memory_delta

            # Feature 性能统计
            feature_stats = {}
            for feature_name, timings in self.feature_timings.items():
                if timings:
                    feature_stats[feature_name] = {
                        "count": len(timings),
                        "avg_duration": sum(timings) / len(timings),
                        "max_duration": max(timings),
                        "min_duration": min(timings),
                    }

            # Hook 性能统计
            hook_stats = {}
            for hook_name, timings in self.hook_timings.items():
                if timings:
                    hook_stats[hook_name] = {
                        "count": len(timings),
                        "avg_duration": sum(timings) / len(timings),
                        "max_duration": max(timings),
                        "min_duration": min(timings),
                    }

            # 对象池统计
            pool_stats = {
                name: pool.get_stats() for name, pool in self.object_pools.items()
            }

            # 缓存统计
            cache_stats = {
                name: cache.get_stats() for name, cache in self.caches.items()
            }

            # Feature 系统性能分析
            feature_system_stats = self._analyze_feature_system_performance()

            # 流式输出性能分析
            streaming_stats = self._analyze_streaming_performance()

            return {
                "summary": {
                    "total_operations": total_operations,
                    "successful_operations": successful_operations,
                    "success_rate": successful_operations / total_operations,
                    "avg_duration": total_duration / total_operations,
                    "total_memory_delta_mb": total_memory_delta,
                },
                "operations": {
                    name: {
                        "count": stats["count"],
                        "avg_duration": stats["total_duration"] / stats["count"],
                        "avg_memory_delta": stats["total_memory"] / stats["count"],
                    }
                    for name, stats in operation_stats.items()
                },
                "features": feature_stats,
                "hooks": hook_stats,
                "object_pools": pool_stats,
                "caches": cache_stats,
                "tracked_objects": {
                    category: len(weak_set)
                    for category, weak_set in self._tracked_objects.items()
                },
                "feature_system": feature_system_stats,
                "streaming": streaming_stats,
                "optimizations": self.optimization_stats.copy(),
            }

    def _analyze_feature_system_performance(self) -> Dict[str, Any]:
        """分析 Feature 系统性能影响"""
        analysis = {
            "initialization": {},
            "memory_impact": {},
            "processing_overhead": {},
            "recommendations": [],
        }

        # Feature 初始化分析
        if self.feature_initialization_times:
            init_times = list(self.feature_initialization_times.values())
            analysis["initialization"] = {
                "total_features": len(init_times),
                "avg_init_time": sum(init_times) / len(init_times),
                "max_init_time": max(init_times),
                "min_init_time": min(init_times),
                "slow_features": [
                    name
                    for name, time in self.feature_initialization_times.items()
                    if time > 0.1  # 超过100ms的被认为是慢的
                ],
            }

        # Feature 内存影响分析
        total_feature_memory = 0
        for feature_name, memory_list in self.feature_memory_usage.items():
            if memory_list:
                avg_memory = sum(memory_list) / len(memory_list)
                total_feature_memory += avg_memory
                analysis["memory_impact"][feature_name] = {
                    "avg_memory_mb": avg_memory,
                    "peak_memory_mb": max(memory_list),
                    "samples": len(memory_list),
                }

        analysis["memory_impact"]["total_feature_memory_mb"] = total_feature_memory

        # 处理开销分析
        if self.component_conversion_times:
            conversion_times = self.component_conversion_times
            analysis["processing_overhead"]["component_conversion"] = {
                "avg_time": sum(conversion_times) / len(conversion_times),
                "max_time": max(conversion_times),
                "total_conversions": len(conversion_times),
            }

        if self.turn_processing_times:
            turn_times = self.turn_processing_times
            analysis["processing_overhead"]["turn_processing"] = {
                "avg_time": sum(turn_times) / len(turn_times),
                "max_time": max(turn_times),
                "total_turns": len(turn_times),
            }

        # 生成优化建议
        recommendations = []

        # 初始化时间建议
        if analysis["initialization"].get("slow_features"):
            recommendations.append(
                {
                    "type": "initialization",
                    "priority": "high",
                    "message": f"Slow feature initialization detected: {analysis['initialization']['slow_features']}",
                    "suggestion": "Consider lazy initialization or async initialization optimization",
                }
            )

        # 内存使用建议
        if total_feature_memory > 100:  # 超过100MB
            recommendations.append(
                {
                    "type": "memory",
                    "priority": "medium",
                    "message": f"High feature memory usage: {total_feature_memory:.1f}MB",
                    "suggestion": "Consider implementing memory pooling or feature data cleanup",
                }
            )

        # 组件转换建议
        if (
            analysis["processing_overhead"]
            .get("component_conversion", {})
            .get("avg_time", 0)
            > 0.001
        ):
            recommendations.append(
                {
                    "type": "performance",
                    "priority": "medium",
                    "message": "Component conversion overhead detected",
                    "suggestion": "Consider batch processing or object pooling for components",
                }
            )

        analysis["recommendations"] = recommendations
        return analysis

    def _analyze_streaming_performance(self) -> Dict[str, Any]:
        """分析流式输出性能"""
        analysis = {
            "chunk_distribution": {},
            "processing_efficiency": {},
            "recommendations": [],
        }

        # 流式块分布分析
        total_chunks = sum(self.streaming_chunk_counts.values())
        if total_chunks > 0:
            for chunk_type, count in self.streaming_chunk_counts.items():
                analysis["chunk_distribution"][chunk_type] = {
                    "count": count,
                    "percentage": (count / total_chunks) * 100,
                }

        # 处理效率分析
        if self.component_conversion_times:
            conversion_times = self.component_conversion_times
            analysis["processing_efficiency"] = {
                "total_conversions": len(conversion_times),
                "avg_conversion_time": sum(conversion_times) / len(conversion_times),
                "conversions_per_second": len(conversion_times)
                / max(sum(conversion_times), 0.001),
                "efficiency_score": min(
                    1.0, 1000 / max(sum(conversion_times) * 1000, 1)
                ),  # 基于1ms基准
            }

        # 生成流式处理建议
        recommendations = []

        if analysis["processing_efficiency"].get("efficiency_score", 1.0) < 0.8:
            recommendations.append(
                {
                    "type": "streaming",
                    "priority": "high",
                    "message": "Low streaming processing efficiency detected",
                    "suggestion": "Consider implementing chunk batching or async processing optimization",
                }
            )

        if total_chunks > 10000:  # 大量流式块
            recommendations.append(
                {
                    "type": "streaming",
                    "priority": "medium",
                    "message": f"High volume streaming detected: {total_chunks} chunks",
                    "suggestion": "Consider implementing streaming buffer optimization or chunk compression",
                }
            )

        analysis["recommendations"] = recommendations
        return analysis

    def get_memory_report(self) -> Dict[str, Any]:
        """获取内存使用报告"""
        with self._lock:
            if not self.memory_snapshots:
                return {"error": "No memory data available"}

            latest = self.memory_snapshots[-1]
            oldest = self.memory_snapshots[0]

            # 计算内存趋势
            memory_values = [s.process_memory_mb for s in self.memory_snapshots]
            avg_memory = sum(memory_values) / len(memory_values)
            max_memory = max(memory_values)
            min_memory = min(memory_values)

            # GC 统计
            gc_info = {
                "current_objects": latest.gc_objects,
                "collections": latest.gc_collections,
            }

            return {
                "current": {
                    "process_memory_mb": latest.process_memory_mb,
                    "system_memory_percent": latest.system_memory_percent,
                    "gc_objects": latest.gc_objects,
                },
                "trends": {
                    "avg_memory_mb": avg_memory,
                    "max_memory_mb": max_memory,
                    "min_memory_mb": min_memory,
                    "memory_growth_mb": latest.process_memory_mb
                    - oldest.process_memory_mb,
                    "monitoring_duration_hours": (latest.timestamp - oldest.timestamp)
                    / 3600,
                },
                "gc_info": gc_info,
                "feature_objects": latest.feature_objects,
            }

    def optimize_memory(self) -> Dict[str, Any]:
        """执行内存优化操作"""
        optimization_results = {}
        memory_before = self._get_memory_usage()

        # 清理缓存
        cache_cleared = 0
        for name, cache in self.caches.items():
            old_size = len(cache.cache)
            cache.clear()
            cache_cleared += old_size
        optimization_results["caches_cleared"] = cache_cleared

        # 清理对象池
        pool_cleared = 0
        for name, pool in self.object_pools.items():
            old_size = len(pool._pool)
            pool.clear()
            pool_cleared += old_size
        optimization_results["pools_cleared"] = pool_cleared

        # 强制垃圾回收
        collected_objects = []
        for generation in range(3):
            collected = gc.collect(generation)
            collected_objects.append(collected)
        optimization_results["gc_collected"] = collected_objects

        # 记录优化统计
        self.record_optimization_event("memory_optimizations")
        self.record_optimization_event("gc_forced_collections")

        # 记录优化后的内存使用
        memory_after = self._get_memory_usage()
        optimization_results["memory_before_mb"] = memory_before
        optimization_results["memory_after_mb"] = memory_after
        optimization_results["memory_saved_mb"] = memory_before - memory_after

        return optimization_results

    def create_optimized_pools(self) -> None:
        """创建针对 Feature 系统优化的对象池"""
        # 为常用的组件类型创建对象池
        try:
            from .types import (
                StructuredThoughtComponent as ThoughtComponent,
                StructuredActionComponent as ActionComponent,
                StructuredObservationComponent as ObservationComponent,
                StructuredFinalAnswerComponent as FinalAnswerComponent,
                StructuredErrorComponent as ErrorComponent,
            )

            # 思考组件池
            self.get_object_pool(
                "thought_components", lambda: ThoughtComponent(), max_size=50
            )

            # 动作组件池
            self.get_object_pool(
                "action_components", lambda: ActionComponent(), max_size=30
            )

            # 观察组件池
            self.get_object_pool(
                "observation_components", lambda: ObservationComponent(), max_size=30
            )

            # 最终答案组件池
            self.get_object_pool(
                "final_answer_components", lambda: FinalAnswerComponent(), max_size=20
            )

            # 错误组件池
            self.get_object_pool(
                "error_components", lambda: ErrorComponent(), max_size=10
            )

        except ImportError:
            self._logger.warning(
                "Could not create optimized component pools - structured types not available"
            )

        # 为字符串和字典创建通用池
        self.get_object_pool("string_buffers", lambda: [], max_size=100)

        self.get_object_pool("dict_buffers", lambda: {}, max_size=50)

    def create_optimized_caches(self) -> None:
        """创建针对 Feature 系统优化的缓存"""
        # 系统提示词缓存
        self.get_cache("system_prompts", max_size=20)

        # 工具描述缓存
        self.get_cache("tool_descriptions", max_size=50)

        # Feature 指令缓存
        self.get_cache("feature_instructions", max_size=30)

        # 运行时上下文缓存
        self.get_cache("runtime_contexts", max_size=40)

        # 组件转换结果缓存
        self.get_cache("component_conversions", max_size=200)

    def get_optimized_component(self, component_type: str):
        """从对象池获取优化的组件实例"""
        pool_name = f"{component_type}_components"
        if pool_name in self.object_pools:
            component = self.object_pools[pool_name].acquire()
            self.record_optimization_event("object_pool_hits")
            return component
        else:
            self.record_optimization_event("object_pool_misses")
            return None

    def return_component(self, component, component_type: str) -> None:
        """将组件返回到对象池"""
        pool_name = f"{component_type}_components"
        if pool_name in self.object_pools:
            self.object_pools[pool_name].release(component)

    def get_cached_result(self, cache_name: str, key: str, default=None):
        """从缓存获取结果"""
        if cache_name in self.caches:
            result = self.caches[cache_name].get(key, default)
            if result != default:
                self.record_optimization_event("cache_hits")
            else:
                self.record_optimization_event("cache_misses")
            return result
        else:
            self.record_optimization_event("cache_misses")
            return default

    def cache_result(self, cache_name: str, key: str, value) -> None:
        """缓存结果"""
        if cache_name in self.caches:
            self.caches[cache_name].put(key, value)

    def get_bottlenecks(self, top_n: int = 5) -> Dict[str, Any]:
        """识别性能瓶颈"""
        with self._lock:
            bottlenecks = {}

            # 最慢的操作
            if self.metrics_history:
                slowest_operations = sorted(
                    self.metrics_history, key=lambda m: m.duration, reverse=True
                )[:top_n]
                bottlenecks["slowest_operations"] = [
                    {
                        "operation": m.operation_name,
                        "duration": m.duration,
                        "memory_delta": m.memory_delta,
                        "timestamp": m.start_time,
                    }
                    for m in slowest_operations
                ]

            # 最慢的 Feature
            if self.feature_timings:
                feature_avg_times = {
                    name: sum(timings) / len(timings)
                    for name, timings in self.feature_timings.items()
                    if timings
                }
                slowest_features = sorted(
                    feature_avg_times.items(), key=lambda x: x[1], reverse=True
                )[:top_n]
                bottlenecks["slowest_features"] = [
                    {"feature": name, "avg_duration": duration}
                    for name, duration in slowest_features
                ]

            # 最慢的钩子
            if self.hook_timings:
                hook_avg_times = {
                    name: sum(timings) / len(timings)
                    for name, timings in self.hook_timings.items()
                    if timings
                }
                slowest_hooks = sorted(
                    hook_avg_times.items(), key=lambda x: x[1], reverse=True
                )[:top_n]
                bottlenecks["slowest_hooks"] = [
                    {"hook": name, "avg_duration": duration}
                    for name, duration in slowest_hooks
                ]

            return bottlenecks

    def shutdown(self) -> None:
        """关闭监控器"""
        self._monitoring = False
        if self._monitor_thread.is_alive():
            self._monitor_thread.join(timeout=5)


# 全局性能监控器实例
_global_monitor: Optional[PerformanceMonitor] = None


def get_performance_monitor() -> PerformanceMonitor:
    """获取全局性能监控器实例"""
    global _global_monitor
    if _global_monitor is None:
        _global_monitor = PerformanceMonitor()
    return _global_monitor


def shutdown_performance_monitor() -> None:
    """关闭全局性能监控器"""
    global _global_monitor
    if _global_monitor is not None:
        _global_monitor.shutdown()
        _global_monitor = None
