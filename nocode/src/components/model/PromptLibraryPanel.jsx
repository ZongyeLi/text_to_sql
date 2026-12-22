import { useState, useEffect, useCallback } from 'react';
import {
  Search, Plus, Trash2, PencilLine, Share2, Lock, BookOpen, Users, Loader2, ArrowLeft,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { errMsg } from '@/services/api';
import {
  listPromptLibrary,
  createPromptLibraryItem,
  updatePromptLibraryItem,
  deletePromptLibraryItem,
} from '@/services/promptLibrary';

const EMPTY_FORM = { name: '', description: '', content: '', shared: true };

// 提示词工程库：浏览 / 搜索共享模板，一键「应用」；本人可发布 / 编辑 / 删除自己的模板
const PromptLibraryPanel = ({ open, currentDraft, applying, onApply }) => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [mineOnly, setMineOnly] = useState(false);
  const [view, setView] = useState('list'); // list | create | edit
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await listPromptLibrary({ q: keyword, mineOnly });
      setItems(data);
    } catch (e) {
      setLoadError(errMsg(e, '加载提示词库失败'));
    } finally {
      setLoading(false);
    }
  }, [keyword, mineOnly]);

  // 挂载 / 搜索词或筛选变化时加载（250ms 防抖）
  useEffect(() => {
    const t = setTimeout(() => {
      reload();
    }, 250);
    return () => clearTimeout(t);
  }, [reload]);

  // 每次打开弹窗时回到列表视图
  useEffect(() => {
    if (open) {
      setView('list');
      setEditingId(null);
    }
  }, [open]);

  const update = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const openCreate = () => {
    setForm({ ...EMPTY_FORM, content: currentDraft || '' });
    setEditingId(null);
    setView('create');
  };

  const openEdit = (item) => {
    setForm({
      name: item.name || '',
      description: item.description || '',
      content: item.content || '',
      shared: Boolean(item.shared),
    });
    setEditingId(item.id);
    setView('edit');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) {
      toast.error('请给模板起个名字');
      return;
    }
    if (!form.content.includes('{schema}')) {
      toast.error('模板必须包含 {schema} 占位符');
      return;
    }
    if (!form.content.includes('{question}')) {
      toast.error('模板必须包含 {question} 占位符');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name,
        description: form.description.trim(),
        content: form.content,
        shared: Boolean(form.shared),
      };
      if (view === 'edit' && editingId) {
        await updatePromptLibraryItem(editingId, payload);
        toast.success('提示词模板已更新');
      } else {
        await createPromptLibraryItem(payload);
        toast.success(payload.shared ? '已发布到共享提示词库' : '已保存为我的私有模板');
      }
      setView('list');
      await reload();
    } catch (err) {
      toast.error(errMsg(err, '保存失败，请重试'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`确定删除提示词模板「${item.name}」吗？`)) return;
    setDeletingId(item.id);
    try {
      await deletePromptLibraryItem(item.id);
      toast.success('已删除该模板');
      await reload();
    } catch (err) {
      toast.error(errMsg(err, '删除失败，请重试'));
    } finally {
      setDeletingId(null);
    }
  };

  // ── 发布 / 编辑表单 ─────────────────────────────────────────
  if (view !== 'list') {
    return (
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm text-gray-200 font-medium">
            <PencilLine size={14} className="text-cyan-400" />
            {view === 'edit' ? '编辑提示词模板' : '发布新模板到提示词库'}
          </div>
          <button
            type="button"
            onClick={() => setView('list')}
            className="flex items-center gap-1 text-[11px] text-gray-500 hover:text-gray-300 transition-colors"
          >
            <ArrowLeft size={12} /> 返回列表
          </button>
        </div>

        <div>
          <label className="block text-[11px] text-gray-500 mb-1">模板名称 *</label>
          <input
            value={form.name}
            onChange={(e) => update('name', e.target.value)}
            maxLength={80}
            placeholder="例如：通用 SQL 生成 / 数据分析严谨版"
            className="w-full bg-[#131a24] border border-[#1f2733] rounded-lg px-3 py-1.5 text-xs text-gray-200 placeholder:text-gray-600 focus:outline-none focus:border-cyan-500/50"
          />
        </div>

        <div>
          <label className="block text-[11px] text-gray-500 mb-1">一句话描述（选填）</label>
          <input
            value={form.description}
            onChange={(e) => update('description', e.target.value)}
            maxLength={300}
            placeholder="这个模板适合什么场景？比如：强制只输出单条只读 SQL，适合快速查数"
            className="w-full bg-[#131a24] border border-[#1f2733] rounded-lg px-3 py-1.5 text-xs text-gray-200 placeholder:text-gray-600 focus:outline-none focus:border-cyan-500/50"
          />
        </div>

        <div>
          <label className="block text-[11px] text-gray-500 mb-1">
            提示词内容 *（必须包含 {'{schema}'} 和 {'{question}'}）
          </label>
          <textarea
            value={form.content}
            onChange={(e) => update('content', e.target.value)}
            rows={9}
            spellCheck={false}
            className="w-full bg-[#131a24] border border-[#1f2733] rounded-lg p-3 text-xs font-mono text-cyan-200/90 leading-relaxed focus:outline-none focus:border-cyan-500/50 resize-none"
          />
          <div className="text-[11px] text-gray-600 mt-1">{form.content.length} 字符</div>
        </div>

        <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={form.shared}
            onChange={(e) => update('shared', e.target.checked)}
            className="accent-cyan-500"
          />
          <Share2 size={12} className="text-cyan-400" />
          共享给所有用户（所有人都能在提示词库看到并一键应用）
        </label>

        <div className="flex justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-gray-400 hover:text-gray-200"
            onClick={() => setView('list')}
            disabled={saving}
          >
            取消
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={saving}
            className="bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40"
          >
            {saving ? <Loader2 size={13} className="mr-1 animate-spin" /> : null}
            {view === 'edit' ? '保存修改' : form.shared ? '发布到提示词库' : '保存为私有模板'}
          </Button>
        </div>
      </form>
    );
  }

  // ── 列表视图 ────────────────────────────────────────────────
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500" />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索模板名称 / 描述 / 内容"
            className="w-full bg-[#131a24] border border-[#1f2733] rounded-lg pl-8 pr-2 py-1.5 text-xs text-gray-200 placeholder:text-gray-600 focus:outline-none focus:border-cyan-500/50"
          />
        </div>
        <label className="flex items-center gap-1.5 text-xs text-gray-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={mineOnly}
            onChange={(e) => setMineOnly(e.target.checked)}
            className="accent-cyan-500"
          />
          只看我的
        </label>
        <Button
          type="button"
          size="sm"
          onClick={openCreate}
          className="bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40"
        >
          <Plus size={13} className="mr-1" /> 发布新模板
        </Button>
      </div>

      <div className="max-h-[360px] overflow-y-auto space-y-2 pr-1">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-gray-500">
            <Loader2 size={14} className="animate-spin" /> 加载提示词库…
          </div>
        ) : loadError ? (
          <div className="py-10 text-center text-xs text-red-400">
            {loadError}
            <button type="button" onClick={reload} className="ml-2 text-cyan-300 hover:underline">
              重试
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center text-gray-500">
            <BookOpen size={22} className="mx-auto mb-2 text-gray-600" />
            <p className="text-xs">{keyword || mineOnly ? '没有匹配的提示词模板' : '提示词库还是空的'}</p>
            {!keyword && !mineOnly && (
              <p className="text-[11px] text-gray-600 mt-1">
                点击右上角「发布新模板」，把当前提示词分享给所有用户
              </p>
            )}
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-[#1f2733] bg-[#131a24]/60 p-3 hover:border-cyan-500/30 transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-medium text-gray-100 truncate">{item.name}</span>
                    {item.is_mine && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/30 shrink-0">
                        我创建的
                      </span>
                    )}
                    {item.shared ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 inline-flex items-center gap-0.5 shrink-0">
                        <Users size={9} /> 共享
                      </span>
                    ) : (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-500/10 text-gray-400 border border-gray-600/40 inline-flex items-center gap-0.5 shrink-0">
                        <Lock size={9} /> 私有
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-gray-500 mt-0.5 break-all">
                    by {item.owner}
                    {item.description ? ` · ${item.description}` : ''}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={applying}
                  onClick={() => onApply(item.content)}
                  className="shrink-0 h-6 px-2.5 text-[11px] bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40"
                >
                  {applying ? <Loader2 size={11} className="animate-spin" /> : '应用'}
                </Button>
              </div>
              <pre className="mt-2 text-[11px] text-gray-500 whitespace-pre-wrap break-all font-mono leading-relaxed line-clamp-3">
                {item.content}
              </pre>
              {item.is_mine && (
                <div className="flex justify-end gap-1 mt-1.5">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-cyan-300 px-1.5 py-0.5 rounded"
                  >
                    <PencilLine size={11} /> 编辑
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    disabled={deletingId === item.id}
                    className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-red-400 px-1.5 py-0.5 rounded disabled:opacity-50"
                  >
                    <Trash2 size={11} /> {deletingId === item.id ? '删除中…' : '删除'}
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <p className="text-[11px] text-gray-600">
        「应用」= 把该模板设为我的当前提示词并立即生效，不会修改库里的原文；别人共享的模板只读，只有创建者可以编辑或删除。
      </p>
    </div>
  );
};

export default PromptLibraryPanel;
