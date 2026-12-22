import { Bot, Activity, MessageSquarePlus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import EmptyChat from './EmptyChat';
import MessageBubble from './MessageBubble';
import ChatInput from './ChatInput';

// 中间对话主区域：展示当前系统级模型状态 + 新建对话入口
const ChatArea = ({ messages, isLoading, activeSql, onAsk, currentModel, onNewChat, onInterrupt }) => {
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  return (
    <main className="flex-1 flex flex-col bg-[#0a0e14] min-w-0">
      <div className="h-11 flex items-center justify-between px-5 border-b border-[#1f2733] bg-[#0d1117] text-xs text-gray-500 shrink-0">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <Activity size={13} className="text-cyan-500/70" /> 今日已消耗 ≈ {messages.filter((m) => m.role === 'assistant').reduce((s, m) => s + (m.tokens || 0), 0)} tokens
          </span>
          <span className="flex items-center gap-1.5 text-gray-400">
            <span className={`w-1.5 h-1.5 rounded-full ${currentModel?.connected ? 'bg-green-400' : 'bg-gray-600'}`} />
            当前模型：{currentModel?.name}{currentModel?.connected ? '（自建后台）' : ''}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span>{messages.filter((m) => m.role === 'assistant').length} 次查询</span>
          {/* 新建对话：点击后清空当前上下文记忆，开始一次全新对话 */}
          <button
            onClick={onNewChat}
            disabled={messages.length === 0 || isLoading}
            title="开启新对话（清空上下文记忆）"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#131a24] border border-[#1f2733] text-gray-400 hover:text-cyan-300 hover:border-cyan-500/50 transition-colors disabled:opacity-40 disabled:hover:text-gray-400 disabled:hover:border-[#1f2733]"
          >
            <MessageSquarePlus size={13} /> 新建对话
          </button>
        </div>
      </div>
      <div className="flex-1 flex flex-col overflow-hidden">
        {messages.length === 0 ? (
          <EmptyChat onSelect={onAsk} />
        ) : (
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {messages.map((m, i) => <MessageBubble key={i} message={m} />)}
            {isLoading && (
              <div className="flex items-center gap-2 text-cyan-400 text-sm">
                <Bot size={16} className="animate-pulse" />
                <span className="animate-pulse">AI 正在结合上下文分析 Schema 并生成 SQL...</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>
      <ChatInput onSend={onAsk} disabled={isLoading} onInterrupt={onInterrupt} />
    </main>
  );
};

export default ChatArea;
