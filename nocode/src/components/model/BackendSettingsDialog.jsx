import { useState, useEffect } from 'react';
import { Plug, KeyRound, Globe, Box, Zap, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { testModelConnection } from '@/services/sqlGenerator';
import ApiPresetRow from './ApiPresetRow';

// 配置自建模型后台：API 地址 / API Key / 模型名称，支持一键测试连通性
const BackendSettingsDialog = ({ open, onOpenChange, model, onSave }) => {
  const [endpoint, setEndpoint] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [remoteName, setRemoteName] = useState('');
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (model && open) {
      setEndpoint(model.endpoint || '');
      setApiKey(model.apiKey || '');
      setRemoteName(model.remoteName || '');
    }
  }, [model, open]);

  // 点击服务商预设：自动填入 API 地址与示例模型名（Key 仍需用户自己填写）
  const handlePickPreset = (p) => {
    setEndpoint(p.endpoint);
    setRemoteName(p.modelName);
  };

  // 一键测试：向后台发送极短请求验证连通性
  const handleTest = async () => {
    if (!endpoint.trim()) {
      toast.error('请先填写 API 地址');
      return;
    }
    setTesting(true);
    const res = await testModelConnection({
      endpoint: endpoint.trim(),
      apiKey: apiKey.trim(),
      remoteName: remoteName.trim() || model?.name,
    });
    res.ok ? toast.success(res.msg) : toast.error(`连接失败：${res.msg}`);
    setTesting(false);
  };

  const handleSave = () => {
    if (!endpoint.trim()) {
      toast.error('请填写 API 地址');
      return;
    }
    onSave(model.id, { endpoint: endpoint.trim(), apiKey: apiKey.trim(), remoteName: remoteName.trim() || model.name });
    toast.success(`已连接模型后台：${remoteName.trim() || model.name}`);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#0d1117] border-[#1f2733] text-gray-200 max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-white">
            <Plug size={16} className="text-cyan-400" /> 连接模型后台
          </DialogTitle>
          <DialogDescription className="text-gray-500 text-xs">
            为「{model?.name}」配置你自己的模型服务地址（OpenAI 兼容格式），保存后即可用该后台生成 SQL。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <ApiPresetRow onPick={handlePickPreset} />
          <div className="space-y-1.5">
            <label className="text-xs text-gray-400 flex items-center gap-1.5"><Globe size={12} /> API 地址</label>
            <Input value={endpoint} onChange={(e) => setEndpoint(e.target.value)}
              placeholder="https://your-server.com/v1/chat/completions"
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 font-mono text-xs" />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-gray-400 flex items-center gap-1.5"><KeyRound size={12} /> API Key（可选）</label>
            <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-..."
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 font-mono text-xs" />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-gray-400 flex items-center gap-1.5"><Box size={12} /> 模型名称</label>
            <Input value={remoteName} onChange={(e) => setRemoteName(e.target.value)}
              placeholder="例如：my-text2sql-13b"
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 font-mono text-xs" />
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-200" onClick={() => onOpenChange(false)}>取消</Button>
          <Button variant="ghost" size="sm" disabled={testing}
            className="text-amber-300 hover:text-amber-200 hover:bg-amber-500/10 border border-amber-500/30"
            onClick={handleTest}>
            {testing ? <Loader2 size={13} className="mr-1 animate-spin" /> : <Zap size={13} className="mr-1" />}
            {testing ? '测试中...' : '测试连接'}
          </Button>
          <Button size="sm" className="bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40" onClick={handleSave}>
            保存并连接
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default BackendSettingsDialog;
