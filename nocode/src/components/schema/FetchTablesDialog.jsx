import { useState } from 'react';
import { CloudDownload, Search, Database, Layers, Loader2, Wifi, Check } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import DdlPreviewBox from './DdlPreviewBox';
import { listDatabases, searchTables, fetchLiveDdl } from '@/services/datasourceService';

// 从数据库拉取弹窗：数据源 → 业务库 → 表 三级按需拉取
// 元数据通道由后端内置（直连业务库），数据源保存后即可拉取，不返回任何演示数据
const FetchTablesDialog = ({ open, onOpenChange, datasources, activeNames, onActivate, onActivateMany }) => {
  // Select 组件要求字符串值，数据源 id 统一用 String(id) 存取与比较
  const [dsId, setDsId] = useState('');
  const [db, setDb] = useState('');
  const [dbs, setDbs] = useState([]);
  const [tables, setTables] = useState([]);
  const [keyword, setKeyword] = useState('');
  const [preview, setPreview] = useState(null);
  const [activating, setActivating] = useState(false);
  // 多选接入：勾选的表名集合（切换数据源 / 业务库时清空）
  const [selected, setSelected] = useState(() => new Set());
  const [batchActivating, setBatchActivating] = useState(false);

  const toggleSelect = (name) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  // 一键勾选当前搜索结果里所有未接入的表
  const selectAllUnactive = () => {
    setSelected(new Set(tables.filter((t) => !t.isActive).map((t) => t.name)));
  };

  // 按字符串 id 查数据源对象
  const findDs = (id) => datasources.find((d) => String(d.id) === String(id));

  // 选择数据源后拉取该数据源下的业务库列表（接口可能失败，需捕获错误）
  const pickDatasource = async (id) => {
    setDsId(id); setDb(''); setTables([]); setPreview(null); setDbs([]); setSelected(new Set());
    if (!id) return;
    const ds = findDs(id);
    try {
      setDbs(await listDatabases(ds));
    } catch (e) {
      toast.error(`拉取业务库失败：${e?.message || '未知错误'}`);
    }
  };

  // 选择业务库后按关键字搜索该库下的表（带已接入标记）
  const pickDatabase = async (database) => {
    setDb(database); setTables([]); setPreview(null); setSelected(new Set());
    if (!dsId || !database) return;
    const ds = findDs(dsId);
    try {
      setTables(await searchTables(ds, database, keyword, activeNames));
    } catch (e) {
      toast.error(`拉取表列表失败：${e?.message || '未知错误'}`);
    }
  };

  // 关键字变化后重新搜索当前库下的表
  const reSearch = async () => {
    if (!dsId || !db) return;
    const ds = findDs(dsId);
    try {
      setTables(await searchTables(ds, db, keyword, activeNames));
    } catch (e) {
      toast.error(`搜索失败：${e?.message || '未知错误'}`);
    }
  };

  // 预览 DDL：冷表仅查看不落库
  const showPreview = async (t) => {
    const ds = findDs(dsId);
    setPreview({ name: `${db}.${t.name}`, isActive: t.isActive, loading: true, ddl: '' });
    try {
      const live = await fetchLiveDdl(ds, db, t.name);
      setPreview({ name: `${db}.${t.name}`, isActive: t.isActive, ddl: live.ddlText });
    } catch (e) {
      setPreview({ name: `${db}.${t.name}`, ddl: `拉取失败：${e?.message || '未知错误'}` });
    }
  };

  // 接入：把当前预览的表写入热表登记，进入左侧 Schema 与助手召回
  const handleActivate = async () => {
    const name = preview?.name?.slice(db.length + 1);
    const meta = tables.find((t) => t.name === name);
    if (!meta) return;
    setActivating(true);
    const res = await onActivate(dsId, db, meta);
    setActivating(false);
    if (res.ok) {
      toast.success(`表 ${db}.${meta.name} 已接入，进入助手检索库`);
      setPreview({ ...preview, isActive: true });
    } else {
      toast.error(res.msg);
    }
  };

  // 批量接入：把勾选的表一次性接入热表（已接入的自动跳过）
  const handleBatchActivate = async () => {
    const metas = tables.filter((t) => selected.has(t.name) && !t.isActive);
    if (!metas.length) return;
    setBatchActivating(true);
    const res = await onActivateMany(dsId, db, metas);
    setBatchActivating(false);
    if (res.ok) {
      const parts = [];
      if (res.added) parts.push(`接入 ${res.added} 张`);
      if (res.skipped) parts.push(`跳过已接入 ${res.skipped} 张`);
      toast.success(`批量接入完成：${parts.join('，')}，已进入助手检索库`);
      setSelected(new Set());
      setTables((prev) => prev.map((t) => (selected.has(t.name) ? { ...t, isActive: true } : t)));
    } else {
      toast.error(res.msg);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#0d1117] border-[#1f2733] text-gray-200 max-w-3xl h-[80vh] flex flex-col">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2 text-white text-base">
            <CloudDownload size={15} className="text-amber-400" /> 从数据库拉取表结构
          </DialogTitle>
          <DialogDescription className="text-gray-500 text-xs">
            按需拉取：先选数据源与业务库，再搜索表；冷表仅预览 DDL，点击「接入」后才进入助手检索库。
          </DialogDescription>
        </DialogHeader>

        {/* 第一行：数据源 + 业务库选择 */}
        <div className="flex gap-2 shrink-0">
          <Select value={dsId} onValueChange={pickDatasource}>
            <SelectTrigger className="bg-[#131a24] border-[#1f2733] text-gray-200 h-9 text-xs flex-1">
              <SelectValue placeholder="选择数据源" />
            </SelectTrigger>
            <SelectContent className="bg-[#0d1117] border-[#1f2733] text-gray-300">
              {datasources.map((d) => (
                <SelectItem key={d.id} value={String(d.id)} className="text-xs">
                  {d.name}（{d.dbType} · {d.env}）
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={db} onValueChange={pickDatabase} disabled={!dsId}>
            <SelectTrigger className="bg-[#131a24] border-[#1f2733] text-gray-200 h-9 text-xs w-44 shrink-0">
              <SelectValue placeholder="选择业务库" />
            </SelectTrigger>
            <SelectContent className="bg-[#0d1117] border-[#1f2733] text-gray-300">
              {dbs.map((d) => <SelectItem key={d} value={d} className="text-xs">{d}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {/* 模式提示条：元数据由后端直连业务库获取 */}
        {dsId && (
          <div className="flex items-center gap-1.5 px-3 py-2 rounded-lg border text-[11px] shrink-0 bg-green-500/10 border-green-500/30 text-green-300">
            <Wifi size={12} className="shrink-0" />
            后端直连业务库，以下为该数据源的真实业务库与表结构
          </div>
        )}

        <div className="flex-1 min-h-0 flex gap-3">
          {/* 左侧：表搜索与列表 */}
          <div className="w-56 shrink-0 flex flex-col gap-2">
            <div className="relative">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-600" />
              <Input value={keyword} onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && reSearch()}
                placeholder="搜索表名 / 备注，回车搜索"
                className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-8 pl-7 text-xs" />
              {db && tables.some((t) => !t.isActive) && (
                <button onClick={selectAllUnactive}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-amber-300 hover:text-amber-200">
                  全选未接入
                </button>
              )}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
              {!db && <p className="text-[11px] text-gray-600 text-center py-6">请先选择数据源与业务库</p>}
              {db && tables.length === 0 && <p className="text-[11px] text-gray-600 text-center py-6">该库暂无匹配的表</p>}
              {tables.map((t) => (
                <div key={t.name} role="button" tabIndex={0} onClick={() => showPreview(t)}
                  onKeyDown={(e) => e.key === 'Enter' && showPreview(t)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg border text-xs transition-colors cursor-pointer flex items-start gap-2 ${
                    preview?.name === `${db}.${t.name}`
                      ? 'bg-cyan-500/10 border-cyan-500/40 text-cyan-200'
                      : 'bg-[#131a24] border-[#1f2733] text-gray-300 hover:border-cyan-500/40'
                  } ${selected.has(t.name) ? 'ring-1 ring-amber-400/60' : ''}`}>
                  {/* 多选勾选框：已接入的表不可再勾 */}
                  <button
                    onClick={(e) => { e.stopPropagation(); if (!t.isActive) toggleSelect(t.name); }}
                    disabled={t.isActive}
                    title={t.isActive ? '已接入' : selected.has(t.name) ? '取消勾选' : '勾选批量接入'}
                    className={`mt-0.5 w-4 h-4 shrink-0 rounded border flex items-center justify-center transition-colors ${
                      selected.has(t.name)
                        ? 'bg-amber-400/90 border-amber-400 text-[#0d1117]'
                        : t.isActive
                          ? 'border-[#1f2733] text-gray-700 cursor-not-allowed'
                          : 'border-gray-600 text-transparent hover:border-amber-400/70'
                    }`}>
                    <Check size={11} strokeWidth={3} />
                  </button>
                  <div className="flex-1 min-w-0">
                    <p className="font-mono truncate">{t.name}</p>
                    <p className="text-[10px] text-gray-500 truncate mt-0.5">{t.desc || '无备注'}</p>
                    {t.isActive && (
                      <span className="inline-block mt-1 text-[10px] text-green-300 bg-green-500/10 border border-green-500/30 px-1.5 rounded">已接入</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 右侧：DDL 冷表预览（复用已有 DdlPreviewBox 组件） */}
          <DdlPreviewBox preview={preview} />
        </div>

        <div className="flex items-center justify-between shrink-0">
          <p className="text-[11px] text-gray-600 flex items-center gap-1.5">
            <Layers size={11} className="text-purple-400" /> 接入后该表进入热表登记，参与 Schema 召回与自动更新
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-200 h-8 text-xs" onClick={() => onOpenChange(false)}>关闭</Button>
            {/* 有勾选项时出现批量接入按钮；否则保留单表「接入为热表」 */}
            {selected.size > 0 ? (
              <Button size="sm" disabled={batchActivating || !tables.some((t) => selected.has(t.name) && !t.isActive)}
                className="bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 border border-amber-500/40 h-8 text-xs"
                onClick={handleBatchActivate}>
                {batchActivating ? <Loader2 size={13} className="mr-1 animate-spin" /> : <Check size={13} className="mr-1" />}
                接入选中 {tables.filter((t) => selected.has(t.name) && !t.isActive).length} 张
              </Button>
            ) : (
              <Button size="sm" disabled={!preview || preview.loading || preview.isActive || activating}
                className="bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 border border-amber-500/40 h-8 text-xs"
                onClick={handleActivate}>
                {activating ? <Loader2 size={13} className="mr-1 animate-spin" /> : <Database size={13} className="mr-1" />}
                {preview?.isActive ? '已接入' : '接入为热表'}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default FetchTablesDialog;
