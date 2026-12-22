import { Check, ChevronsUpDown, Settings2, Cpu } from 'lucide-react';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';

// 顶部模型切换器：下拉选择模型，最后一项打开模型配置后台
const ModelSelector = ({ models, currentModel, onSelect, onOpenBackend }) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <button className="flex items-center gap-2 h-8 px-3 rounded-lg bg-[#131a24] border border-[#1f2733] text-xs text-gray-300 hover:border-cyan-500/50 transition-colors">
        <Cpu size={13} className="text-cyan-400" />
        <span className="max-w-[120px] truncate">{currentModel?.name}</span>
        <span
          className={`w-1.5 h-1.5 rounded-full ${currentModel?.connected ? 'bg-green-400' : 'bg-gray-600'}`}
          title={currentModel?.connected ? '已连接后台' : '默认模拟模式'}
        />
        <ChevronsUpDown size={12} className="text-gray-500" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent className="bg-[#0d1117] border-[#1f2733] text-gray-300 w-56">
      {models.map((m) => (
        <DropdownMenuItem
          key={m.id}
          onClick={() => onSelect(m.id)}
          className="flex items-center gap-2 text-xs hover:bg-[#1a2332] cursor-pointer"
        >
          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: m.connected ? '#34d399' : '#4b5563' }} />
          <div className="flex-1 min-w-0">
            <p className="truncate text-gray-200">{m.name}</p>
            <p className="text-[10px] text-gray-500 truncate">{m.provider}{m.remoteName ? ` · ${m.remoteName}` : ''}</p>
          </div>
          {currentModel?.id === m.id && <Check size={13} className="text-cyan-400 shrink-0" />}
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator className="bg-[#1f2733]" />
      <DropdownMenuItem
        onClick={onOpenBackend}
        className="flex items-center gap-2 text-xs text-cyan-400 hover:bg-cyan-500/10 cursor-pointer"
      >
        <Settings2 size={13} /> 模型配置后台...
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);

export default ModelSelector;
