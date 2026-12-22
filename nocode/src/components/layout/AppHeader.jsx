import { Database, Sparkles, Bot, Users, LogOut, ScrollText, Server, Plug } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ModelSelector from '@/components/model/ModelSelector';

// 导航标签：SQL 助手 / 数据源管理 / 用户管理
const navTabs = [
  { key: 'chat', label: 'SQL 助手', icon: Bot },
  { key: 'datasource', label: '数据源管理', icon: Plug },
  { key: 'admin', label: '用户管理', icon: Users },
];

// 顶部导航栏：Logo + 标签页 + 提示词工程 + 模型后台 + 模型切换器 + 用户信息
// 用户管理标签仅 admin 角色可见（服务端同步二次校验）
const AppHeader = ({
  models, currentModel, onSelectModel, onOpenModelBackend,
  username, role, onLogout, activeTab, onTabChange, onOpenPrompt,
}) => (
  <header className="h-14 flex items-center justify-between px-6 bg-[#0d1117] border-b border-[#1f2733] shrink-0">
    <div className="flex items-center gap-3">
      <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center">
        <Database size={18} className="text-cyan-400" />
      </div>
      <h1 className="text-white font-semibold text-base">Text-to-SQL 智能助手</h1>
      <span className="flex items-center gap-1 text-xs text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded-full border border-cyan-500/20">
        <Sparkles size={12} /> AI 驱动
      </span>
    </div>
    <div className="flex items-center gap-3">
      <nav className="flex items-center gap-2">
        {navTabs
          .filter(({ key }) => key !== 'admin' || role === 'admin')
          .map(({ key, label, icon: Icon }) => (
          <Button
            key={key}
            variant="ghost"
            size="sm"
            onClick={() => onTabChange(key)}
            className={activeTab === key
              ? 'bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/20'
              : 'text-gray-400 hover:text-gray-200'}
          >
            <Icon size={15} className="mr-1.5" /> {label}
          </Button>
        ))}
      </nav>
      <div className="w-px h-6 bg-[#1f2733]" />
      <Button
        variant="ghost"
        size="sm"
        onClick={onOpenPrompt}
        title="自定义发送给模型的 System 提示词模板"
        className="text-gray-400 hover:text-cyan-300 hover:bg-cyan-500/10"
      >
        <ScrollText size={15} className="mr-1.5" /> 提示词工程
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onClick={onOpenModelBackend}
        title="管理所有厂商模型：类型 / 名称 / API 地址 / Secret"
        className="text-gray-400 hover:text-cyan-300 hover:bg-cyan-500/10"
      >
        <Server size={15} className="mr-1.5" /> 模型后台
      </Button>
      <div className="w-px h-6 bg-[#1f2733]" />
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-full bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-300 text-xs font-medium">
          {username?.slice(0, 1).toUpperCase()}
        </div>
        <span className="text-xs text-gray-300 max-w-[100px] truncate">{username}</span>
        <button
          onClick={onLogout}
          title="退出登录"
          className="p-1.5 rounded-md text-gray-500 hover:text-red-400 hover:bg-[#1a2332] transition-colors"
        >
          <LogOut size={14} />
        </button>
      </div>
      <div className="w-px h-6 bg-[#1f2733]" />
      <ModelSelector
        models={models}
        currentModel={currentModel}
        onSelect={onSelectModel}
        onOpenBackend={onOpenModelBackend}
      />
    </div>
  </header>
);

export default AppHeader;
