import http from './api';
import { parseDdlText } from './ddlParser';

// Schema 服务：表结构统一持久化到服务端（按用户隔离），替代旧的浏览器本地存储。
// 两种来源：
//   source='ddl'    用户上传 / 粘贴的 DDL，前端本地解析后入库（0 token）
//   source='remote' 从数据源实时拉取并「接入」的热表（useTableRegistry 管理）

// 解析 DDL 文本为 Schema 表结构（纯前端解析）
export const parseSchemaText = (text) => parseDdlText(text);

// 列出当前用户全部 Schema 表
export const apiListTables = async () => {
  const { data } = await http.get('/api/schema/tables');
  return Array.isArray(data) ? data : [];
};

// 批量 upsert（按 库+表名+来源+数据源 唯一键）
export const apiBulkUpsert = async (tables) => {
  const { data } = await http.post('/api/schema/tables/bulk', { tables });
  return data;
};

// 更新单表（desc / fields / name / db / db_type / raw_ddl / meta 任选）
export const apiUpdateTable = async (id, patch) => {
  const { data } = await http.put(`/api/schema/tables/${id}`, patch);
  return data;
};

// 删除单表
export const apiDeleteTable = async (id) => http.delete(`/api/schema/tables/${id}`);

// 清空表：source 传 'ddl' 只清本地 DDL 表，缺省清空该用户全部
export const apiClearTables = async (source) =>
  http.delete('/api/schema/tables', { params: source ? { source } : {} });
