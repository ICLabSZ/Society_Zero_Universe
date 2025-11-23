import axios from 'axios';

// API 基础 URL，可从环境变量中获取
const API_BASE_URL = process.env.NEXT_BASIC_PUBLIC_API_URL || 'http://172.31.198.123:8001/api/basic';

// 创建 axios 实例
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 500000, // 设置较长的超时时间，因为某些操作可能需要更长时间
});

// 请求拦截器：添加用户ID头
apiClient.interceptors.request.use(
  (config) => {
    // 从sessionStorage获取当前用户
    if (typeof window !== "undefined") {
      const currentUser = sessionStorage.getItem("currentUser");
      if (currentUser) {
        const user = JSON.parse(currentUser);
        // 添加用户ID头
        config.headers["X-User-ID"] = user.id;
        // 添加用户角色头
        config.headers["X-User-Role"] = user.role || "user";
      }
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// 响应拦截器：统一处理错误
apiClient.interceptors.response.use(
  (response) => {
    // 直接返回响应数据
    return response.data;
  },
  (error) => {
    // 获取错误信息
    let errorMessage = 'API请求失败';

    if (error.response) {
      // 服务器返回了错误状态码
      const errorData = error.response.data;
      errorMessage = errorData.detail || errorData.message || `请求失败: ${error.response.status}`;
    } else if (error.request) {
      // 请求已发送但没有收到响应
      errorMessage = '服务器无响应，请检查网络连接';
    }

    console.error('API错误:', errorMessage, error);
    return Promise.reject(new Error(errorMessage));
  }
);

export default apiClient;