import SqlPreviewPanel from './SqlPreviewPanel';
import HistoryPanel from './HistoryPanel';

// 右侧栏：SQL 预览 + 只读执行（上）+ 查询历史（下，支持个人 / 共享切换）
const RightPanel = ({
  sql, recalledTables = [], history, onClearHistory, onSelectHistory,
  historyShared, onToggleHistoryShare, datasources = [],
}) => (
  <aside className="w-[340px] shrink-0 bg-[#0a0e14] border-l border-[#1f2733] p-4 flex flex-col gap-4 overflow-hidden">
    <SqlPreviewPanel sql={sql} recalledTables={recalledTables} datasources={datasources} />
    <HistoryPanel
      history={history}
      onClear={onClearHistory}
      onSelect={onSelectHistory}
      shared={historyShared}
      onToggleShare={onToggleHistoryShare}
    />
  </aside>
);

export default RightPanel;
