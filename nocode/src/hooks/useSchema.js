import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import http, { getToken, errMsg } from '@/services/api';
import { parseSchemaText, apiListTables, apiBulkUpsert, apiUpdateTable, apiDeleteTable, apiClearTables } from '@/services/schemaApi';

// v2：库列表升级为 { name, type } 结构，type 为该库所属的数据库类型（纯展示分组，本地保存）
const DB_LIST_KEY = 'sql_assistant_db_list_v2';
// 旧版库列表 Key（纯字符串数组），用于自动迁移
const LEGACY_DB_LIST_KEY = 'sql_assistant_db_list_v1';
// 默认库名与默认数据库类型
const DEFAULT_DB = '业务库';
const DEFAULT_DB_TYPE = 'Doris';

const readJson = (key, fallback) => {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    if (Array.isArray(raw)) return raw;
  } catch {
    // 忽略解析异常
  }
  return fallback;
};

// 把旧版字符串库条目统一转换为 { name, type } 结构
const normalizeDbEntry = (d) =>
  typeof d === 'string'
    ? { name: d, type: DEFAULT_DB_TYPE }
    : { name: d.name, type: d.type || DEFAULT_DB_TYPE };

const loadDbList = () => {
  const cur = readJson(DB_LIST_KEY, null);
  if (Array.isArray(cur)) return cur.map(normalizeDbEntry);
  const legacy = readJson(LEGACY_DB_LIST_KEY, []);
  return (Array.isArray(legacy) ? legacy : []).map(normalizeDbEntry);
};

const persistDbList = (list) => {
  try { localStorage.setItem(DB_LIST_KEY, JSON.stringify(list)); } catch { /* 忽略存储异常 */ }
};

// 服务端行 → UI 表对象
const toUi = (t) => ({
  id: t.id,
  dbType: t.db_type || DEFAULT_DB_TYPE,
  db: t.db || DEFAULT_DB,
  name: t.name,
  desc: t.desc || '',
  fields: t.fields || [],
  fieldCount: (t.fields || []).length,
});

// 管理 Schema：表结构持久化到服务端（按用户隔离），支持
// DDL 上传（本地解析入库）/ 单表编辑删除 / 新增表 / 新增库 / 重命名库与类型 / 删除库
export const useSchema = (username) => {
  const [tables, setTables] = useState([]);
  const [dbList, setDbList] = useState(() => loadDbList());
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setTables([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const rows = await apiListTables();
      // 本地 DDL 表归本 hook 管理；热表（source=remote）由 useTableRegistry 负责
      setTables(rows.filter((t) => (t.source || 'ddl') === 'ddl').map(toUi));
    } catch (e) {
      toast.error(`加载 Schema 失败：${errMsg(e)}`);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [username, refresh]);

  // 新出现的库自动登记到库列表（默认类型）
  const registerDbs = useCallback((names, type = DEFAULT_DB_TYPE) => {
    setDbList((prev) => {
      const known = new Set(prev.map((d) => d.name));
      const additions = [...new Set(names)]
        .filter((n) => n && !known.has(n))
        .map((n) => ({ name: n, type }));
      if (!additions.length) return prev;
      const next = [...prev, ...additions];
      persistDbList(next);
      return next;
    });
  }, []);

  // 上传 DDL：本地解析 → 服务端追加；同名表仅更新自身内容
  const uploadDdl = useCallback(async (text) => {
    const parsed = parseSchemaText(text);
    if (!parsed.length) {
      return { ok: false, msg: '未解析到任何 CREATE TABLE 语句，请检查 DDL 内容' };
    }
    const rows = parsed.map((p) => ({
      db_type: p.dbType || DEFAULT_DB_TYPE,
      db: p.db || DEFAULT_DB,
      name: p.name,
      desc: p.desc || '',
      fields: p.fields || [],
      source: 'ddl',
    }));
    try {
      const existed = new Set(tables.map((t) => t.name.toLowerCase()));
      await apiBulkUpsert(rows);
      await refresh();
      registerDbs(rows.map((r) => r.db));
      const added = rows.filter((r) => !existed.has(r.name.toLowerCase())).length;
      return { ok: true, count: rows.length, added, updated: rows.length - added };
    } catch (e) {
      return { ok: false, msg: errMsg(e, 'DDL 保存失败') };
    }
  }, [tables, refresh, registerDbs]);

  // 更新单表（所属类型 / 所属库 / 表名 / 备注 / 字段），并同步库登记的数据库类型
  const updateTable = useCallback(async (updated) => {
    try {
      await apiUpdateTable(updated.id, {
        name: updated.name,
        db: updated.db,
        desc: updated.desc,
        fields: updated.fields,
        db_type: updated.dbType,
      });
      await refresh();
      if (updated.dbType) {
        setDbList((prev) => {
          const exists = prev.some((d) => d.name === updated.db);
          const next = exists
            ? prev.map((d) => (d.name === updated.db ? { ...d, type: updated.dbType } : d))
            : [...prev, { name: updated.db, type: updated.dbType }];
          persistDbList(next);
          return next;
        });
      }
      return { ok: true };
    } catch (e) {
      toast.error(`保存表失败：${errMsg(e)}`);
      return { ok: false, msg: errMsg(e) };
    }
  }, [refresh]);

  // 删除单表
  const deleteTable = useCallback(async (id) => {
    try {
      await apiDeleteTable(id);
      await refresh();
    } catch (e) {
      toast.error(`删除表失败：${errMsg(e)}`);
    }
  }, [refresh]);

  // 新增库：仅登记展示分组（表归入该库通过编辑表完成）
  const addDatabase = useCallback((name, type = DEFAULT_DB_TYPE) => {
    if (!name) return { ok: false, msg: '库名不能为空' };
    if (dbList.some((d) => d.name === name)) return { ok: false, msg: `库「${name}」已存在` };
    const next = [...dbList, { name, type }];
    persistDbList(next);
    setDbList(next);
    return { ok: true };
  }, [dbList]);

  // 重命名业务库：库登记名称与该库下所有表的所属库一并更新（服务端同步）
  const renameDatabase = useCallback(async (oldName, newName) => {
    const name = (newName || '').trim();
    if (!name) return { ok: false, msg: '新库名不能为空' };
    if (name === oldName) return { ok: true };
    if (dbList.some((d) => d.name === name)) return { ok: false, msg: `库「${name}」已存在，请换一个名称` };
    const affected = tables.filter((t) => (t.db || DEFAULT_DB) === oldName);
    try {
      await Promise.all(affected.map((t) => apiUpdateTable(t.id, { db: name })));
      const nextDbs = dbList.map((d) => (d.name === oldName ? { ...d, name } : d));
      persistDbList(nextDbs);
      setDbList(nextDbs);
      await refresh();
      return { ok: true };
    } catch (e) {
      toast.error(`重命名失败：${errMsg(e)}`);
      return { ok: false, msg: errMsg(e) };
    }
  }, [dbList, tables, refresh]);

  // 重命名数据库类型：该类型下所有库登记与显式标记该类型的表一并更新
  const renameDbType = useCallback(async (oldType, newType) => {
    const type = (newType || '').trim();
    if (!type) return { ok: false, msg: '新类型名不能为空' };
    if (type === oldType) return { ok: true };
    const affected = tables.filter((t) => t.dbType === oldType);
    try {
      await Promise.all(affected.map((t) => apiUpdateTable(t.id, { db_type: type })));
      const nextDbs = dbList.map((d) => (d.type === oldType ? { ...d, type } : d));
      persistDbList(nextDbs);
      setDbList(nextDbs);
      await refresh();
      return { ok: true };
    } catch (e) {
      toast.error(`重命名失败：${errMsg(e)}`);
      return { ok: false, msg: errMsg(e) };
    }
  }, [dbList, tables, refresh]);

  // 删除库：从库列表移除，并把该库下所有表一并删除
  const deleteDatabase = useCallback(async (db) => {
    const affected = tables.filter((t) => (t.db || DEFAULT_DB) === db);
    try {
      await Promise.all(affected.map((t) => apiDeleteTable(t.id)));
      setDbList((prev) => {
        const next = prev.filter((d) => d.name !== db);
        persistDbList(next);
        return next;
      });
      await refresh();
    } catch (e) {
      toast.error(`删除库失败：${errMsg(e)}`);
    }
  }, [tables, refresh]);

  // 清除全部 DDL 表结构（热表不受影响）
  const clearDdl = useCallback(async () => {
    try {
      await apiClearTables('ddl');
      await refresh();
    } catch (e) {
      toast.error(`清除失败：${errMsg(e)}`);
    }
  }, [refresh]);

  // 新增表：在指定数据库类型与业务库下创建一张新表，并同步登记该库的类型
  const addTable = useCallback(async (table) => {
    try {
      await apiBulkUpsert([{
        db_type: table.dbType || DEFAULT_DB_TYPE,
        db: table.db || DEFAULT_DB,
        name: table.name,
        desc: table.desc || '',
        fields: table.fields || [],
        source: 'ddl',
      }]);
      await refresh();
      setDbList((prev) => {
        const exists = prev.some((d) => d.name === table.db);
        const next = exists
          ? prev.map((d) => (d.name === table.db ? { ...d, type: table.dbType || d.type } : d))
          : [...prev, { name: table.db, type: table.dbType || DEFAULT_DB_TYPE }];
        persistDbList(next);
        return next;
      });
      return { ok: true };
    } catch (e) {
      toast.error(`新增表失败：${errMsg(e)}`);
      return { ok: false, msg: errMsg(e) };
    }
  }, [refresh]);

  return {
    tables, dbList, loading, refresh, uploadDdl, updateTable, deleteTable,
    addDatabase, deleteDatabase, renameDatabase, renameDbType, clearDdl, addTable,
  };
};
