import axios from 'axios';

// 全局统一 API 客户端：所有请求走 /api 前缀（同域，由 nginx / vite 反代到后端），
// 自动附带 Bearer token；密钥与数据库凭证全部留在服务端，浏览器不再持有任何 Secret。

export const TOKEN_KEY = 'sql_assistant_token';

export const getToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
};

export const setToken = (t) => {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // 存储异常时忽略
  }
};

// 不设 baseURL：所有路径显式携带 /api 前缀，
// 使数据源元数据地址（/api/datasources/{id}/meta）可以直接当 URL 前缀复用
const http = axios.create({ timeout: 20000 });

http.interceptors.request.use((cfg) => {
  const t = getToken();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

// token 失效：清除登录态并广播事件，useAuth 监听后回到登录页
http.interceptors.response.use(
  (r) => r,
  (e) => {
    if (e?.response?.status === 401) {
      setToken('');
      window.dispatchEvent(new Event('t2sql:unauthorized'));
    }
    return Promise.reject(e);
  }
);

// 提取后端统一错误格式 {"detail": "..."} 中的提示文案
export const errMsg = (e, fallback = '操作失败，请重试') =>
  e?.response?.data?.detail || e?.message || fallback;

export default http;
