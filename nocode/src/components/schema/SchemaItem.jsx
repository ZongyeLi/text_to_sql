import { useState } from 'react';
import { ChevronRight, FileCode2, Copy, Check, PencilLine, Trash2 } from 'lucide-react';

// 单个表的折叠项：点击展开显示字段列表
// 表名旁提供复制 / 编辑 / 删除三个操作，均不触发展开/折叠
const SchemaItem = ({ table, expanded, onToggle, onEdit, onDelete }) => {
  const [copied, setCopied] = useState(false);

  // 复制表名：阻止冒泡，避免点击复制时把表格展开/折叠
  const handleCopy = (e) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(table.name);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  // 通用操作按钮：用 span role=button 避免在 button 内嵌套 button
  const ActionIcon = ({ title, onClick, className, children }) => (
    <span
      role="button"
      tabIndex={0}
      title={title}
      onClick={onClick}
      onKeyDown={(e) => e.key === 'Enter' && onClick(e)}
      className={`shrink-0 p-0.5 rounded transition-colors cursor-pointer text-gray-600 hover:bg-[#1a2332] ${className}`}
    >
      {children}
    </span>
  );

  return (
    <div className="rounded-lg bg-[#131a24] border border-[#1f2733] overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-start gap-2 px-3 py-2.5 text-left hover:bg-[#1a2332] transition-colors"
      >
        <ChevronRight
          size={14}
          className={`text-gray-500 transition-transform shrink-0 mt-1 ${expanded ? 'rotate-90' : ''}`}
        />
        <span className="text-[10px] font-mono text-purple-400 bg-purple-500/10 border border-purple-500/30 px-1 rounded shrink-0 mt-0.5">{table.db}</span>
        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-1.5">
            <span className="text-xs text-gray-200 font-mono break-all leading-snug">{table.name}</span>
            <ActionIcon
              title="编辑表：修改字段与字段备注"
              onClick={(e) => { e.stopPropagation(); onEdit(table); }}
              className="hover:text-cyan-400"
            >
              <PencilLine size={12} />
            </ActionIcon>
            <ActionIcon
              title="删除此表"
              onClick={(e) => { e.stopPropagation(); onDelete(table.id); }}
              className="hover:text-red-400"
            >
              <Trash2 size={12} />
            </ActionIcon>
            <ActionIcon
              title="复制表名"
              onClick={handleCopy}
              className="hover:text-cyan-400"
            >
              {copied ? <Check size={12} className="text-green-400" /> : <Copy size={12} />}
            </ActionIcon>
          </div>
          {table.desc && (
            <p className="text-[10px] text-gray-500 break-all mt-0.5 leading-snug">{table.desc}</p>
          )}
        </div>
        <span className="text-[10px] text-cyan-500/70 shrink-0 mt-0.5">{table.fieldCount} 字段</span>
      </button>
      {expanded && (
        <div className="border-t border-[#1f2733] px-3 py-2 space-y-1.5">
          {table.fields.map((f) => (
            <div key={f} className="flex items-start gap-2 text-xs text-gray-400 font-mono">
              <FileCode2 size={11} className="text-cyan-500/60 mt-0.5 shrink-0" />
              <span className="break-all">{f}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default SchemaItem;
