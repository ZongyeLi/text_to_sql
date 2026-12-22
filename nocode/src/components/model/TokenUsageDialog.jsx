import { useEffect, useState } from 'react';
import { BarChart3, Loader2 } from 'lucide-react';
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import http, { errMsg } from '@/services/api';

// 图表配色：按聚合结果顺序轮换
const PALETTE = ['#22d3ee', '#a78bfa', '#34d399', '#fbbf24', '#f472b6', '#60a5fa'];

// 模型 Token 用量统计弹窗：打开时从后端拉取本人聚合数据
const TokenUsageDialog = () => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [usage, setUsage] = useState([]);
  const [error, setError] = useState('');

  // 每次打开都重新拉取：GET /api/usage/tokens → [{model_name, calls, total_tokens}]
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    (async () => {
      try {
        const { data } = await http.get('/api/usage/tokens');
        if (!cancelled) setUsage(Array.isArray(data) ? data : []);
      } catch (e) {
        if (!cancelled) { setUsage([]); setError(errMsg(e, '加载用量数据失败')); }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [open]);

  const chartData = usage.map((u, i) => ({
    name: u.model_name || '未知模型',
    total_tokens: u.total_tokens || 0,
    calls: u.calls || 0,
    fill: PALETTE[i % PALETTE.length],
  }));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-gray-400 hover:text-cyan-300 hover:bg-cyan-500/10 h-8 text-xs">
          <BarChart3 size={15} className="mr-1.5" /> 模型用量
        </Button>
      </DialogTrigger>
      <DialogContent className="bg-[#0d1117] border-[#1f2733] text-gray-200 max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-white">我的模型 Token 用量</DialogTitle>
          <DialogDescription className="text-gray-500 text-xs">
            按模型聚合的历史累计（真实 LLM 调用才计量，模拟模式不计数）
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <div className="h-64 flex flex-col items-center justify-center gap-2 text-gray-500 text-xs">
            <Loader2 size={18} className="animate-spin text-cyan-400" /> 正在加载用量数据...
          </div>
        ) : error ? (
          <div className="h-64 flex items-center justify-center text-red-300 text-xs">{error}</div>
        ) : chartData.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center gap-1 text-gray-500 text-xs">
            <p>还没有产生过真实调用</p>
            <p className="text-gray-600">配置模型并连接后台后，生成 SQL 的 Token 消耗会统计在这里</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-4 py-1">
              {chartData.map((d) => (
                <div key={d.name} className="flex items-center gap-2 text-xs">
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ background: d.fill }} />
                  <span className="text-gray-300">{d.name}</span>
                  <span className="text-gray-500">{d.calls} 次</span>
                  <span className="text-cyan-400 font-mono">{d.total_tokens.toLocaleString()} tokens</span>
                </div>
              ))}
            </div>
            <div className="h-64 w-full pb-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2733" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#9ca3af', fontSize: 11 }} axisLine={{ stroke: '#1f2733' }} tickLine={false} />
                  <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: '#131a24', border: '1px solid #1f2733', borderRadius: 8, fontSize: 12 }}
                    labelStyle={{ color: '#e5e7eb' }}
                    formatter={(value, key) => [key === 'total_tokens' ? `${value.toLocaleString()} tokens` : `${value} 次`, key === 'total_tokens' ? 'Token 用量' : '调用次数']} />
                  <Bar dataKey="total_tokens" name="Token 用量" fill="#22d3ee" radius={[3, 3, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default TokenUsageDialog;
