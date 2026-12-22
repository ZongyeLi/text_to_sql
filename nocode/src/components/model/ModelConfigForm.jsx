import { useEffect, useState } from 'react';
import { Cpu, Tag, Globe, KeyRound, Box, Zap, Loader2, Save, PencilLine, BookOpen, Info } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { providerPresets } from '@/data/modelData';
import { testModelConnection } from '@/services/sqlGenerator';
import ProviderSelect from './ProviderSelect';

const ModelConfigForm = ({ model, onSave, onCancel, isEditing = false }) => {
 const [draft, setDraft] = useState(model);
 const [testing, setTesting] = useState(false);

 useEffect(() => { setDraft(model); }, [model]);

 const set = (key, value) => setDraft((d) => ({ ...d, [key]: value }));

 const currentPreset = providerPresets.find((p) => p.id === draft.provider);

 const handleProviderChange = (pid) => {
 const preset = providerPresets.find((p) => p.id === pid);
 setDraft((d) => ({
 ...d,
 provider: pid,
 endpoint: preset?.endpoint || '',
 remoteName: preset?.modelName || '',
 name:
 !d.name || providerPresets.some((p) => p.label === d.name)
 ? preset?.label || d.name : d.name,
 }));
 };

 const handleTest = async () => {
 if (!draft.endpoint.trim()) { toast.error('请先填写 API 地址'); return; }
 setTesting(true);
 // 已保存的模型走服务端定向测试；未保存的新模型用表单当前内容做即席测试
 const res = await testModelConnection(
 model.id
 ? { id: model.id }
 : {
 endpoint: draft.endpoint.trim(),
 apiKey: draft.apiKey.trim(),
 remoteName: draft.remoteName.trim() || draft.name,
 }
 );
 res.ok ? toast.success(res.msg) : toast.error(`连接失败：${res.msg}`);
 setTesting(false);
 };

 const handleSave = async () => {
 if (!draft.name.trim()) { toast.error('请填写自定义名称'); return; }
 if (!draft.endpoint.trim()) { toast.error('请填写 API 地址'); return; }
 const res = await onSave({
 ...draft,
 name: draft.name.trim(),
 endpoint: draft.endpoint.trim(),
 apiKey: draft.apiKey.trim(),
 remoteName: draft.remoteName.trim(),
 connected: true,
 });
 if (res?.ok) {
 isEditing ? toast.success(`模型「${draft.name.trim()}」已更新`)
 : toast.success(`模型「${draft.name.trim()}」已保存并设为当前使用`);
 }
 };

 return (
 <div className="space-y-3.5 py-1">
 {isEditing && (
 <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/5 border border-amber-500/25">
 <PencilLine size={13} className="text-amber-400 shrink-0" />
 <span className="text-xs text-amber-300">编辑模式</span>
 <span className="text-xs text-gray-400 truncate">
 正在修改已有模型「{model.name || '未命名模型'}」，保存后立即生效 </span>
 </div>
 )}
 <div className="space-y-1.5">
 <label className="text-xs text-gray-400 flex items-center gap-1.5">
 <Cpu size={12} /> 模型类型（AI 厂商，支持搜索）
 </label>
 <ProviderSelect value={draft.provider} onChange={handleProviderChange} />
 {currentPreset && (currentPreset.docsUrl || currentPreset.note) && (
 <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
 {currentPreset.docsUrl && (
 <a href={currentPreset.docsUrl}
 target="_blank"
 rel="noreferrer"
 className="flex items-center gap-1 text-[11px] text-cyan-400 hover:text-cyan-300 transition-colors"
 >
 <BookOpen size={11} /> 获取 API Key / 查看文档 </a>
 )}
 {currentPreset.note && (
 <span className="flex items-center gap-1 text-[11px] text-amber-400/80">
 <Info size={11} /> {currentPreset.note}
 </span>
 )}
 </div>
 )}
 </div>
 <div className="space-y-1.5">
 <label className="text-xs text-gray-400 flex items-center gap-1.5"><Tag size={12} /> 自定义名称</label>
 <Input value={draft.name} onChange={(e) => set('name', e.target.value)}
 placeholder="例如：生产环境 DeepSeek / 我的 GPT-4o"
 className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 text-xs" />
 </div>
 <div className="space-y-1.5">
 <label className="text-xs text-gray-400 flex items-center gap-1.5"><Globe size={12} /> API 地址（已按厂商预填，可修改）</label>
 <Input value={draft.endpoint} onChange={(e) => set('endpoint', e.target.value)}
 placeholder="https://.../v1/chat/completions"
 className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 font-mono text-xs" />
 </div>
 <div className="space-y-1.5">
 <label className="text-xs text-gray-400 flex items-center gap-1.5"><KeyRound size={12} /> Secret / API Key</label>
 <Input type="password" value={draft.apiKey} onChange={(e) => set('apiKey', e.target.value)}
 placeholder={isEditing && model.hasKey ? '已保存在服务端，留空 = 不修改；输入新值可覆盖' : 'sk-...（本地 Ollama 等无需鉴权的服务可留空）'}
 className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 font-mono text-xs" />
 <p className="text-[10px] text-gray-600">密钥仅保存在服务端，浏览器不再持有；生成请求全部由后端代理发起</p>
 </div>
 <div className="space-y-1.5">
 <label className="text-xs text-gray-400 flex items-center gap-1.5"><Box size={12} /> 模型名称</label>
 <Input value={draft.remoteName} onChange={(e) => set('remoteName', e.target.value)}
 placeholder="例如：gpt-4o / deepseek-chat / glm-4"
 className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 font-mono text-xs" />
 </div>
 <div className="flex justify-end gap-2 pt-1">
 <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-200" onClick={onCancel}>返回列表</Button>
 <Button variant="ghost" size="sm" disabled={testing}
 className="text-amber-300 hover:text-amber-200 hover:bg-amber-500/10 border border-amber-500/30"
 onClick={handleTest}>
 {testing ? <Loader2 size={13} className="mr-1 animate-spin" /> : <Zap size={13} className="mr-1" />}
 {testing ? '测试中...' : '测试连接'}
 </Button>
 <Button size="sm" className="bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40" onClick={handleSave}>
 <Save size={13} className="mr-1" /> {isEditing ? '保存修改' : '保存模型'}
 </Button>
 </div>
 </div>
 );
};

export default ModelConfigForm;
