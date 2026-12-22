import { ChevronRight, Database, Trash2, Inbox, PencilLine, Plus } from 'lucide-react';
import SchemaItem from './SchemaItem';

// 单个业务库分组：库名 + 表数量 + 重命名 / 删除按钮；展开后展示该库下所有表
// 库内支持「添加表」：在该库下直接新建一张表
const DbGroupItem = ({
  db, tables, expanded, onToggle, onEditDb, onDeleteDb, onAddTable,
  tableExpandedIds, onToggleTable, onEditTable, onDeleteTable,
}) => (
  <div className="rounded-lg border border-[#1f2733] overflow-hidden bg-[#0d1117]">
    {/* 库头部：点击展开 / 折叠该库下的表列表 */}
    <div
      onClick={onToggle}
      className="w-full flex items-center gap-2 px-3 py-2 bg-[#10161f] hover:bg-[#1a2332] transition-colors cursor-pointer"
    >
      <ChevronRight size={14} className={`text-gray-500 transition-transform shrink-0 ${expanded ? 'rotate-90' : ''}`} />
      <Database size={13} className="text-purple-400 shrink-0" />
      <span className="text-xs text-gray-200 font-medium flex-1 min-w-0 truncate">{db}</span>
      <span className="text-[10px] text-purple-300 bg-purple-500/10 border border-purple-500/30 px-1.5 rounded shrink-0">
        {tables.length} 表
      </span>
      <button
        onClick={(e) => { e.stopPropagation(); onEditDb?.(db); }}
        title="重命名该业务库（库下所有表的所属库同步更新）"
        className="p-1 rounded-md text-gray-600 hover:text-cyan-400 hover:bg-[#131a24] transition-colors shrink-0"
      >
        <PencilLine size={12} />
      </button>
      <button
        onClick={(e) => { e.stopPropagation(); onDeleteDb(); }}
        title="删除该库（库下所有表将被一并删除）"
        className="p-1 rounded-md text-gray-600 hover:text-red-400 hover:bg-[#131a24] transition-colors shrink-0"
      >
        <Trash2 size={12} />
      </button>
    </div>
    {expanded && (
      <div className="p-2 space-y-1.5">
        {tables.length === 0 && (
          <p className="text-[11px] text-gray-600 text-center py-2 flex items-center justify-center gap-1">
            <Inbox size={12} /> 该库暂无表，可点击下方按钮添加
          </p>
        )}
        {tables.map((table) => (
          <SchemaItem
            key={table.id}
            table={table}
            expanded={tableExpandedIds.has(table.id)}
            onToggle={() => onToggleTable(table.id)}
            onEdit={onEditTable}
            onDelete={onDeleteTable}
          />
        ))}
        {/* 在该库下直接添加一张新表 */}
        <button
          onClick={(e) => { e.stopPropagation(); onAddTable?.(db); }}
          title={`在库「${db}」下新建一张表`}
          className="w-full flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg border border-dashed border-[#2a3546] text-[11px] text-gray-500 hover:text-cyan-300 hover:border-cyan-500/50 transition-colors"
        >
          <Plus size={12} /> 在此库添加表
        </button>
      </div>
    )}
  </div>
);

export default DbGroupItem;
