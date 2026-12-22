import http from './api';
import { parseDdlText } from './ddlParser';

// 元数据接口客户端：请求后端为每个数据源内置的元数据端点
// （baseURL 形如 /api/datasources/{id}/meta，由后端直连业务库读取 information_schema）：
//   GET {metaApi}/databases          -> ["bi", "ads_dw"]
//   GET {metaApi}/tables?db=xx&q=xx  -> [{ name, desc }]
//   GET {metaApi}/ddl?db=xx&table=xx -> { desc, fields, ddlText }
// 请求自动携带登录 token（复用统一 axios 实例）。
const joinUrl = (base, path) => `${String(base).replace(/\/+$/, '')}${path}`;

// 把请求异常转换为用户可读的中文提示
const friendly = (e) => {
  if (e?.code === 'ECONNABORTED') return '元数据接口请求超时';
  const detail = e?.response?.data?.detail;
  if (detail) return detail;
  const msg = e?.message || '';
  if (msg.includes('Network Error') || e instanceof TypeError) {
    return '网络请求失败（服务不可达，请确认后端服务运行正常）';
  }
  return msg || '未知错误';
};

// 拉取业务库列表
export const apiListDatabases = async (metaApi) => {
  try {
    const { data } = await http.get(joinUrl(metaApi, '/databases'), { timeout: 15000 });
    if (!Array.isArray(data)) throw new Error('接口返回格式不正确：/databases 应返回 JSON 数组');
    return data;
  } catch (e) {
    throw new Error(friendly(e));
  }
};

// 按库搜索表（q 为可选关键字）
export const apiSearchTables = async (metaApi, db, q = '') => {
  try {
    const { data } = await http.get(joinUrl(metaApi, '/tables'), { params: { db, q }, timeout: 15000 });
    if (!Array.isArray(data)) throw new Error('接口返回格式不正确：/tables 应返回 JSON 数组');
    return data.map((t) =>
      typeof t === 'string' ? { name: t, desc: '' } : { name: t.name, desc: t.desc || '' }
    );
  } catch (e) {
    throw new Error(friendly(e));
  }
};

// 拉取单表 DDL 与字段（后端已返回标准格式 { desc, fields, ddlText }）
export const apiFetchDdl = async (metaApi, db, table) => {
  try {
    const { data } = await http.get(joinUrl(metaApi, '/ddl'), { params: { db, table }, timeout: 20000 });
    const ddlText = data?.ddlText || data?.ddl;
    if (!ddlText) throw new Error('接口返回缺少 DDL 内容，请检查后端 /ddl 实现');
    let desc = data?.desc || '';
    let fields = Array.isArray(data?.fields) ? data.fields : [];
    // 兜底：后端未给 fields 时本地解析 DDL 补齐
    if (!fields.length) {
      const parsed = parseDdlText(ddlText);
      fields = parsed[0]?.fields || [];
      desc = desc || parsed[0]?.desc || '';
    }
    return { desc, fields, ddlText };
  } catch (e) {
    throw new Error(friendly(e));
  }
};
