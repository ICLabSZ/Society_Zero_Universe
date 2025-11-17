import apiClient from "./client";

// 通用SSE流处理函数（自动JSON解析）
export function sseStreamRequest<T>(
  url: string,
  payload: any,
  callbacks: {
    onMessage: (data: T) => void;
    onClose?: () => void;
    onError?: (error: Error) => void;
  }
) {
  let lastResponseLength = 0;

  apiClient.post(url, payload, {
    onDownloadProgress: progressEvent => {
      const xhr = progressEvent.event.target;
      const { responseText } = xhr;

      const newText = responseText.substring(lastResponseLength);
      lastResponseLength = responseText.length;

      const messages = newText.split('\n\n').filter(Boolean);

      messages.forEach((message: string) => {
        if (message.startsWith('data:')) {
          // console.log({"message":message});
          const jsonString = message.substring(5).trim();
          if (jsonString) {
            console.log({"jsonString":jsonString});
            try {
              const parsedData = JSON.parse(jsonString);
              console.log({"parsedData":parsedData});
              callbacks.onMessage(parsedData);
            } catch (e) {
              console.error("Failed to parse SSE message chunk:", jsonString, e);
            }
          }
        }
      });
    }
  })
  .then(() => {
    callbacks.onClose?.();
  })
  .catch(err => {
    callbacks.onError?.(err);
  });
}

// 不自动JSON解析的SSE流处理函数（用于不期望自动解析的场景）
export function sseStreamRequestRaw(
  url: string,
  payload: any,
  callbacks: {
    onMessage: (data: string) => void;
    onClose?: () => void;
    onError?: (error: Error) => void;
  }
) {
  let lastResponseLength = 0;

  apiClient.post(url, payload, {
    onDownloadProgress: progressEvent => {
      const xhr = progressEvent.event.target;
      const { responseText } = xhr;

      const newText = responseText.substring(lastResponseLength);
      lastResponseLength = responseText.length;

      const messages = newText.split('\n\n').filter(Boolean);

      messages.forEach((message: string) => {
        if (message.startsWith('data:')) {
          const rawString = message.substring(5).trim();
          if (rawString) {
            callbacks.onMessage(rawString);
          }
        }
      });
    }
  })
  .then(() => {
    callbacks.onClose?.();
  })
  .catch(err => {
    callbacks.onError?.(err);
  });
}
