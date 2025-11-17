/**
 * 轮询工具 - 定期执行一个异步函数，直到条件满足或超时
 *
 * @param fn 要执行的异步函数
 * @param shouldContinue 决定是否继续轮询的函数
 * @param options 配置选项
 * @returns 一个包含清理函数的Promise
 */
export function startPolling<T>(
  fn: () => Promise<T>,
  shouldContinue: (result: T) => boolean,
  options: {
    interval?: number;  // 轮询间隔，单位毫秒
    maxAttempts?: number;  // 最大尝试次数，0表示无限
    onSuccess?: (result: T) => void;  // 成功回调
    onError?: (error: Error) => void;  // 错误回调
    onMaxAttemptsReached?: () => void;  // 达到最大尝试次数回调
  } = {}
): {
  promise: Promise<T | null>;  // 最终结果的Promise
  stop: () => void;  // 停止轮询的函数
} {
  console.log('[startPolling] 初始化轮询，配置:', options);

  const {
    interval = 3000,
    maxAttempts = 0,
    onSuccess,
    onError,
    onMaxAttemptsReached
  } = options;

  let attempts = 0;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const stop = () => {
    console.log('[startPolling] 停止轮询，当前尝试次数:', attempts);
    if (timeoutId) {
      console.log('[startPolling] 清除定时器');
      clearTimeout(timeoutId);
      timeoutId = null;
    }
    stopped = true;
  };

  const promise = new Promise<T | null>((resolve, reject) => {
    const poll = async () => {
      console.log('[startPolling] 开始第', attempts + 1, '次轮询');

      if (stopped) {
        console.log('[startPolling] 轮询已停止，返回null');
        resolve(null);
        return;
      }

      attempts++;
      try {
        console.log('[startPolling] 执行轮询函数');
        const result = await fn();
        console.log('[startPolling] 轮询结果:', result);

        if (!shouldContinue(result)) {
          console.log('[startPolling] 条件满足，停止轮询');
          if (onSuccess) onSuccess(result);
          resolve(result);
          return; // 终止轮询
        }

        // 检查是否达到最大尝试次数
        if (maxAttempts > 0 && attempts >= maxAttempts) {
          console.log('[startPolling] 达到最大尝试次数:', maxAttempts);
          if (onMaxAttemptsReached) onMaxAttemptsReached();
          resolve(result);
          return; // 终止轮询
        }
      } catch (error) {
        console.error('[startPolling] 轮询出错:', error);
        if (onError && error instanceof Error) onError(error);
        // 即使出错，如果未达到最大次数，也可能需要继续
        if (maxAttempts > 0 && attempts >= maxAttempts) {
          reject(error);
          return; // 终止轮询
        }
      }

      // 仅在未停止且需要继续轮询时，设置下一次
      if (!stopped) {
        console.log('[startPolling] 继续轮询，等待', interval, 'ms');
        timeoutId = setTimeout(poll, interval);
      }
    };

    console.log('[startPolling] 开始第一次轮询');
    poll();
  });

  return { promise, stop };
}

/**
 * 简化版轮询函数 - 适用于轮询检查某个资源的状态
 *
 * @param fetchFn 获取资源的函数
 * @param checkCondition 检查资源是否达到目标状态的函数
 * @param options 配置选项
 * @returns 停止轮询的函数
 */
export function pollUntil<T>(
  fetchFn: () => Promise<T>,
  checkCondition: (data: T) => boolean,
  options: {
    interval?: number;
    maxAttempts?: number;
    onSuccess?: (data: T) => void;
    onError?: (error: Error) => void;
    onPolling?: (data: T) => void;
  } = {}
): () => void {
  console.log('[pollUntil] 初始化轮询，配置:', options);

  const {
    interval = 3000,
    maxAttempts = 0,
    onSuccess,
    onError,
    onPolling
  } = options;

  const { stop } = startPolling(
    fetchFn,
    (data) => {
      console.log('[pollUntil] 检查轮询数据:', data);
      if (onPolling) onPolling(data);
      const shouldContinue = !checkCondition(data);
      console.log('[pollUntil] 是否继续轮询:', shouldContinue);
      return shouldContinue;
    },
    {
      interval,
      maxAttempts,
      onSuccess,
      onError
    }
  );

  return stop;
}