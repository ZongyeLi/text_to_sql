import { useEffect, useState } from 'react';
import { PencilLine } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

// 通用重命名弹窗：kind = 'type' 重命名数据库类型；kind = 'db' 重命名业务库
// 确认后由父级调用重命名逻辑（库登记与该层级下所有表同步更新），失败时父级负责 toast 提示
const RenameDialog = ({ open, onOpenChange, kind, originalName, onConfirm }) => {
  const [value, setValue] = useState('');

  // 打开弹窗时回填原名称
  useEffect(() => {
    if (open) setValue(originalName || '');
  }, [open, originalName]);

  const label = kind === 'type' ? '数据库类型' : '业务库';

  const handleConfirm = () => {
    if (!value.trim()) return;
    const res = onConfirm(value);
    if (res?.ok) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#0d1117] border-[#1f2733] text-gray-200 max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-white text-base">
            <PencilLine size={15} className="text-cyan-400" /> 重命名{label}
          </DialogTitle>
          <DialogDescription className="text-gray-500 text-xs">
            {kind === 'type'
              ? `将数据库类型「${originalName}」重命名，该类型下所有库与表的类型标识将同步更新。`
              : `将业务库「${originalName}」重命名，该库下所有表的所属库将同步更新。`}
          </DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleConfirm()}
          placeholder={`请输入新的${label}名称`}
          className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 text-xs font-mono"
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-200 h-8 text-xs" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            size="sm"
            disabled={!value.trim()}
            className="bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40 h-8 text-xs"
            onClick={handleConfirm}
          >
            确认重命名
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default RenameDialog;
