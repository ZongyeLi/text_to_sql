import { useState } from 'react';
import { ChevronRight, HardDrive, PencilLine, Plus, Check, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import DbGroupItem from './DbGroupItem';

// 数据库类型分组（最外层）：如 Doris / MySQL
// 展开后显示该类型下的所有业务库；头部提供「新增库」与重命名类型入口，库内再按表展示
const TypeGroupItem = ({
  type, dbs, expanded, onToggle, onEditType, onAddDb, onAddTable,
  dbExpandedIds, onToggleDb, onDeleteDb, onEditDb,
  tableExpandedIds, onToggleTable, onEditTable, onDeleteTable,
}) => {
  const tableCount = dbs.reduce((s, g) => s + g.tables.length, 0);
  // 该类型下的新增库输入行状态
  const [adding, setAdding] = useState(false);
  const [newDb, setNewDb] = useState('');

  // 提交新增库：成功后清空输入；展开与提示逻辑由父级 onAddDb 处理
  const submitNewDb = () => {
    const name = newDb.trim();
    if (!name) return;
    const res = onAddDb?.(name, type);
    if (res?.ok) {
      setNewDb('');
      setAdding(false);
    }
  };

  // 新增库输入行按键：Enter 确认，Esc 取消
  const inputKeyDown = (e) => {
    if (e.key === 'Enter') submitNewDb();
    if (e.key === 'Escape') {
      setAdding(false);
      setNewDb('');
    }
  };

  // 点击「新增库」按钮：若当前折叠则先展开再显示输入行
  const openAdding = () => {
    setAdding(true);
    if (!expanded) onToggle();
  };

  return (
    <div className="rounded-lg border border-[#1f2733] overflow-hidden bg-[#0a0e14]">
      {/* 类型头部：点击展开 / 折叠该类型下的业务库列表 */}
      <div
        onClick={onToggle}
        className="w-full flex items-center gap-2 px-3 py-2 bg-[#10161f] hover:bg-[#1a2332] transition-colors cursor-pointer"
      >
        <ChevronRight size={14} className={`text-gray-500 transition-transform shrink-0 ${expanded ? 'rotate-90' : ''}`} />
        <HardDrive size={13} className="text-amber-400 shrink-0" />
        <span className="text-xs text-gray-200 font-medium flex-1 min-w-0 truncate">{type}</span>
        <span className="text-[10px] text-amber-300 bg-amber-500/10 border border-amber-500/30 px-1.5 rounded shrink-0">
          {dbs.length} 库 · {tableCount} 表
        </span>
        <button
          onClick={(e) => { e.stopPropagation(); openAdding(); }}
          title={`在类型「${type}」下新增业务库`}
          className="p-1 rounded-md text-gray-600 hover:text-purple-400 hover:bg-[#131a24] transition-colors shrink-0"
        >
          <Plus size={12} />
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onEditType?.(type); }}
          title="重命名此数据库类型（该类型下所有库与表同步更新）"
          className="p-1 rounded-md text-gray-600 hover:text-cyan-400 hover:bg-[#131a24] transition-colors shrink-0"
        >
          <PencilLine size={12} />
        </button>
      </div>
      {expanded && (
        <div className="p-2 space-y-1.5">
          {/* 该类型下的新增库输入行：库名回车确认 / Esc 取消 */}
          {adding && (
            <div className="flex items-center gap-1.5 px-1 py-1">
              <span className="text-[10px] text-amber-300 bg-amber-500/10 border border-amber-500/30 px-1.5 rounded shrink-0">{type}</span>
              <Input
                autoFocus
                value={newDb}
                onChange={(e) => setNewDb(e.target.value)}
                onKeyDown={inputKeyDown}
                placeholder="输入新库名，如：bi_ads"
                className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-7 text-xs font-mono flex-1 min-w-0"
              />
              <button onClick={submitNewDb} title="确认新增库"
                className="p-1.5 rounded-md text-green-400 hover:bg-green-500/10 transition-colors shrink-0">
                <Check size={13} />
              </button>
              <button onClick={() => { setAdding(false); setNewDb(''); }} title="取消"
                className="p-1.5 rounded-md text-gray-500 hover:bg-[#1a2332] transition-colors shrink-0">
                <X size={13} />
              </button>
            </div>
          )}
          {dbs.map((g) => (
            <DbGroupItem
              key={g.db}
              db={g.db}
              tables={g.tables}
              expanded={dbExpandedIds.has(g.db)}
              onToggle={() => onToggleDb(g.db)}
              onEditDb={onEditDb}
              onAddTable={(db) => onAddTable?.(db, type)}
              onDeleteDb={() => onDeleteDb(g.db, g.tables.length)}
              tableExpandedIds={tableExpandedIds}
              onToggleTable={onToggleTable}
              onEditTable={onEditTable}
              onDeleteTable={onDeleteTable}
            />
          ))}
          {dbs.length === 0 && !adding && (
            <p className="text-[11px] text-gray-600 text-center py-3">该类型下暂无业务库，可点击上方 + 新增库</p>
          )}
        </div>
      )}
    </div>
  );
};

export default TypeGroupItem;
