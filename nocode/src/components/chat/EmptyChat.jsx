import { Bot } from 'lucide-react';
import { sampleQuestions } from '@/data/mockData';

// 空状态：欢迎语 + 示例问题快捷入口
const EmptyChat = ({ onSelect }) => (
  <div className="flex-1 flex flex-col items-center justify-center px-8">
    <div className="w-16 h-16 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mb-5">
      <Bot size={30} className="text-cyan-400" />
    </div>
    <h2 className="text-white text-xl font-semibold mb-3">开始对话</h2>
    <p className="text-gray-400 text-sm text-center mb-8 max-w-sm leading-relaxed">
      用自然语言描述你的数据查询需求，AI 将自动生成 SQL 语句。
    </p>
    <div className="w-full max-w-sm space-y-3">
      {sampleQuestions.map((q) => (
        <button
          key={q}
          onClick={() => onSelect(q)}
          className="w-full text-left px-4 py-3 rounded-lg bg-[#131a24] border border-[#1f2733] text-sm text-gray-300 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors"
        >
          {q}
        </button>
      ))}
    </div>
  </div>
);

export default EmptyChat;
