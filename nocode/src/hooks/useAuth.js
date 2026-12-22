import { useState, useEffect, useCallback } from 'react';
import http, { getToken, setToken, errMsg } from '@/services/api';

// 账号统一保存在后端数据库（bcrypt 哈希存储），登录态为服务端签发的 JWT；
// token 存 localStorage，当前用户对象用于刷新页面后自动恢复登录态
const CURRENT_KEY = 'sql_assistant_current_user';

// 读取本地记录的当前登录用户
const readCurrentUser = () => {
  try {
    return JSON.parse(localStorage.getItem(CURRENT_KEY) || 'null');
  } catch {
    return null;
  }
};

// 供用户管理页读取全部用户（仅 admin 有权限；失败时返回空列表由页面展示空态）
export const getAllUsers = async () => {
  try {
    const { data } = await http.get('/api/users');
    return (data || []).map((u) => ({
      username: u.username,
      role: u.role,
      createdAt: u.created_at || '',
      lastLoginAt: u.last_login_at || null,
    }));
  } catch {
    return [];
  }
};

// 管理当前登录用户：注册 / 登录 / 退出（全部走后端 /api/auth）
export const useAuth = () => {
  // 本地无 token 直接视为未登录，避免匿名请求 401
  const [user, setUser] = useState(() => (getToken() ? readCurrentUser() : null));

  // 启动时向服务端校验登录态；并监听全局 401 事件（token 过期时回登录页）
  useEffect(() => {
    if (!getToken()) {
      setUser(null);
      return undefined;
    }
    let alive = true;
    const restore = async () => {
      try {
        const { data } = await http.get('/api/auth/me');
        if (!alive) return;
        const u = { username: data.user.username, role: data.user.role };
        localStorage.setItem(CURRENT_KEY, JSON.stringify(u));
        setUser(u);
      } catch {
        if (!alive) return;
        localStorage.removeItem(CURRENT_KEY);
        setToken('');
        setUser(null);
      }
    };
    restore();
    const onUnauth = () => {
      localStorage.removeItem(CURRENT_KEY);
      setUser(null);
    };
    window.addEventListener('t2sql:unauthorized', onUnauth);
    return () => {
      alive = false;
      window.removeEventListener('t2sql:unauthorized', onUnauth);
    };
  }, []);

  const applySession = (data) => {
    setToken(data.token);
    const u = { username: data.user.username, role: data.user.role };
    localStorage.setItem(CURRENT_KEY, JSON.stringify(u));
    setUser(u);
  };

  const login = useCallback(async (username, password) => {
    if (!username.trim() || !password) return { ok: false, msg: '请填写用户名和密码' };
    try {
      const { data } = await http.post('/api/auth/login', { username: username.trim(), password });
      applySession(data);
      return { ok: true };
    } catch (e) {
      return { ok: false, msg: errMsg(e, '登录失败，请重试') };
    }
  }, []);

  const register = useCallback(async (username, password) => {
    if (!username.trim() || !password) return { ok: false, msg: '请填写用户名和密码' };
    if (password.length < 6) return { ok: false, msg: '密码至少需要 6 位' };
    try {
      const { data } = await http.post('/api/auth/register', { username: username.trim(), password });
      applySession(data);
      return { ok: true };
    } catch (e) {
      return { ok: false, msg: errMsg(e, '注册失败，请重试') };
    }
  }, []);

  const logout = useCallback(() => {
    setToken('');
    localStorage.removeItem(CURRENT_KEY);
    setUser(null);
  }, []);

  return { user, login, register, logout };
};
