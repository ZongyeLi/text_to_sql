import { useState } from 'react';
import { SendHorizonal, Square } from 'lucide-react';

// 底部输入框：Enter 发送，Shift+Enter 换行；生成中可点击「打断」按钮终止请求
const ChatInput = ({ onSend, onInterrupt, disabled }) => {
  const [value, setValue] = useState('');

  const handleSend = () => {
    if (!value.trim() || disabled) return;
    onSend(value.trim());
    setValue('');
  };

  return (
    <div className="p-4 border-t border-[#1f2733] bg-[#0d1117]">
      <div className="flex items-end gap-3">
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
          }}
          rows={1}
          placeholder={disabled ? 'AI 正在生成 SQL，可点击右侧按钮打断...' : '输入你的查询问题，例如：查询上月订单总额...'}
          disabled={disabled}
          className="flex-1 resize-none bg-[#131a24] border border-[#1f2733] rounded-xl px-4 py-3 text-sm text-gray-200 placeholder:text-gray-600 focus:outline-none focus:border-cyan-500/50 max-h-32 disabled:opacity-60"
        />
        {disabled ? (
          // 生成中：展示红色打断按钮，点击终止本次模型请求
          <button
            onClick={onInterrupt}
            title="打断本次生成"
            className="w-11 h-11 rounded-xl bg-red-500/15 border border-red-500/40 flex items-center justify-center text-red-400 hover:bg-red-500/25 transition-colors shrink-0"
          >
            <Square size={16} />
          </button>
        ) : (
          <button
            onClick={handleSend}
            className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-400 hover:bg-cyan-500/25 transition-colors shrink-0"
          >
            <SendHorizonal size={18} />
          </button>
        )}
      </div>
      <p className="text-[11px] text-gray-600 text-center mt-2">
        {disabled
          ? '生成中 · 点击红色按钮可随时打断本次生成'
          : '点击发送按钮提交 · Enter 提交（Shift+Enter 同样提交）'}
      </p>
    </div>
  );
};

export default ChatInput;
