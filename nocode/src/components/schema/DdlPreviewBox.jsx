import { FileCode2, Loader2 } from 'lucide-react';

// 拉取弹窗右侧的 DDL 预览框：实时展示规范化后的建表语句（冷表，仅查看不落库）
const DdlPreviewBox = ({ preview }) => (
  <div className="flex-1 min-h-0 flex flex-col rounded-lg border border-[#1f2733] bg-[#131a24] overflow-hidden">
    <div className="flex items-center gap-2 px-3 py-2 border-b border-[#1f2733] shrink-0">
      <FileCode2 size={13} className="text-cyan-400 shrink-0" />
      <span className="text-xs text-gray-300 font-mono truncate flex-1">{preview?.name || '未选择表'}</span>
      {preview?.isActive && (
        <span className="text-[10px] text-green-300 bg-green-500/10 border border-green-500/30 px-1.5 rounded shrink-0">已接入</span>
      )}
    </div>
    <pre className="flex-1 min-h-0 overflow-auto p-3 text-[11px] font-mono text-cyan-200/80 leading-relaxed whitespace-pre-wrap">
      {!preview
        ? '在左侧选择一张表，实时预览其 DDL（冷表仅预览，不写入检索库）'
        : preview.loading
          ? <span className="flex items-center gap-2 text-gray-400"><Loader2 size={13} className="animate-spin" /> 正在拉取 DDL...</span>
          : preview.ddl}
    </pre>
  </div>
);

export default DdlPreviewBox;
