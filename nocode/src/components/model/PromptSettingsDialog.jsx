import { useState, useEffect } from 'react';
import { ScrollText, RotateCcw, Braces, HelpCircle } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { DEFAULT_PROMPT_TEMPLATE } from '@/hooks/useSystemPrompt';

// 提示词工程编辑弹窗：用户自定义 System 提示词模板
// {schema} = 自动注入的共享表结构；{question} = 用户本次输入的问题
const PromptSettingsDialog = ({ open, onOpenChange, template, onSave, onReset }) => {
  const [draft, setDraft] = useState(template);

  // 打开弹窗时回填当前已保存的模板
  useEffect(() => {
    if (open) setDraft(template);
  }, [open, template]);

  // 在光标处简化处理：直接追加占位符到模板末尾
  const insertVar = (v) => setDraft((d) => `${d}${v}`);

  const handleReset = () => {
    setDraft(DEFAULT_PROMPT_TEMPLATE);
    onReset();
    toast.success('已恢复默认提示词模板');
  };

  const handleSave = () => {
    if (!draft.includes('{schema}')) {
      toast.error('模板必须包含 {schema} 占位符，否则模型无法感知表结构');
      return;
    }
    if (!draft.includes('{question}')) {
      toast.error('模板必须包含 {question} 占位符，否则用户问题无法注入');
      return;
    }
    onSave(draft);
    toast.success('提示词工程已保存，后续生成 SQL 将使用新模板');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#0d1117] border-[#1f2733] text-gray-200 max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-white">
            <ScrollText size={16} className="text-cyan-400" /> 提示词工程
          </DialogTitle>
          <DialogDescription className="text-gray-500 text-xs">
            自定义发送给模型的 System 提示词模板，保存后立即对 SQL 生成生效。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2 py-1">
          <span className="flex items-center gap-1 text-[11px] text-gray-500">
            <Braces size={11} className="text-amber-400" /> 可用占位符：
          </span>
          <button
            type="button"
            onClick={() => insertVar('{schema}')}
            className="px-2 py-0.5 rounded-md bg-[#131a24] border border-[#1f2733] text-[11px] font-mono text-purple-300 hover:border-purple-500/50 transition-colors"
          >
            {'{schema}'} 表结构
          </button>
          <button
            type="button"
            onClick={() => insertVar('{question}')}
            className="px-2 py-0.5 rounded-md bg-[#131a24] border border-[#1f2733] text-[11px] font-mono text-cyan-300 hover:border-cyan-500/50 transition-colors"
          >
            {'{question}'} 用户问题
          </button>
          <span className="flex items-center gap-1 text-[11px] text-gray-600 ml-auto">
            <HelpCircle size={11} /> 点击占位符可插入到模板末尾
          </span>
        </div>

        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={12}
          spellCheck={false}
          className="w-full bg-[#131a24] border border-[#1f2733] rounded-lg p-3 text-xs font-mono text-cyan-200/90 leading-relaxed focus:outline-none focus:border-cyan-500/50 resize-none"
        />
        <p className="text-[11px] text-gray-600">{draft.length} 字符 · 提示词按用户独立保存</p>

        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-200" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-amber-300 hover:text-amber-200 hover:bg-amber-500/10 border border-amber-500/30"
            onClick={handleReset}
          >
            <RotateCcw size={13} className="mr-1" /> 恢复默认
          </Button>
          <Button
            size="sm"
            className="bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40"
            onClick={handleSave}
          >
            保存模板
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PromptSettingsDialog;
