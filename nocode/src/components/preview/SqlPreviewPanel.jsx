import { useState } from 'react';
import { FileCode2, Copy, Check, Play, Loader2, AlertTriangle, Table2 } from 'lucide-react';
import { toast } from 'sonner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import http, { errMsg } from '@/services/api';

// 结果表格最多渲染的行数（再多只提示总数，避免渲染卡顿）
const MAX_RENDER_ROWS = 200;

// 右侧上半部分：最新生成的 SQL 预览 + 只读执行（选数据源 → 选库 → 执行 → 结果表格）
const SqlPreviewPanel = ({ sql, recalledTables = [], datasources = [] }) => {
  const [copied, setCopied] = useState(false);
  const [dsId, setDsId] = useState('');
  const [db, setDb] = useState('');
  const [running, setRunning] = useState(false);
  // null = 未执行；{ error } = 执行失败；{ columns, rows, ... } = 成功
  const [result, setResult] = useState(null);

  const currentDs = datasources.find((d) => String(d.id) === dsId);

  const handleCopy = () => {
    if (!sql) return;
    navigator.clipboard?.writeText(sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  // 切换数据源时重置库名与上次结果
  const handleDs = (id) => {
    setDsId(id);
    const d = datasources.find((x) => String(x.id) === id);
    setDb(d?.defaultDatabase || '');
    setResult(null);
  };

  // 只读执行：SQL 白名单校验 / 行数上限 / 超时均由后端强制
  const handleRun = async () => {
    if (!sql || sql.trim().startsWith('--')) {
      toast.error('暂无可执行的 SQL，请先在中间输入问题生成');
      return;
    }
    if (!dsId) {
      toast.error('请选择执行数据源');
      return;
    }
    const targetDb = (db || '').trim() || currentDs?.defaultDatabase;
    if (!targetDb) {
      toast.error('请填写执行的业务库名');
      return;
    }
    setRunning(true);
    setResult(null);
    try {
      const { data } = await http.post(
        '/api/sql/execute',
        { datasource_id: Number(dsId), db: targetDb, sql },
        { timeout: 70000 }
      );
      setResult(data);
      if (data?.error) toast.error(`执行失败：${data.error}`);
    } catch (e) {
      const msg = errMsg(e, '执行失败');
      setResult({ error: msg });
      toast.error(`执行失败：${msg}`);
    }
    setRunning(false);
  };

  const renderResult = () => {
    if (running) {
      return (
        <div className="flex items-center justify-center gap-2 py-6 text-cyan-400 text-xs">
          <Loader2 size={14} className="animate-spin" /> 正在执行只读查询...
        </div>
      );
    }
    if (!result) return null;
    if (result.error) {
      return (
        <div className="flex items-start gap-2 px-3 py-2.5 my-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
          <AlertTriangle size={13} className="shrink-0 mt-0.5" />
          <span className="break-all">{result.error}</span>
        </div>
      );
    }
    const rows = result.rows || [];
    return (
      <div className="mt-2 border border-[#1f2733] rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-3 py-1.5 bg-[#131a24] border-b border-[#1f2733] text-[10px] text-gray-500">
          <span className="flex items-center gap-1.5">
            <Table2 size={11} className="text-green-400" />
            返回 {result.row_count ?? rows.length} 行 · 耗时 {result.elapsed_ms ?? '-'} ms
            {result.limited ? ' · 已达行数上限被截断' : ''}
          </span>
        </div>
        <div className="max-h-56 overflow-auto">
          <table className="w-full text-[11px] font-mono">
            <thead className="sticky top-0 bg-[#0d1117]">
              <tr>
                {(result.columns || []).map((c) => (
                  <th key={c} className="text-left px-2.5 py-1.5 text-cyan-300/80 font-medium border-b border-[#1f2733] whitespace-nowrap">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, MAX_RENDER_ROWS).map((row, i) => (
                <tr key={i} className="odd:bg-[#0d1117] even:bg-[#10151d]">
                  {row.map((v, j) => (
                    <td key={j} className="px-2.5 py-1 text-gray-300 whitespace-nowrap max-w-[220px] truncate" title={v === null ? 'NULL' : String(v)}>
                      {v === null || v === undefined ? <span className="text-gray-600">NULL</span> : String(v)}
                    </td>
                  ))}
                </tr>
              ))}
              {rows.length > MAX_RENDER_ROWS && (
                <tr>
                  <td colSpan={(result.columns || []).length} className="px-2.5 py-1.5 text-gray-600 text-center">
                    …… 其余 {rows.length - MAX_RENDER_ROWS} 行未展示
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <section className="flex flex-col bg-[#0d1117] border border-[#1f2733] rounded-xl overflow-hidden flex-1">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#1f2733]">
        <span className="flex items-center gap-2 text-sm text-gray-200 font-medium">
          <FileCode2 size={15} className="text-cyan-400" /> SQL 预览
        </span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-cyan-400 transition-colors"
        >
          {copied ? <Check size={13} className="text-green-400" /> : <Copy size={13} />} 复制
        </button>
      </div>
      <div className="flex-1 overflow-auto p-4">
        {sql ? (
          <>
            <pre className="text-xs font-mono text-cyan-200/90 leading-relaxed whitespace-pre-wrap">{sql}</pre>
            {recalledTables.length > 0 && (
              <div className="mt-3 pt-2.5 border-t border-[#1f2733]">
                <div className="flex items-center gap-1 text-[10px] text-gray-500 mb-1.5">
                  <Table2 size={10} className="text-cyan-500/70" />
                  本次召回 {recalledTables.length} 张相关表（Schema Linking）
                </div>
                <div className="flex flex-wrap gap-1">
                  {recalledTables.map((name) => (
                    <span
                      key={name}
                      title={name}
                      className="max-w-full truncate text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300/80 border border-cyan-500/20"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center">
            <FileCode2 size={36} className="text-gray-700 mb-3" />
            <p className="text-sm text-gray-400">请在中间输入问题或在左侧选择表</p>
            <p className="text-xs text-gray-600 mt-1.5">生成的 SQL 将在此处展示</p>
          </div>
        )}
        {renderResult()}
      </div>
      {/* 只读执行条：选择数据源与业务库后执行；后端强制只读白名单 + 行数上限 + 超时 */}
      <div className="border-t border-[#1f2733] p-3 space-y-2 shrink-0">
        <div className="flex gap-2">
          <Select value={dsId} onValueChange={handleDs}>
            <SelectTrigger className="bg-[#131a24] border-[#1f2733] text-gray-200 h-8 text-xs flex-1">
              <SelectValue placeholder="选择执行数据源" />
            </SelectTrigger>
            <SelectContent className="bg-[#0d1117] border-[#1f2733] text-gray-300">
              {datasources.map((d) => (
                <SelectItem key={d.id} value={String(d.id)} className="text-xs">
                  {d.name}（{d.dbType}）
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            value={db}
            onChange={(e) => setDb(e.target.value)}
            placeholder={currentDs?.defaultDatabase ? `库名（默认 ${currentDs.defaultDatabase}）` : '业务库名'}
            className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-8 text-xs font-mono w-32 shrink-0"
          />
          <button
            onClick={handleRun}
            disabled={running || !sql}
            title="仅允许单条只读 SELECT 查询，后端强制行数与超时限制"
            className="flex items-center gap-1 px-3 h-8 rounded-md text-xs bg-green-500/15 text-green-300 border border-green-500/40 hover:bg-green-500/25 transition-colors disabled:opacity-40 shrink-0"
          >
            {running ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />} 执行
          </button>
        </div>
        <p className="text-[10px] text-gray-600">只读护栏：仅放行单条 SELECT · 自动限行 · 超时中断 · 全程审计</p>
      </div>
    </section>
  );
};

export default SqlPreviewPanel;
