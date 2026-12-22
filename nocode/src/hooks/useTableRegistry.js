import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { fetchLiveDdl, normalizeDdl, hashDdl, NORMALIZER_VERSION } from '@/services/datasourceService';
import { apiListTables, apiBulkUpsert, apiUpdateTable, apiDeleteTable } from '@/services/schemaApi';
import { getToken, errMsg } from '@/services/api';

// 热表登记持久化在服务端（SchemaTable source='remote'，登记表信息存 meta JSON 列）；
// 更新日志按用户名存本地（仅审计展示用途）
const logKey = (u) => `sql_assistant_update_logs_${u}`;

const readList = (key) => {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
};

const writeList = (key, list) => {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // 存储异常忽略
  }
};

const newId = (prefix) => `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

// 服务端行 → 登记表记录
const toRec = (t) => {
  const meta = t.meta || {};
  return {
    registryId: t.id,
    // 保留原始 meta：局部更新（如仅刷新 lastCheckAt）时在其基础上合并，避免丢失字段
    meta,
    datasourceId: t.datasource_id,
    datasourceName: meta.datasourceName || '',
    dbType: t.db_type || '',
    db: t.db,
    name: t.name,
    desc: t.desc || '',
    fields: t.fields || [],
    fieldCount: (t.fields || []).length,
    ddlText: t.raw_ddl || '',
    ddlHash: meta.ddlHash || '',
    normalizerVersion: meta.normalizerVersion || NORMALIZER_VERSION,
    isActive: true,
    autoUpdateEnabled: meta.autoUpdateEnabled !== false,
    hasUpdate: Boolean(meta.hasUpdate),
    lastSyncedAt: meta.lastSyncedAt || '',
    lastCheckAt: meta.lastCheckAt || '',
    lastChangeAt: meta.lastChangeAt || '',
  };
};

// 管理已接入热表：冷表只在拉取弹窗中预览，点「接入」才写入登记成为热表（冷热分离）
export const useTableRegistry = (username, datasources = []) => {
  const [registry, setRegistry] = useState([]);
  const [logs, setLogs] = useState(() => readList(logKey(username)));

  const reload = useCallback(async () => {
    if (!getToken()) {
      setRegistry([]);
      return;
    }
    try {
      const rows = await apiListTables();
      setRegistry(rows.filter((t) => t.source === 'remote').map(toRec));
    } catch {
      // 网络异常时保持现状
    }
  }, []);

  useEffect(() => {
    reload();
    setLogs(readList(logKey(username)));
  }, [username, reload]);

  // 写入更新日志（审计：activate / manual / auto 全记录）
  const writeLog = useCallback((entry) => {
    setLogs((prev) => {
      const next = [{ id: newId('l'), created_at: new Date().toISOString(), ...entry }, ...prev].slice(0, 100);
      writeList(logKey(username), next);
      return next;
    });
  }, [username]);

  // 单表同步核心：拉最新 DDL → 规范化 → 哈希比对 → 差异化更新
  const syncOne = useCallback(
    async (rec, trigger) => {
      const ds = datasources.find((d) => String(d.id) === String(rec.datasourceId));
      const label = `${rec.db}.${rec.name}`;
      if (!ds || ds.status !== 'active') {
        writeLog({
          table_registry_id: rec.registryId,
          table: label,
          trigger_type: trigger,
          result: 'failed',
          error_msg: '数据源不可用或已禁用',
        });
        return { ok: false, changed: false };
      }
      try {
        const live = await fetchLiveDdl(ds, rec.db, rec.name);
        const hash = hashDdl(live.ddlText);
        const changed = hash !== rec.ddlHash;
        const now = new Date().toISOString();
        if (changed) {
          await apiUpdateTable(rec.registryId, {
            desc: live.desc,
            fields: live.fields,
            raw_ddl: live.ddlText,
            meta: {
              ...(rec.meta || {}),
              ddlHash: hash,
              normalizerVersion: NORMALIZER_VERSION,
              lastSyncedAt: now,
              lastCheckAt: now,
              lastChangeAt: now,
              hasUpdate: trigger === 'auto',
            },
          });
          await reload();
        } else {
          await apiUpdateTable(rec.registryId, {
            meta: { ...(rec.meta || {}), lastCheckAt: now },
          });
        }
        writeLog({
          table_registry_id: rec.registryId,
          table: label,
          trigger_type: trigger,
          result: changed ? 'updated' : 'unchanged',
          old_hash: rec.ddlHash,
          new_hash: hash,
        });
        return { ok: true, changed };
      } catch (e) {
        writeLog({
          table_registry_id: rec.registryId,
          table: label,
          trigger_type: trigger,
          result: 'failed',
          error_msg: e?.message || '未知错误',
        });
        return { ok: false, changed: false, error: e?.message };
      }
    },
    [datasources, writeLog, reload]
  );

  // 接入：拉取 DDL 写入基线哈希，转为热表进入左侧与召回
  const activateTable = useCallback(
    async (datasourceId, db, meta) => {
      const ds = datasources.find((d) => String(d.id) === String(datasourceId));
      if (!ds) return { ok: false, msg: '数据源不存在' };
      const dupe = registry.find(
        (r) =>
          String(r.datasourceId) === String(datasourceId) &&
          r.db === db &&
          r.name === meta.name &&
          r.isActive
      );
      if (dupe) return { ok: false, msg: `表 ${db}.${meta.name} 已接入，无需重复添加` };
      const now = new Date().toISOString();
      try {
        const live = await fetchLiveDdl(ds, db, meta.name);
        const hash = hashDdl(live.ddlText);
        await apiBulkUpsert([{
          db_type: ds.dbType,
          db,
          name: meta.name,
          desc: live.desc || meta.desc || '',
          fields: live.fields,
          source: 'remote',
          datasource_id: ds.id,
          raw_ddl: live.ddlText,
          meta: {
            datasourceName: ds.name,
            ddlHash: hash,
            normalizerVersion: NORMALIZER_VERSION,
            autoUpdateEnabled: true,
            hasUpdate: false,
            lastSyncedAt: now,
            lastCheckAt: now,
            lastChangeAt: now,
          },
        }]);
        await reload();
        writeLog({
          table_registry_id: `${db}.${meta.name}`,
          table: `${db}.${meta.name}`,
          trigger_type: 'activate',
          result: 'updated',
          new_hash: hash,
        });
        return { ok: true };
      } catch (e) {
        return { ok: false, msg: e?.message || errMsg(e, '接入失败') };
      }
    },
    [datasources, registry, writeLog, reload]
  );

  // 批量接入：并发拉取多表 DDL → 一次 bulk 落库 → 逐表记日志；已接入的自动跳过
  const activateMany = useCallback(
    async (datasourceId, db, metas) => {
      const ds = datasources.find((d) => String(d.id) === String(datasourceId));
      if (!ds) return { ok: false, msg: '数据源不存在' };
      const fresh = metas.filter(
        (m) =>
          !registry.some(
            (r) =>
              String(r.datasourceId) === String(datasourceId) &&
              r.db === db &&
              r.name === m.name &&
              r.isActive
          )
      );
      const skipped = metas.length - fresh.length;
      if (!fresh.length) return { ok: true, added: 0, skipped };
      const now = new Date().toISOString();
      const results = await Promise.allSettled(
        fresh.map(async (m) => {
          const live = await fetchLiveDdl(ds, db, m.name);
          const hash = hashDdl(live.ddlText);
          return {
            db_type: ds.dbType,
            db,
            name: m.name,
            desc: live.desc || m.desc || '',
            fields: live.fields,
            source: 'remote',
            datasource_id: ds.id,
            raw_ddl: live.ddlText,
            meta: {
              datasourceName: ds.name,
              ddlHash: hash,
              normalizerVersion: NORMALIZER_VERSION,
              autoUpdateEnabled: true,
              hasUpdate: false,
              lastSyncedAt: now,
              lastCheckAt: now,
              lastChangeAt: now,
            },
            _hash: hash,
          };
        })
      );
      const rows = [];
      results.forEach((r, i) => {
        const label = `${db}.${fresh[i].name}`;
        if (r.status === 'fulfilled') {
          const { _hash, ...row } = r.value;
          rows.push(row);
          writeLog({ table_registry_id: label, table: label, trigger_type: 'activate', result: 'updated', new_hash: _hash });
        } else {
          writeLog({ table_registry_id: label, table: label, trigger_type: 'activate', result: 'failed', error_msg: r.reason?.message || '未知错误' });
        }
      });
      if (!rows.length) return { ok: false, msg: '所有表的 DDL 拉取均失败，请检查数据源状态' };
      try {
        await apiBulkUpsert(rows);
        await reload();
        return { ok: true, added: rows.length, skipped };
      } catch (e) {
        return { ok: false, msg: errMsg(e, '保存失败') };
      }
    },
    [datasources, registry, writeLog, reload]
  );

  const deactivateTable = useCallback(async (registryId) => {
    try {
      await apiDeleteTable(registryId);
      await reload();
    } catch (e) {
      toast.error(`取消接入失败：${errMsg(e)}`);
    }
  }, [reload]);

  const deactivateByDatasource = useCallback(async (datasourceId) => {
    const targets = registry.filter((r) => String(r.datasourceId) === String(datasourceId));
    try {
      await Promise.all(targets.map((r) => apiDeleteTable(r.registryId)));
      await reload();
    } catch (e) {
      toast.error(`取消接入失败：${errMsg(e)}`);
    }
  }, [registry, reload]);

  const refreshTable = useCallback(
    async (registryId) => {
      const rec = registry.find((r) => r.registryId === registryId);
      if (!rec) return { ok: false, changed: false };
      return syncOne(rec, 'manual');
    },
    [registry, syncOne]
  );

  const batchRefresh = useCallback(
    async (ids) => {
      let changed = 0;
      let failed = 0;
      for (const id of ids) {
        const rec = registry.find((r) => r.registryId === id);
        if (!rec) continue;
        const res = await syncOne(rec, 'manual');
        if (!res.ok) failed += 1;
        else if (res.changed) changed += 1;
      }
      return { changed, failed };
    },
    [registry, syncOne]
  );

  const toggleAutoUpdate = useCallback(async (registryId) => {
    const rec = registry.find((r) => r.registryId === registryId);
    if (!rec) return;
    try {
      await apiUpdateTable(registryId, {
        meta: { ...(rec.meta || {}), autoUpdateEnabled: !rec.autoUpdateEnabled },
      });
      await reload();
    } catch (e) {
      toast.error(`设置失败：${errMsg(e)}`);
    }
  }, [registry, reload]);

  const editHotTable = useCallback(async (updated) => {
    try {
      await apiUpdateTable(updated.id, {
        name: updated.name,
        desc: updated.desc,
        db: updated.db,
        db_type: updated.dbType,
        fields: updated.fields,
      });
      await reload();
      return { ok: true };
    } catch (e) {
      toast.error(`保存失败：${errMsg(e)}`);
      return { ok: false, msg: errMsg(e) };
    }
  }, [reload]);

  // 定时自动探测：每 45 秒扫描一次，单表 60 秒内不重复检查
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      registry.forEach((r) => {
        if (!r.isActive || !r.autoUpdateEnabled) return;
        if (r.lastCheckAt && now - new Date(r.lastCheckAt).getTime() < 60000) return;
        syncOne(r, 'auto')
          .then((res) => {
            if (res.changed) toast.info(`表 ${r.db}.${r.name} 结构已自动更新`);
            return res;
          })
          .catch(() => {});
      });
    }, 45000);
    return () => clearInterval(timer);
  }, [registry, syncOne]);

  const clearLogs = useCallback(() => {
    setLogs([]);
    writeList(logKey(username), []);
  }, [username]);

  const hotTables = registry
    .filter((r) => r.isActive)
    .map((r) => ({
      id: r.registryId,
      isHot: true,
      datasourceId: r.datasourceId,
      datasourceName: r.datasourceName,
      db: r.db,
      dbType: r.dbType,
      name: r.name,
      desc: r.desc,
      fields: r.fields,
      fieldCount: r.fieldCount,
      hasUpdate: r.hasUpdate,
      autoUpdateEnabled: r.autoUpdateEnabled,
      lastChangeAt: r.lastChangeAt,
    }));

  return {
    hotTables,
    logs,
    activateTable,
    activateMany,
    deactivateTable,
    deactivateByDatasource,
    refreshTable,
    batchRefresh,
    toggleAutoUpdate,
    editHotTable,
    clearLogs,
  };
};
