import { Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';

// 编辑弹窗中的单行字段：字段名 / 类型 / 字段备注，右侧提供删除按钮
const FieldRow = ({ field, index, onChange, onRemove }) => (
  <div className="flex items-center gap-1.5">
    <Input
      value={field.name}
      onChange={(e) => onChange(index, 'name', e.target.value)}
      placeholder="字段名"
      className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-8 text-xs w-32 shrink-0 font-mono"
    />
    <Input
      value={field.type}
      onChange={(e) => onChange(index, 'type', e.target.value)}
      placeholder="类型"
      className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-8 text-xs w-32 shrink-0 font-mono"
    />
    <Input
      value={field.comment}
      onChange={(e) => onChange(index, 'comment', e.target.value)}
      placeholder="字段备注（可留空）"
      className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-8 text-xs flex-1 min-w-0"
    />
    <button
      onClick={() => onRemove(index)}
      title="删除此字段"
      className="p-1.5 rounded-md text-gray-600 hover:text-red-400 hover:bg-[#1a2332] transition-colors shrink-0"
    >
      <Trash2 size={13} />
    </button>
  </div>
);

export default FieldRow;
