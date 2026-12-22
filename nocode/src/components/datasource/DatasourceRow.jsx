import { Zap, PencilLine, Power, Trash2, Wifi } from 'lucide-react';

const formatTime = (iso) =>
  iso ? new Date(iso).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '从未测试';

// 数据源列表行：名称 + 库类型 / 环境标签 + 后端直连标识 + 脱敏连接信息 + 状态点 + 操作按钮
const DatasourceRow = ({ ds, hotCount, testing, onTest, onEdit, onToggle, onDelete }) => (
  <div className="flex items-center gap-3 px-4 py-3 hover:bg-[#131a24] transition-colors">
    <span
      title={ds.status === 'active' ? '可用' : ds.status === 'error' ? '连接异常' : '已禁用'}
      className={`w-2 h-2 rounded-full shrink-0 ${
        ds.status === 'active' ? 'bg-green-400' : ds.status === 'error' ? 'bg-red-400' : 'bg-gray-600'
      }`}
    />
    <div className="flex-1 min-w-0">
      <div className="flex items-center gap-2">
        <p className="text-sm text-gray-200 truncate">{ds.name}</p>
        <span className="text-[10px] text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 px-1.5 rounded shrink-0">{ds.dbType}</span>
        <span className="text-[10px] text-purple-300 bg-purple-500/10 border border-purple-500/30 px-1.5 rounded shrink-0">{ds.env}</span>
        {/* 元数据与执行通道由后端内置直连，保存即可用 */}
        <span className="flex items-center gap-1 text-[10px] text-green-300 bg-green-500/10 border border-green-500/30 px-1.5 rounded shrink-0">
          <Wifi size={10} /> 后端直连
        </span>
      </div>
      <p className="text-[11px] text-gray-500 truncate mt-0.5">
        {ds.host}:{ds.port}{ds.defaultDatabase ? ` / ${ds.defaultDatabase}` : ''} · 账号 {ds.username || '-'} · 已接入热表 {hotCount || 0}
      </p>
      <p className="text-[10px] text-gray-600 mt-0.5">上次测试：{formatTime(ds.lastTestAt)}</p>
    </div>
    <button onClick={() => onTest(ds.id)} disabled={testing} title="测试连接"
      className="p-1.5 rounded-md text-gray-500 hover:text-amber-300 hover:bg-[#1a2332] transition-colors disabled:opacity-50 shrink-0">
      {testing ? <Zap size={14} className="animate-pulse text-amber-300" /> : <Zap size={14} />}
    </button>
    <button onClick={() => onEdit(ds)} title="编辑数据源（密码留空表示不修改）"
      className="p-1.5 rounded-md text-gray-500 hover:text-cyan-400 hover:bg-[#1a2332] transition-colors shrink-0">
      <PencilLine size={14} />
    </button>
    <button onClick={() => onToggle(ds.id)} title={ds.status === 'active' ? '禁用（其下热表自动探测将跳过）' : '启用'}
      className={`p-1.5 rounded-md transition-colors shrink-0 ${ds.status === 'active' ? 'text-green-400 hover:bg-[#1a2332]' : 'text-gray-600 hover:text-green-400 hover:bg-[#1a2332]'}`}>
      <Power size={14} />
    </button>
    <button onClick={() => onDelete(ds)} title="删除数据源"
      className="p-1.5 rounded-md text-gray-500 hover:text-red-400 hover:bg-[#1a2332] transition-colors shrink-0">
      <Trash2 size={14} />
    </button>
  </div>
);

export default DatasourceRow;
