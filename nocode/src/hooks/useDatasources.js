import { useState, useEffect, useCallback } from 'react';
import http, { getToken, errMsg } from '@/services/api';
import { testConnection, defaultPort } from '@/services/datasourceService';

// 数据源配置统一保存在服务端（数据库账号密码只写不读，浏览器不再明文持有）
const toUi = (d) => ({
  id: d.id,
  name: d.name,
  dbType: d.db_type,
  env: d.env || 'dev',
  host: d.host,
  port: d.port,
  defaultDatabase: d.default_database || '',
  username: d.db_user || '',
  password: '', // 密码不回显；编辑留空 = 不修改
  metaApi: `/api/datasources/${d.id}/meta`, // 元数据通道由后端内置
  status: d.status || 'active',
  lastTestAt: d.last_test_at || '',
});

// 管理当前用户的数据源配置：增删改查 + 启停 + 测试连接（全部服务端持久化）
export const useDatasources = (username) => {
  const [datasources, setDatasources] = useState([]);

  const reload = useCallback(async () => {
    if (!getToken()) {
      setDatasources([]);
      return;
    }
    try {
      const { data } = await http.get('/api/datasources');
      setDatasources((data || []).map(toUi));
    } catch {
      // 未登录或网络异常时保持现状
    }
  }, []);

  useEffect(() => {
    reload();
  }, [username, reload]);

  // 新建数据源：重名由服务端唯一约束拦截
  const addDatasource = useCallback(async (d) => {
    const name = (d.name || '').trim();
    if (!name) return { ok: false, msg: '数据源名称不能为空' };
    try {
      const { data } = await http.post('/api/datasources', {
        name,
        db_type: d.dbType || 'doris',
        env: d.env || 'dev',
        host: (d.host || '').trim(),
        port: Number(d.port) || defaultPort(d.dbType),
        default_database: (d.defaultDatabase || '').trim(),
        db_user: (d.username || '').trim(),
        password: d.password || '',
      });
      await reload();
      return { ok: true, rec: toUi(data) };
    } catch (e) {
      return { ok: false, msg: errMsg(e, '创建失败') };
    }
  }, [reload]);

  // 编辑数据源：密码留空表示不修改原密码
  const updateDatasource = useCallback(async (id, patch) => {
    const payload = {};
    const map = {
      name: 'name', dbType: 'db_type', env: 'env', host: 'host',
      port: 'port', defaultDatabase: 'default_database', username: 'db_user',
    };
    Object.entries(map).forEach(([k, v]) => {
      if (patch[k] !== undefined) payload[v] = patch[k];
    });
    if (patch.password) payload.password = patch.password;
    try {
      await http.put(`/api/datasources/${id}`, payload);
      await reload();
      return { ok: true };
    } catch (e) {
      return { ok: false, msg: errMsg(e, '更新失败') };
    }
  }, [reload]);

  const removeDatasource = useCallback(async (id) => {
    try {
      await http.delete(`/api/datasources/${id}`);
      await reload();
      return { ok: true };
    } catch (e) {
      return { ok: false, msg: errMsg(e, '删除失败') };
    }
  }, [reload]);

  // 启用 / 禁用：禁用后其下热表的自动探测会被跳过
  const toggleDatasource = useCallback(async (id) => {
    try {
      await http.post(`/api/datasources/${id}/toggle`);
      await reload();
    } catch {
      // 启停失败保持原状
    }
  }, [reload]);

  // 测试连接：由后端真实连库执行 SELECT 1，成功后刷新状态与测试时间
  const testDatasource = useCallback(async (id) => {
    const res = await testConnection({ id });
    reload();
    return res;
  }, [reload]);

  return { datasources, addDatasource, updateDatasource, removeDatasource, toggleDatasource, testDatasource };
};
