import { useState } from 'react';
import { Clock, Trash2, Share2 } from 'lucide-react';

// 右侧下半部分：查询历史列表，点击可回看 SQL
// 默认仅自己可见（按用户隔离），用户可通过右上角共享按钮自愿开启共享
const HistoryPanel = ({ history, onClear, onSelect, shared, onToggleShare }) => {
  const [hovered, setHovered] = useState(null);

  return (
    <section className="flex flex-col bg-[#0d1117] border border-[#1f2733] rounded-xl overflow-hidden h-[45%] shrink-0">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#1f2733]">
        <span className="flex items-center gap-2 text-sm text-gray-200 font-medium">
          <Clock size={15} className="text-cyan-400" /> 查询历史
          <span className="text-xs text-cyan-400 bg-cyan-500/10 px-1.5 rounded">{history.length}</span>
        </span>
        <div className="flex items-center gap-2">
          <button
            onClick={onToggleShare}
            title={shared ? '查询历史当前共享给所有用户，点击切换为仅自己可见' : '查询历史仅自己可见，点击开启共享'}
            className={`flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border transition-colors ${
              shared
                ? 'text-green-400 bg-green-500/10 border-green-500/30'
                : 'text-gray-500 border-[#1f2733] hover:text-cyan-400 hover:border-cyan-500/50'
            }`}
          >
            <Share2 size={11} /> {shared ? '共享中' : '仅自己'}
          </button>
          <button onClick={onClear} className="text-gray-500 hover:text-red-400 transition-colors">
            <Trash2 size={13} />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto divide-y divide-[#1f2733]">
        {history.length === 0 ? (
          <p className="text-xs text-gray-600 text-center py-8">暂无查询记录</p>
        ) : (
          history.map((h, i) => (
            <button
              key={i}
              onClick={() => onSelect(h.sql)}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              className="w-full text-left px-4 py-3 hover:bg-[#131a24] transition-colors"
            >
              <p className="text-xs text-gray-300 font-mono truncate">{h.question}</p>
              <p className="text-[11px] text-gray-500 truncate mt-1">
                {hovered === i ? h.sql.replace(/\n/g, ' ').slice(0, 60) : h.time + ' · ' + h.sql.replace(/\n/g, ' ').slice(0, 40)}
              </p>
              <p className="text-[10px] text-gray-600 mt-1">≈ {h.tokens} tokens</p>
            </button>
          ))
        )}
      </div>
    </section>
  );
};

export default HistoryPanel;
