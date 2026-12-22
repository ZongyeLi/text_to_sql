import { User, Copy, Check, Square } from 'lucide-react';
import { useState } from 'react';

// 单条消息：用户问题 / AI 生成的 SQL / 打断提示
const MessageBubble = ({ message }) => {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';

  const handleCopy = () => {
    navigator.clipboard?.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
      {isUser && (
        <div className="order-2 max-w-[75%]">
          <div className="bg-cyan-500/15 border border-cyan-500/30 text-cyan-100 rounded-xl rounded-tr-sm px-4 py-2.5 text-sm">
            {message.content}
          </div>
        </div>
      )}
      {!isUser && (
        <div className="max-w-[85%] w-full">
          {message.interrupted ? (
            // 打断提示：灰色斜体样式，不展示为 SQL 代码块
            <div className="inline-flex items-center gap-2 bg-[#131a24] border border-[#1f2733] text-gray-500 rounded-xl rounded-tl-sm px-4 py-2.5 text-sm italic">
              <Square size={12} className="text-red-400/70" /> {message.content}
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 mb-2">
                <div className="w-6 h-6 rounded-md bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center">
                  <span className="text-cyan-400 text-[10px] font-mono">AI</span>
                </div>
                <span className="text-xs text-gray-500">已生成 SQL · 约 {message.tokens} tokens</span>
              </div>
              <div className="relative group bg-[#131a24] border border-[#1f2733] rounded-xl rounded-tl-sm overflow-hidden">
                <button
                  onClick={handleCopy}
                  className="absolute top-2 right-2 p-1.5 rounded-md bg-[#1a2332] text-gray-500 hover:text-cyan-400 transition-colors"
                >
                  {copied ? <Check size={13} className="text-green-400" /> : <Copy size={13} />}
                </button>
                <pre className="p-4 text-xs font-mono text-cyan-200/90 leading-relaxed whitespace-pre-wrap">{message.content}</pre>
              </div>
            </>
          )}
        </div>
      )}
      {isUser && (
        <div className="order-1 w-7 h-7 rounded-full bg-[#1a2332] border border-[#2a3546] flex items-center justify-center shrink-0">
          <User size={13} className="text-gray-400" />
        </div>
      )}
    </div>
  );
};

export default MessageBubble;
