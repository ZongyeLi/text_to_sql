import { useState } from 'react';
import { Plug, Plus, ScrollText, DatabaseZap, Activity, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import DatasourceRow from './DatasourceRow';
import DatasourceFormDialog from './DatasourceFormDialog';
import UpdateLogsDialog from './UpdateLogsDialog';

// 数据源管理页：列表 + 新建/编辑/测试/启停/删除 + 更新日志入口
// 数据按当前用户隔离；删除数据源前会联动取消接入其下热表
const DatasourcePanel = ({ datasources, logs, hotCountByDs, onAdd, onUpdate, onRemove, onToggle, onTest, onClearLogs }) => {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [testingId, setTestingId] = useState(null);
  const [logsOpen, setLogsOpen] = useState(false);

  const activeCount = datasources.filter((d) => d.status === 'active').length;
  const hotTotal = Object.values(hotCountByDs || {}).reduce((s, n) => s + n, 0);

  const handleTest = async (id) => {
    setTestingId(id);
    const res = await onTest(id);
    res.ok ? toast.success(`连接成功：${datasources.find((d) => d.id === id)?.name || ''}`) : toast.error(`连接失败：${res.msg}`);
    setTestingId(null);
  };

  const handleRemove = (ds) => {
    const count = hotCountByDs?.[ds.id] || 0;
    if (!window.confirm(`确认删除数据源「${ds.name}」？其下 ${count} 张已接入热表将被一并取消接入`)) return;
    onRemove(ds.id);
    toast.success(`数据源「${ds.name}」已删除`);
  };

  const handleSave = async (draft) => {
    if (editing) {
      const res = await onUpdate(editing.id, draft);
      if (!res?.ok) { toast.error(res?.msg || '更新失败'); return; }
      toast.success('数据源已更新');
      return;
    }
    const res = await onAdd(draft);
    if (!res.ok) { toast.error(res.msg); return; }
    toast.success(`数据源「${draft.name}」已创建`);
  };

  const stats = [
    { icon: DatabaseZap, label: '数据源总数', value: datasources.length, color: 'text-cyan-400' },
    { icon: CheckCircle2, label: '可用数据源', value: activeCount, color: 'text-green-400' },
    { icon: Activity, label: '已接入热表', value: hotTotal, color: 'text-purple-400' },
  ];

  return (
    <main className="flex-1 overflow-y-auto bg-[#0a0e14]">
      <div className="max-w-3xl mx-auto p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center">
            <Plug size={17} className="text-cyan-400" />
          </div>
          <div className="flex-1">
            <h2 className="text-white text-base font-semibold">数据源管理</h2>
            <p className="text-[11px] text-gray-500">配置只读连接，按需拉取表结构；只有接入的热表才进入助手检索库</p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setLogsOpen(true)}
            className="text-gray-400 hover:text-cyan-300 hover:bg-cyan-500/10 border border-[#1f2733] text-xs">
            <ScrollText size={13} className="mr-1.5" /> 更新日志
          </Button>
          <Button size="sm" onClick={() => { setEditing(null); setFormOpen(true); }}
            className="bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40 text-xs">
            <Plus size={14} className="mr-1" /> 新建数据源
          </Button>
        </div>

        <div className="grid grid-cols-3 gap-4">
          {stats.map(({ icon: Icon, label, value, color }) => (
            <div key={label} className="rounded-xl bg-[#0d1117] border border-[#1f2733] p-4">
              <Icon size={16} className={`${color} mb-2`} />
              <p className="text-2xl text-white font-semibold">{value}</p>
              <p className="text-[11px] text-gray-500 mt-0.5">{label}</p>
            </div>
          ))}
        </div>

        <div className="rounded-xl bg-[#0d1117] border border-[#1f2733] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1f2733] text-sm text-gray-200 font-medium">数据源列表</div>
          {datasources.length === 0 ? (
            <p className="text-xs text-gray-600 text-center py-10">还没有数据源，点击右上角「新建数据源」开始</p>
          ) : (
            <div className="divide-y divide-[#1f2733]">
              {datasources.map((ds) => (
                <DatasourceRow
                  key={ds.id}
                  ds={ds}
                  hotCount={hotCountByDs?.[ds.id] || 0}
                  testing={testingId === ds.id}
                  onTest={handleTest}
                  onEdit={(d) => { setEditing(d); setFormOpen(true); }}
                  onToggle={(id) => { onToggle(id); toast.success('数据源状态已切换'); }}
                  onDelete={handleRemove}
                />
              ))}
            </div>
          )}
        </div>
        <p className="text-[11px] text-gray-600">
          提示：建议使用仅授元数据读取权限的只读账号；禁用数据源后，其下热表的自动探测将跳过；删除数据源会联动取消接入其下热表。
        </p>
      </div>

      <DatasourceFormDialog open={formOpen} onOpenChange={setFormOpen} initial={editing} onSave={handleSave} />
      <UpdateLogsDialog open={logsOpen} onOpenChange={setLogsOpen} logs={logs} onClear={onClearLogs} />
    </main>
  );
};

export default DatasourcePanel;
