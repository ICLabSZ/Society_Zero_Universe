import functools
import inspect
import asyncio
import weakref
from typing import Any, Awaitable, Callable, Dict, Optional, TypeVar, cast

T = TypeVar('T')

class async_cached_property:
    """
    异步方法的缓存属性装饰器，类似于@cached_property但支持异步函数。

    用法示例:

    ```python
    class MyClass:
        @async_cached_property
        async def expensive_operation(self):
            # 这个方法只会被调用一次，结果会被缓存
            result = await some_async_operation()
            return result

        async def use_property(self):
            # 使用缓存的属性 (每次访问都需要 await)
            result = await self.expensive_operation
            return result
    ```

    注意：
    - 装饰的方法必须是一个异步方法（使用async def定义）
    - 每次访问属性时都必须使用await，即使值已经被缓存
    - 结果会被缓存在实例的__dict__中，使用"_async_cached_"为前缀的方法名作为键
    - 可以使用提供的reset_cache方法清除缓存：`MyClass.expensive_operation.reset_cache(instance)`
    """

    def __init__(self, method: Callable[[Any], Awaitable[T]]):
        self.method = method
        self.name = None
        self.__doc__ = method.__doc__
        self._semaphores: Dict[int, asyncio.Semaphore] = {}

    def __set_name__(self, owner: Any, name: str) -> None:
        if self.name is None:
            self.name = name
        elif name != self.name:
            raise TypeError(
                f"不能将同一个async_cached_property实例分配给两个不同的名称 "
                f"({self.name!r} 和 {name!r})。"
            )

    def _get_cache_key(self, instance: Any) -> str:
        """获取实例缓存键名"""
        if self.name is None:
            raise TypeError("未设置属性名称")
        return f"_async_cached_{self.name}"

    def _get_semaphore(self, instance: Any) -> asyncio.Semaphore:
        """获取或创建实例的信号量，用于并发控制"""
        instance_id = id(instance)
        if instance_id not in self._semaphores:
            self._semaphores[instance_id] = asyncio.Semaphore(1)
            # 清理无效引用
            if len(self._semaphores) > 100:
                self._clean_semaphores()
        return self._semaphores[instance_id]

    def _clean_semaphores(self) -> None:
        """清理不再使用的信号量"""
        # 由于实例ID是根据对象地址生成的数字，我们不能可靠地确定哪些信号量不再需要
        # 在实际应用中，可以考虑使用弱引用字典或其他策略
        # 这里简单清空所有加锁的信号量，因为它们可能是正在计算值的实例
        self._semaphores = {k: v for k, v in self._semaphores.items()
                         if v.locked()}

    def __get__(self, instance: Optional[Any], owner: Any = None) -> Any:
        if instance is None:
            return self

        if self.name is None:
            raise TypeError("未设置属性名称，无法使用async_cached_property")

        # 返回一个携带实例引用的协程函数
        return self._get(instance)

    async def _get(self, instance: Any) -> T:
        """获取缓存值或执行计算并缓存结果"""
        cache_key = self._get_cache_key(instance)
        cache = instance.__dict__

        # 如果已经缓存，直接返回
        if cache_key in cache:
            return cache[cache_key]

        # 使用信号量确保同一实例的属性只被计算一次
        semaphore = self._get_semaphore(instance)

        # 尝试获取锁
        async with semaphore:
            # 再次检查缓存，因为可能在等待锁的过程中值已经被计算了
            if cache_key in cache:
                return cache[cache_key]

            # 计算值并缓存
            value = await self.method(instance)
            cache[cache_key] = value
            return value

    def reset_cache(self, instance: Any) -> None:
        """
        重置特定实例的缓存，强制下次访问时重新计算值

        参数:
            instance: 要重置缓存的实例
        """
        cache_key = self._get_cache_key(instance)
        try:
            del instance.__dict__[cache_key]
        except (AttributeError, KeyError):
            # 如果实例没有__dict__或者属性不在缓存中，忽略错误
            pass