import { useEffect, useState } from 'react';
import { Plus, Trash2, Settings2, PencilLine, Share2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import ModelConfigForm from './ModelConfigForm';
import TokenUsageDialog from './TokenUsageDialog';

// 模型配置后台：管理模型（新增 / 编辑 / 删除），每个模型可【单独】开启共享
// 他人共享的模型只读展示（带发布者标签），共享状态与删除仅发布者可操作
const ModelBackendDialog = ({ open, onOpenChange, username, models, currentModelId, onSave, onDelete, onToggleShared }) => {
  const [editing, setEditing] = useState(null); // null = 列表视图；对象 = 编辑 / 新增表单

  // 每次打开弹窗都回到列表视图
  useEffect(() => { if (open) setEditing(null); }, [open]);

  // 新增：服务端生成 id，默认厂商为 ChatGPT (OpenAI)
  const startCreate = () =>
    setEditing({
      isNew: true,
      model: { isNew: true, provider: 'openai', name: '', endpoint: '', apiKey: '', remoteName: '', shared: false },
    });

  // 编辑已有模型：进入编辑模式，保留该模型全部已有配置
  const startEdit = (m) => setEditing({ isNew: false, model: { ...m } });

  // 删除模型（阻止冒泡，避免触发行点击进入编辑）
  const handleDelete = (e, id) => {
    e.stopPropagation();
    onDelete(id);
    if (editing?.model?.id === id) setEditing(null);
  };

  // 是否为本人创建的模型（他人共享的模型只读）
  const isOwnModel = (m) => !m.owner || m.owner === username;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#0d1117] border-[#1f2733] text-gray-200 max-w-2xl">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle className="flex items-center gap-2 text-white">
              <Settings2 size={16} className="text-cyan-400" /> 模型配置后台
            </DialogTitle>
            <TokenUsageDialog />
          </div>
          <DialogDescription className="text-gray-500 text-xs">
            {editing
              ? editing.isNew
                ? '正在新增模型：选择模型类型并填写连接要素，保存后自动设为当前使用模型。'
                : '正在编辑模型：可修改厂商类型、名称、API 地址 / Secret 等，保存后立即生效。'
              : '模型默认仅保存在你的账号下；每个模型可单独开启共享，开启后所有用户可见。'}
          </DialogDescription>
        </DialogHeader>

        {editing ? (
          <ModelConfigForm
            model={editing.model}
            isEditing={!editing.isNew}
            onCancel={() => setEditing(null)}
            onSave={(m) => onSave(m).then((res) => { if (res?.ok) setEditing(null); return res; })}
          />
        ) : (
          <div className="space-y-2 py-1">
            <Button size="sm" onClick={startCreate}
              className="bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40">
              <Plus size={14} className="mr-1" /> 新增模型
            </Button>
            <div className="max-h-64 overflow-y-auto divide-y divide-[#1f2733] rounded-lg border border-[#1f2733]">
              {models.map((m) => (
                <div key={m.id} onClick={() => startEdit(m)}
                  className="flex items-center gap-3 px-3 py-2.5 hover:bg-[#131a24] transition-colors cursor-pointer">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${m.connected ? 'bg-green-400' : 'bg-gray-600'}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-200 truncate">{m.name}</p>
                    <p className="text-[11px] text-gray-500 truncate">
                      {m.provider}{m.remoteName ? ` · ${m.remoteName}` : ''}
                    </p>
                  </div>
                  {currentModelId === m.id && (
                    <span className="text-[10px] text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 px-1.5 rounded shrink-0">使用中</span>
                  )}
                  {/* 他人共享的模型：只读展示发布者标签，不提供共享 / 删除操作 */}
                  {!isOwnModel(m) && (
                    <span className="text-[10px] text-purple-300 bg-purple-500/10 border border-purple-500/30 px-1.5 rounded shrink-0">
                      来自 {m.owner}
                    </span>
                  )}
                  {/* 单模型独立共享开关：开启后所有用户可见，关闭后仅自己可见 */}
                  {isOwnModel(m) && (
                    <button
                      onClick={(e) => { e.stopPropagation(); onToggleShared(m.id); }}
                      title={m.shared ? '已共享给所有用户，点击停止共享（仅自己可见）' : '点击将此模型单独共享给所有用户'}
                      className={`p-1.5 rounded-md transition-colors shrink-0 ${
                        m.shared
                          ? 'text-green-400 bg-green-500/10 hover:bg-green-500/20'
                          : 'text-gray-600 hover:text-green-400 hover:bg-[#1a2332]'
                      }`}
                    >
                      <Share2 size={14} />
                    </button>
                  )}
                  <button
                    onClick={(e) => { e.stopPropagation(); startEdit(m); }}
                    title="编辑此模型"
                    className="p-1.5 rounded-md text-gray-600 hover:text-cyan-400 hover:bg-[#1a2332] transition-colors shrink-0"
                  >
                    <PencilLine size={14} />
                  </button>
                  {isOwnModel(m) && (
                    <button onClick={(e) => handleDelete(e, m.id)} title="删除模型"
                      className="p-1.5 rounded-md text-gray-600 hover:text-red-400 hover:bg-[#1a2332] transition-colors shrink-0">
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))}
              {models.length === 0 && (
                <p className="text-xs text-gray-600 text-center py-8">还没有配置任何模型，点击上方「新增模型」开始</p>
              )}
            </div>
            <p className="text-[11px] text-gray-600 flex items-center gap-1.5">
              <Share2 size={11} className="text-green-400" />
              点击模型行的共享按钮可单独共享 / 停止共享该模型；他人共享的模型带「来自 xx」标签，仅发布者可修改
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ModelBackendDialog;
