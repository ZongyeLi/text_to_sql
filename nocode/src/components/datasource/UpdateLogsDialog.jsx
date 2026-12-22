import { ScrollText, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

// 更新日志弹窗：展示 activate / manual / auto 三类触发的比对结果（审计）
const resultBadge = (result) => {
  if (result === 'updated') return <span className="text-[10px] text-green-300 bg-green-500/10 border border-green-500/30 px-1.5 rounded shrink-0">有变化</span>;
  if (result === 'failed') return <span className="text-[10px] text-red-300 bg-red-500/10 border border-red-500/30 px-1.5 rounded shrink-0">失败</span>;
  return <span className="text-[10px] text-gray-400 bg-[#131a24] border border-[#1f2733] px-1.5 rounded shrink-0">未变化</span>;
};

const triggerLabel = { activate: '接入', manual: '手动刷新', auto: '自动探测' };

const UpdateLogsDialog = ({ open, onOpenChange, logs, onClear }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="bg-[#0d1117] border-[#1f2733] text-gray-200 max-w-xl">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-white">
          <ScrollText size={15} className="text-cyan-400" /> 表结构更新日志
        </DialogTitle>
        <DialogDescription className="text-gray-500 text-xs">
          记录每次接入 / 刷新 / 自动探测的哈希比对结果；失败不覆盖旧 DDL，可重试。
        </DialogDescription>
      </DialogHeader>
      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={onClear} className="text-gray-500 hover:text-red-400 h-7 text-xs">
          <Trash2 size={12} className="mr-1" /> 清空日志
        </Button>
      </div>
      <div className="max-h-80 overflow-y-auto divide-y divide-[#1f2733] rounded-lg border border-[#1f2733]">
        {logs.length === 0 ? (
          <p className="text-xs text-gray-600 text-center py-8">暂无更新记录</p>
        ) : (
          logs.map((l) => (
            <div key={l.id} className="px-3 py-2.5 space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-200 font-mono truncate flex-1">{l.table}</span>
                <span className="text-[10px] text-purple-300 bg-purple-500/10 border border-purple-500/30 px-1.5 rounded shrink-0">{triggerLabel[l.trigger_type] || l.trigger_type}</span>
                {resultBadge(l.result)}
              </div>
              <p className="text-[10px] text-gray-600">
                {new Date(l.created_at).toLocaleString('zh-CN')}
                {l.result === 'failed' && l.error_msg ? ` · ${l.error_msg}` : ''}
                {l.result === 'updated' && l.old_hash ? ' · 哈希已变更' : ''}
              </p>
            </div>
          ))
        )}
      </div>
    </DialogContent>
  </Dialog>
);

export default UpdateLogsDialog;
