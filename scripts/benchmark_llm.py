"""LLM Endpoint Benchmark Script

测试不同并发量下的 LLM 端点性能，统计 tokens per second (TPS) 指标。
"""

import asyncio
import time
from typing import List, Dict
from dataclasses import dataclass
import statistics

from openai import AsyncOpenAI


# LLM 配置（与 secrets_service.py 保持一致）
BASE_URL = "http://172.31.198.123:4000/"
API_KEY = "sk-1234"
MODEL = "qwen3-30b"

# 测试配置
CONCURRENCY_LEVELS = [40, 60, 80, 100, 120, 150, 180, 200]  # 要测试的并发量
TEST_DURATION = 30  # 每个并发级别测试的秒数
PROMPT = "请用一段话介绍人工智能的发展历史。"  # 测试用的 prompt


@dataclass
class BenchmarkResult:
    """单次请求的结果"""
    success: bool
    tokens: int
    duration: float
    error: str = ""


@dataclass
class ConcurrencyStats:
    """某个并发量级别下的统计数据"""
    concurrency: int
    total_requests: int
    successful_requests: int
    failed_requests: int
    total_tokens: int
    total_duration: float
    tps: float  # tokens per second
    tokens_per_5s: float  # tokens per 5 seconds
    avg_latency: float  # 平均延迟（秒）
    p50_latency: float
    p95_latency: float
    p99_latency: float


class LLMBenchmark:
    """LLM 压测工具"""

    def __init__(self, base_url: str, api_key: str, model: str):
        self.base_url = base_url
        self.api_key = api_key
        self.model = model
        self.client = AsyncOpenAI(
            base_url=base_url,
            api_key=api_key,
        )

    async def single_request(self, prompt: str) -> BenchmarkResult:
        """发送单个请求并记录结果"""
        start_time = time.time()
        try:
            response = await self.client.chat.completions.create(
                model=self.model,
                messages=[
                    {"role": "user", "content": prompt}
                ],
                max_tokens=500,  # 限制输出长度以便更快测试
            )
            duration = time.time() - start_time

            # 统计 tokens
            tokens = response.usage.completion_tokens if response.usage else 0

            return BenchmarkResult(
                success=True,
                tokens=tokens,
                duration=duration
            )
        except Exception as e:
            duration = time.time() - start_time
            return BenchmarkResult(
                success=False,
                tokens=0,
                duration=duration,
                error=str(e)
            )

    async def run_concurrent_requests(
        self,
        concurrency: int,
        duration_seconds: int,
        prompt: str
    ) -> List[BenchmarkResult]:
        """以指定并发量运行请求，持续指定秒数"""
        results = []
        start_time = time.time()

        # 创建并发任务池
        async def worker():
            """工作协程，持续发送请求直到时间结束"""
            while time.time() - start_time < duration_seconds:
                result = await self.single_request(prompt)
                results.append(result)

        # 启动指定数量的并发 worker
        workers = [worker() for _ in range(concurrency)]
        await asyncio.gather(*workers)

        return results

    def calculate_stats(
        self,
        concurrency: int,
        results: List[BenchmarkResult]
    ) -> ConcurrencyStats:
        """计算统计数据"""
        total_requests = len(results)
        successful_results = [r for r in results if r.success]
        failed_results = [r for r in results if not r.success]

        successful_requests = len(successful_results)
        failed_requests = len(failed_results)

        total_tokens = sum(r.tokens for r in successful_results)
        total_duration = sum(r.duration for r in results)

        # 计算实际运行时间
        if results:
            # 使用第一个请求开始到最后一个请求结束的时间
            actual_duration = sum(r.duration for r in results[:concurrency])
            # 更准确的做法：使用总时长
            if total_duration > 0:
                avg_duration = total_duration / total_requests
            else:
                avg_duration = 0
        else:
            actual_duration = 0
            avg_duration = 0

        # 计算 TPS（基于测试总时长）
        test_time = TEST_DURATION
        tps = total_tokens / test_time if test_time > 0 else 0
        tokens_per_5s = tps * 5

        # 计算延迟统计
        latencies = [r.duration for r in results]
        latencies.sort()

        avg_latency = statistics.mean(latencies) if latencies else 0
        p50_latency = latencies[len(latencies) // 2] if latencies else 0
        p95_latency = latencies[int(len(latencies) * 0.95)] if latencies else 0
        p99_latency = latencies[int(len(latencies) * 0.99)] if latencies else 0

        return ConcurrencyStats(
            concurrency=concurrency,
            total_requests=total_requests,
            successful_requests=successful_requests,
            failed_requests=failed_requests,
            total_tokens=total_tokens,
            total_duration=total_duration,
            tps=tps,
            tokens_per_5s=tokens_per_5s,
            avg_latency=avg_latency,
            p50_latency=p50_latency,
            p95_latency=p95_latency,
            p99_latency=p99_latency,
        )

    async def benchmark(
        self,
        concurrency_levels: List[int],
        duration_per_test: int,
        prompt: str
    ) -> List[ConcurrencyStats]:
        """运行完整的基准测试"""
        all_stats = []

        for concurrency in concurrency_levels:
            print(f"\n{'='*60}")
            print(f"测试并发量: {concurrency}")
            print(f"测试时长: {duration_per_test} 秒")
            print(f"{'='*60}")

            # 运行测试
            print(f"开始测试...")
            results = await self.run_concurrent_requests(
                concurrency=concurrency,
                duration_seconds=duration_per_test,
                prompt=prompt
            )

            # 计算统计
            stats = self.calculate_stats(concurrency, results)
            all_stats.append(stats)

            # 打印当前结果
            self.print_stats(stats)

            # 等待一小段时间再进行下一轮测试
            print(f"\n等待 3 秒后进行下一轮测试...")
            await asyncio.sleep(3)

        return all_stats

    def print_stats(self, stats: ConcurrencyStats):
        """打印统计结果"""
        print(f"\n--- 测试结果 ---")
        print(f"并发量: {stats.concurrency}")
        print(f"总请求数: {stats.total_requests}")
        print(f"成功: {stats.successful_requests} | 失败: {stats.failed_requests}")
        print(f"总 tokens: {stats.total_tokens}")
        print(f"\n--- 吞吐量指标 ---")
        print(f"TPS (Tokens Per Second): {stats.tps:.2f}")
        print(f"Tokens Per 5 Seconds: {stats.tokens_per_5s:.2f}")
        print(f"\n--- 延迟指标 ---")
        print(f"平均延迟: {stats.avg_latency:.3f}s")
        print(f"P50 延迟: {stats.p50_latency:.3f}s")
        print(f"P95 延迟: {stats.p95_latency:.3f}s")
        print(f"P99 延迟: {stats.p99_latency:.3f}s")

    def print_comparison(self, all_stats: List[ConcurrencyStats]):
        """打印对比报告"""
        print(f"\n\n{'='*80}")
        print(f"{'综合对比报告':^80}")
        print(f"{'='*80}\n")

        # 表头
        header = f"{'并发量':<10} {'TPS':<15} {'Tokens/5s':<15} {'成功率':<10} {'平均延迟':<12} {'P95延迟':<12}"
        print(header)
        print("-" * 80)

        # 数据行
        for stats in all_stats:
            success_rate = (stats.successful_requests / stats.total_requests * 100) if stats.total_requests > 0 else 0
            row = (
                f"{stats.concurrency:<10} "
                f"{stats.tps:<15.2f} "
                f"{stats.tokens_per_5s:<15.2f} "
                f"{success_rate:<10.1f}% "
                f"{stats.avg_latency:<12.3f}s "
                f"{stats.p95_latency:<12.3f}s"
            )
            print(row)

        # 找出最佳配置
        print("\n" + "="*80)
        best_tps_stats = max(all_stats, key=lambda s: s.tps)
        print(f"🏆 最佳 TPS: 并发量 {best_tps_stats.concurrency} - {best_tps_stats.tps:.2f} tokens/s")

        # 考虑成功率的最佳配置
        high_success_stats = [s for s in all_stats if (s.successful_requests / s.total_requests) > 0.95]
        if high_success_stats:
            best_reliable = max(high_success_stats, key=lambda s: s.tps)
            print(f"🎯 推荐配置（成功率>95%）: 并发量 {best_reliable.concurrency} - {best_reliable.tps:.2f} tokens/s")

        print("="*80)


async def main():
    """主函数"""
    print(f"""
{'='*80}
{'LLM 端点性能基准测试':^80}
{'='*80}

配置信息:
  - Endpoint: {BASE_URL}
  - Model: {MODEL}
  - 测试并发量: {', '.join(map(str, CONCURRENCY_LEVELS))}
  - 每轮测试时长: {TEST_DURATION} 秒

开始测试...
{'='*80}
    """)

    # 创建基准测试实例
    benchmark = LLMBenchmark(
        base_url=BASE_URL,
        api_key=API_KEY,
        model=MODEL
    )

    # 运行基准测试
    all_stats = await benchmark.benchmark(
        concurrency_levels=CONCURRENCY_LEVELS,
        duration_per_test=TEST_DURATION,
        prompt=PROMPT
    )

    # 打印综合对比报告
    benchmark.print_comparison(all_stats)


if __name__ == "__main__":
    asyncio.run(main())
