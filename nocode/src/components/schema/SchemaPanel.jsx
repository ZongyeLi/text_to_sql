import { useState } from 'react';
import { Database, RefreshCw, Upload, Search, FolderPlus, Check, X, CloudDownload } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import TypeGroupItem from './TypeGroupItem';
import DdlUploadDialog from './DdlUploadDialog';
import TableEditDialog from './TableEditDialog';
import RenameDialog from './RenameDialog';
import { buildTypeGroups, DEFAULT_DB_TYPE } from '@/services/schemaGrouping';

// 左侧面板：按「数据库类型 → 业务库」两级分组展示表
// 支持：DDL 上传 / 从数据库拉取接入热表 / 新增库（顶部或按类型）/ 重命名类型与库 / 删除库 / 单表新增编辑删除 / 搜索 / 展开折叠
const SchemaPanel = ({
  width = 320,
  tables = [],
  dbList = [],
  loading,
  onRefresh,
  onUpload,
  onClearDdl,
  onEditTable,
  onAddTable,
  onDeleteTable,
  onAddDatabase,
  onDeleteDatabase,
  onRenameDatabase,
  onRenameDbType,
  onOpenFetch,
}) => {
  const [keyword, setKeyword] = useState('');
  const [expandedTypes, setExpandedTypes] = useState(new Set());
  const [expandedDbs, setExpandedDbs] = useState(new Set());
  const [expandedIds, setExpandedIds] = useState(new Set());
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editingTable, setEditingTable] = useState(null);
  const [addingDb, setAddingDb] = useState(false);
  const [newDbName, setNewDbName] = useState('');
  const [newDbType, setNewDbType] = useState('');
  // 重命名目标：{ kind: 'type' | 'db', name }
  const [renameTarget, setRenameTarget] = useState(null);

  const filtered = tables.filter(
    (t) =>
      t.name.toLowerCase().includes(keyword.toLowerCase()) ||
      (t.desc || '').includes(keyword)
  );
  const totalFields = tables.reduce((s, t) => s + (t.fieldCount || 0), 0);

  // 构建两级分组：数据库类型 → 业务库 → 表
  const typeGroups = buildTypeGroups(filtered, dbList);
  const dbCount = typeGroups.reduce((s, g) => s + g.dbs.length, 0);

  // 通用 Set 折叠切换
  const makeToggle = (setter) => (key) =>
    setter((prev) => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  const toggleType = makeToggle(setExpandedTypes);
  const toggleDb = makeToggle(setExpandedDbs);
  const toggle = makeToggle(setExpandedIds);

  // 提交新增库：类型留空时归入默认数据库类型（Doris），成功后自动展开
  const submitNewDb = () => {
    const name = newDbName.trim();
    if (!name) return;
    const type = newDbType.trim() || DEFAULT_DB_TYPE;
    const res = onAddDatabase(name, type);
    if (res.ok) {
      toast.success(`库「${name}」已创建（${type}），可通过编辑表把表归入该库`);
      setAddingDb(false);
      setNewDbName('');
      setNewDbType('');
      setExpandedTypes((prev) => new Set([...prev, type]));
      setExpandedDbs((prev) => new Set([...prev, name]));
    } else {
      toast.error(res.msg);
    }
  };

  // 在指定数据库类型下新增库：成功后自动展开该类型与新库
  const addDbAtType = (name, type) => {
    const trimmed = (name || '').trim();
    const res = onAddDatabase(trimmed, type);
    if (res.ok) {
      toast.success(`库「${trimmed}」已在「${type}」下创建`);
      setExpandedTypes((prev) => new Set([...prev, type]));
      setExpandedDbs((prev) => new Set([...prev, trimmed]));
    } else {
      toast.error(res.msg);
    }
    return res;
  };

  // 打开新增表弹窗：预填目标库与数据库类型
  const handleAddTable = (db, dbType) => {
    setEditingTable({
      id: null,
      db,
      dbType: dbType || DEFAULT_DB_TYPE,
      name: '',
      desc: '',
      fields: [],
      fieldCount: 0,
    });
  };

  // 删除库：二次确认后连同库下表一并删除
  const handleDeleteDb = (db, count) => {
    if (!window.confirm(`确认删除库「${db}」？其下 ${count} 张表将被一并删除`)) return;
    onDeleteDatabase(db);
    toast.success(`库「${db}」已删除`);
  };

  // 重命名确认：类型或库改名后，库登记与该层级下所有表同步更新
  const handleRenameConfirm = (value) => {
    if (!renameTarget) return { ok: false, msg: '无重命名目标' };
    const { kind, name } = renameTarget;
    const newName = value.trim();
    const res =
      kind === 'type' ? onRenameDbType(name, newName) : onRenameDatabase(name, newName);
    if (res.ok) {
      toast.success(
        kind === 'type'
          ? `数据库类型已重命名为「${newName}」，其下所有库与表已同步更新`
          : `业务库已重命名为「${newName}」，库下所有表已同步更新`
      );
      // 改名后自动展开新名称对应的分组
      if (kind === 'type') {
        setExpandedTypes((prev) => new Set([...prev, newName]));
      } else {
        setExpandedDbs((prev) => new Set([...prev, newName]));
      }
    } else {
      toast.error(res.msg);
    }
    return res;
  };

  // 保存表：无 id 为新增（校验同库同名），有 id 为编辑更新
  const handleSaveTable = (updated) => {
    if (!updated.id) {
      const dup = tables.some(
        (t) => t.db === updated.db && t.name.toLowerCase() === updated.name.trim().toLowerCase()
      );
      if (dup) {
        toast.error(`库「${updated.db}」下已存在同名表「${updated.name}」，请换一个表名`);
        return;
      }
      const { id, ...newTable } = updated;
      onAddTable(newTable);
      toast.success(`表「${newTable.name}」已添加到「${newTable.dbType} / ${newTable.db}」`);
    } else {
      onEditTable(updated);
      toast.success(`表「${updated.name}」已更新，共 ${updated.fieldCount} 个字段`);
    }
    setEditingTable(null);
  };

  const handleDeleteTable = (id) => {
    onDeleteTable(id);
    toast.success('已删除该表，Schema 已同步更新');
  };

  // 新增库输入行的通用按键处理：Enter 确认，Esc 取消
  const dbInputKeyDown = (e) => {
    if (e.key === 'Enter') submitNewDb();
    if (e.key === 'Escape') {
      setAddingDb(false);
      setNewDbName('');
      setNewDbType('');
    }
  };

  return (
    <aside style={{ width }} className="shrink-0 bg-[#0d1117] border-r border-[#1f2733] flex flex-col">
      <div className="p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Database size={16} className="text-cyan-400" />
          <span className="text-sm text-gray-200 font-medium">Schema</span>
          <span className="text-xs text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded">
            {typeGroups.length} 类型 · {dbCount} 库 · {tables.length} 表 · {totalFields} 字段
          </span>
        </div>

        <button onClick={() => setUploadOpen(true)}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-[#131a24] border border-[#1f2733] text-xs text-gray-400 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors"
        >
          <Upload size={13} className="text-cyan-400 shrink-0" />
          <span className="flex-1 text-left">上传 DDL 文件，追加添加表</span>
          <span className="text-[10px] text-cyan-400/80">添加</span>
        </button>

        {/* 从数据库拉取：选择数据源 → 业务库 → 表，冷表预览 DDL 后按需接入热表 */}
        <button onClick={onOpenFetch}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-[#131a24] border border-[#1f2733] text-xs text-gray-400 hover:border-amber-500/50 hover:text-amber-300 transition-colors"
        >
          <CloudDownload size={13} className="text-amber-400 shrink-0" />
          <span className="flex-1 text-left">从数据库拉取表结构，按需接入热表</span>
          <span className="text-[10px] text-amber-400/80">拉取</span>
        </button>

        <div className="flex items-center gap-2">
          <button onClick={() => setAddingDb((v) => !v)}
            title="新增业务库（可指定数据库类型）"
            className="flex items-center gap-1 px-2 py-2 rounded-lg bg-[#131a24] border border-[#1f2733] text-xs text-gray-400 hover:border-purple-500/50 hover:text-purple-300 transition-colors shrink-0"
          >
            <FolderPlus size={13} className="text-purple-400" /> 新增库
          </button>
          <div className="relative flex-1">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-600" />
            <Input value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索表名或注释..."
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 pl-8 text-xs"
            />
          </div>
          <button onClick={onRefresh}
            title="重新加载 Schema"
            className="p-2 rounded-lg bg-[#131a24] border border-[#1f2733] text-gray-500 hover:text-cyan-400 hover:border-cyan-500/50 transition-colors shrink-0"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* 新增库输入行：先填数据库类型（可留空），再填库名；Enter 确认，Esc 取消 */}
        {addingDb && (
          <div className="flex items-center gap-1.5">
            <Input value={newDbType}
              onChange={(e) => setNewDbType(e.target.value)}
              onKeyDown={dbInputKeyDown}
              placeholder="类型，如：Doris"
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-8 text-xs font-mono w-24 shrink-0"
            />
            <Input autoFocus value={newDbName}
              onChange={(e) => setNewDbName(e.target.value)}
              onKeyDown={dbInputKeyDown}
              placeholder="输入新库名，如：bi_ads"
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-8 text-xs font-mono flex-1 min-w-0"
            />
            <button onClick={submitNewDb}
              title="确认新增库"
              className="p-1.5 rounded-md text-green-400 hover:bg-green-500/10 transition-colors shrink-0"
            >
              <Check size={14} />
            </button>
            <button onClick={() => {
              setAddingDb(false);
              setNewDbName('');
              setNewDbType('');
            }}
              title="取消"
              className="p-1.5 rounded-md text-gray-500 hover:bg-[#1a2332] transition-colors shrink-0"
            >
              <X size={14} />
            </button>
          </div>
        )}

        <div className="flex gap-4 text-xs text-gray-400">
          <button className="hover:text-cyan-400 transition-colors"
            onClick={() => {
              setExpandedTypes(new Set(typeGroups.map((g) => g.type)));
              setExpandedDbs(new Set(typeGroups.flatMap((g) => g.dbs.map((d) => d.db))));
              setExpandedIds(new Set(tables.map((t) => t.id)));
            }}
          >
            全部展开
          </button>
          <button className="hover:text-cyan-400 transition-colors"
            onClick={() => {
              setExpandedTypes(new Set());
              setExpandedDbs(new Set());
              setExpandedIds(new Set());
            }}
          >
            全部折叠
          </button>
        </div>
        <p className="text-[10px] text-gray-600 leading-relaxed">
          提示：每个数据库类型分组支持「+ 新增库」，每个业务库展开后可「添加表」，也可重命名 / 删除对应层级。
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-2">
        {loading ? (
          <p className="text-xs text-gray-500 text-center py-8">正在加载 Schema...</p>
        ) : typeGroups.length === 0 ? (
          <p className="text-xs text-gray-600 text-center py-8">未找到匹配的表</p>
        ) : (
          typeGroups.map((g) => (
            <TypeGroupItem key={g.type}
              type={g.type}
              dbs={g.dbs}
              expanded={expandedTypes.has(g.type)}
              onToggle={() => toggleType(g.type)}
              onEditType={() => setRenameTarget({ kind: 'type', name: g.type })}
              onAddDb={addDbAtType}
              onAddTable={handleAddTable}
              onEditDb={(db) => setRenameTarget({ kind: 'db', name: db })}
              dbExpandedIds={expandedDbs}
              onToggleDb={toggleDb}
              onDeleteDb={handleDeleteDb}
              tableExpandedIds={expandedIds}
              onToggleTable={toggle}
              onEditTable={setEditingTable}
              onDeleteTable={handleDeleteTable}
            />
          ))
        )}
      </div>

      <DdlUploadDialog open={uploadOpen} onOpenChange={setUploadOpen} onApply={onUpload} onClear={onClearDdl} />
      <TableEditDialog open={editingTable !== null}
        onOpenChange={(v) => !v && setEditingTable(null)}
        table={editingTable}
        onSave={handleSaveTable}
      />
      {/* 类型 / 库两级重命名弹窗 */}
      <RenameDialog
        open={renameTarget !== null}
        onOpenChange={(v) => !v && setRenameTarget(null)}
        kind={renameTarget?.kind}
        originalName={renameTarget?.name}
        onConfirm={handleRenameConfirm}
      />
    </aside>
  );
};

export default SchemaPanel;
