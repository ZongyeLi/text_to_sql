import { Sparkles } from 'lucide-react';
import { apiPresets } from '@/data/modelData';

// 常用服务商快速填入：点击后一键填充 API 地址与示例模型名
const ApiPresetRow = ({ onPick }) => (
  <div className="space-y-1.5">
    <p className="text-[11px] text-gray-500 flex items-center gap-1">
      <Sparkles size={11} className="text-amber-400" /> 快速填入常用服务商（OpenAI 兼容）
    </p>
    <div className="flex flex-wrap gap-1.5">
      {apiPresets.map((p) => (
        <button
          key={p.label}
          type="button"
          onClick={() => onPick(p)}
          className="px-2 py-1 rounded-md bg-[#131a24] border border-[#1f2733] text-[11px] text-gray-400 hover:border-cyan-500/50 hover:text-cyan-300 transition-colors"
        >
          {p.label}
        </button>
      ))}
    </div>
  </div>
);

export default ApiPresetRow;
