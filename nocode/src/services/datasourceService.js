import { apiListDatabases, apiSearchTables, apiFetchDdl } from './metaApiClient';
import http, { errMsg } from './api';

// 规范化规则版本：升级规则时需重算基线哈希
export const NORMALIZER_VERSION = 'v1';

// 各库类型默认端口：Doris FE 走 MySQL 协议默认 9030
const DEFAULT_PORTS = { doris: 9030, mysql: 3306, postgresql: 5432 };
export const defaultPort = (dbType) => DEFAULT_PORTS[dbType] || 3306;

// 元数据通道现由后端内置（/api/datasources/{id}/meta），数据源保存后即可拉取
export const hasMetaApi = (ds) => Boolean(ds?.id);

// 每个数据源的元数据接口地址（相对路径，同域反代到后端）
export const metaApiOf = (ds) => `/api/datasources/${ds?.id}/meta`;

// DDL 规范化 v1：去注释 / 去 AUTO_INCREMENT 等非结构信息 / 合并空白
export const normalizeDdl = (text = '') =>
  String(text)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--[^\n]*/g, '')
    .replace(/\bAUTO_INCREMENT\s*=\s*\d+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

// FNV 变体多次混合，输出 64 位十六进制指纹
const mix = (str, seed) => {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
};

export const hashDdl = (text = '') => {
  const t = normalizeDdl(text);
  return [0x811c9dc5, 0x01000193, 0xdeadbeef, 0x1234abcd, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35, 0x27d4eb2f]
    .map((s) => mix(t, s))
    .join('');
};

// 业务库列表
export const listDatabases = async (ds) => apiListDatabases(metaApiOf(ds));

// 表搜索，并补「已接入」标记
export const searchTables = async (ds, db, q = '', activeNames = []) => {
  const list = await apiSearchTables(metaApiOf(ds), db, q);
  return list.map((t) => ({ name: t.name, desc: t.desc, isActive: activeNames.includes(`${db}.${t.name}`) }));
};

// 实时拉取单表 DDL
export const fetchLiveDdl = async (ds, db, tableName) => apiFetchDdl(metaApiOf(ds), db, tableName);

// 测试连接：由后端真实连接业务库执行 SELECT 1，返回 { ok, msg }
export const testConnection = async (ds) => {
  if (!ds?.id) return { ok: false, msg: '请先保存数据源，再进行连接测试' };
  try {
    const { data } = await http.post(`/api/datasources/${ds.id}/test`, {}, { timeout: 40000 });
    return { ok: Boolean(data.ok), msg: data.msg || (data.ok ? '连接成功' : '连接失败') };
  } catch (e) {
    return { ok: false, msg: errMsg(e, '连接失败') };
  }
};
