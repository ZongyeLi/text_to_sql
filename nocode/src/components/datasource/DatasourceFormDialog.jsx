import { useEffect, useState } from 'react';
import { Plug, Zap, Loader2, Info } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { testConnection, defaultPort } from '@/services/datasourceService';

const DB_TYPES = [
  { id: 'doris', label: 'Doris' },
  { id: 'mysql', label: 'MySQL' },
  { id: 'postgresql', label: 'PostgreSQL' },
];
const ENV_TYPES = [
  { id: 'dev', label: '开发' },
  { id: 'test', label: '测试' },
  { id: 'prod', label: '生产' },
];

const emptyDraft = {
  name: '', dbType: 'doris', env: 'dev', host: '', port: '',
  defaultDatabase: '', username: '', password: '',
};

// 数据源新建 / 编辑表单：测试失败也可保存（状态标 error），编辑时密码留空 = 不修改
// 连接信息（含库账号密码）保存在服务端；元数据拉取与只读执行由后端直连业务库完成
const DatasourceFormDialog = ({ open, onOpenChange, initial, onSave }) => {
  const [draft, setDraft] = useState(emptyDraft);
  const [testing, setTesting] = useState(false);

  // 打开弹窗时回填：编辑模式回显已有配置（密码留空表示不修改），新建模式清空
  useEffect(() => {
    if (open) {
      setDraft(initial ? { ...initial, password: '' } : { ...emptyDraft });
    }
  }, [open, initial]);

  const set = (key, value) => setDraft((d) => ({ ...d, [key]: value }));

  // 测试连接：由后端真实连接业务库执行 SELECT 1；未保存的数据源需先保存
  const handleTest = async () => {
    if (!initial?.id) {
      toast.error('请先保存数据源，再进行连接测试');
      return;
    }
    setTesting(true);
    const res = await testConnection({ id: initial.id });
    if (res.ok) toast.success(res.msg);
    else toast.error(`连接失败：${res.msg}`);
    setTesting(false);
  };

  // 保存：名称必填
  const handleSave = () => {
    if (!draft.name.trim()) {
      toast.error('请填写数据源名称');
      return;
    }
    onSave({
      ...draft,
      name: draft.name.trim(),
      host: draft.host.trim(),
      port: Number(draft.port) || defaultPort(draft.dbType),
      defaultDatabase: draft.defaultDatabase.trim(),
      username: draft.username.trim(),
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#0d1117] border-[#1f2733] text-gray-200 max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-white">
            <Plug size={15} className="text-cyan-400" /> {initial ? '编辑数据源' : '新建数据源'}
          </DialogTitle>
          <DialogDescription className="text-gray-500 text-xs">
            连接信息由后端统一保管并直连业务库拉取元数据、执行只读查询；强烈建议使用只读账号。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-1">
          {/* 第一行：名称 + 库类型 + 环境 */}
          <div className="flex gap-2">
            <Input value={draft.name} onChange={(e) => set('name', e.target.value)} placeholder="数据源名称，如：生产 Doris"
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 text-xs flex-1" />
            <Select value={draft.dbType} onValueChange={(v) => set('dbType', v)}>
              <SelectTrigger className="bg-[#131a24] border-[#1f2733] text-gray-200 h-9 text-xs w-32 shrink-0"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-[#0d1117] border-[#1f2733] text-gray-300">
                {DB_TYPES.map((t) => <SelectItem key={t.id} value={t.id} className="text-xs">{t.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={draft.env} onValueChange={(v) => set('env', v)}>
              <SelectTrigger className="bg-[#131a24] border-[#1f2733] text-gray-200 h-9 text-xs w-24 shrink-0"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-[#0d1117] border-[#1f2733] text-gray-300">
                {ENV_TYPES.map((t) => <SelectItem key={t.id} value={t.id} className="text-xs">{t.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {/* 第二行：Host + 端口 */}
          <div className="flex gap-2">
            <Input value={draft.host} onChange={(e) => set('host', e.target.value)} placeholder="Host，如：db.internal 或 10.0.0.10"
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 text-xs font-mono flex-1" />
            <Input value={draft.port} onChange={(e) => set('port', e.target.value)} placeholder={`端口（默认 ${defaultPort(draft.dbType)}）`}
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 text-xs font-mono w-44 shrink-0" />
          </div>
          <Input value={draft.defaultDatabase} onChange={(e) => set('defaultDatabase', e.target.value)} placeholder="默认业务库（可选）"
            className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 text-xs font-mono" />
          {/* 账号密码：保存在服务端，编辑时密码留空 = 不修改 */}
          <div className="flex gap-2">
            <Input value={draft.username} onChange={(e) => set('username', e.target.value)} placeholder="只读账号"
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 text-xs flex-1" />
            <Input type="password" value={draft.password} onChange={(e) => set('password', e.target.value)}
              placeholder={initial ? '密码（留空 = 不修改）' : '密码'}
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 text-xs flex-1" />
          </div>
          <p className="text-[10px] text-gray-600 flex items-center gap-1">
            <Info size={10} /> 密码仅写入服务端，任何接口都不会回传明文；元数据接口与执行通道由后端内置
          </p>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-200" onClick={() => onOpenChange(false)}>取消</Button>
          <Button variant="ghost" size="sm" disabled={testing}
            className="text-amber-300 hover:text-amber-200 hover:bg-amber-500/10 border border-amber-500/30" onClick={handleTest}>
            {testing ? <Loader2 size={13} className="mr-1 animate-spin" /> : <Zap size={13} className="mr-1" />}
            {testing ? '测试中...' : '测试连接'}
          </Button>
          <Button size="sm" className="bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40" onClick={handleSave}>
            保存
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default DatasourceFormDialog;
