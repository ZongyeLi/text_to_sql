import { useState } from 'react';
import AppHeader from '@/components/layout/AppHeader';
import SchemaPanel from '@/components/schema/SchemaPanel';
import ChatArea from '@/components/chat/ChatArea';
import RightPanel from '@/components/preview/RightPanel';
import LoginPage from '@/components/auth/LoginPage';
import UserManagement from '@/components/admin/UserManagement';
import DatasourcePanel from '@/components/datasource/DatasourcePanel';
import FetchTablesDialog from '@/components/schema/FetchTablesDialog';
import PromptSettingsDialog from '@/components/model/PromptSettingsDialog';
import ModelBackendDialog from '@/components/model/ModelBackendDialog';
import { useTextToSql } from '@/hooks/useTextToSql';
import { useModelConfig } from '@/hooks/useModelConfig';
import { useSystemPrompt } from '@/hooks/useSystemPrompt';
import { useAuth } from '@/hooks/useAuth';
import { useSchema } from '@/hooks/useSchema';
import { useDatasources } from '@/hooks/useDatasources';
import { useTableRegistry } from '@/hooks/useTableRegistry';

// 左侧 Schema 面板宽度：可拖拽调节，记忆到 localStorage
const SCHEMA_W_KEY = 't2sql.schemaWidth';
const SCHEMA_MIN = 220;
const SCHEMA_MAX = 640;
const SCHEMA_DEFAULT = 320;

const readSavedWidth = () => {
  try {
    const v = Number(localStorage.getItem(SCHEMA_W_KEY));
    if (Number.isFinite(v) && v >= SCHEMA_MIN && v <= SCHEMA_MAX) return v;
  } catch { /* 隐私模式下 localStorage 可能抛错，忽略 */ }
  return SCHEMA_DEFAULT;
};

// 主页面：登录拦截 + 标签页切换 + 数据源管理 + 提示词工程 + 模型配置后台
const Index = () => {
  const { user, login, register, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('chat');
  const [promptOpen, setPromptOpen] = useState(false);
  const [backendOpen, setBackendOpen] = useState(false);
  const [fetchOpen, setFetchOpen] = useState(false);
  const [schemaWidth, setSchemaWidth] = useState(readSavedWidth);

  // 拖拽调节左侧面板宽度：按下后监听窗口级 mousemove/mouseup，松开时才落盘
  const startSchemaDrag = (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = schemaWidth;
    let lastW = startW;
    const onMove = (ev) => {
      lastW = Math.min(SCHEMA_MAX, Math.max(SCHEMA_MIN, startW + ev.clientX - startX));
      setSchemaWidth(lastW);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      try { localStorage.setItem(SCHEMA_W_KEY, String(lastW)); } catch { /* ignore */ }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
  };

  const resetSchemaWidth = () => {
    setSchemaWidth(SCHEMA_DEFAULT);
    try { localStorage.setItem(SCHEMA_W_KEY, String(SCHEMA_DEFAULT)); } catch { /* ignore */ }
  };
  // 本地 Schema：表按业务库分组展示，支持 DDL 上传 / 新增库 / 新增表 / 重命名库与类型 / 编辑表
  // （表结构持久化在服务端，按用户隔离）
  const {
    tables, dbList, loading, refresh, uploadDdl, updateTable, deleteTable,
    addDatabase, deleteDatabase, renameDatabase, renameDbType, clearDdl, addTable,
  } = useSchema(user?.username || '');
  // 数据源配置与热表登记：均按当前用户隔离持久化
  const {
    datasources, addDatasource, updateDatasource, removeDatasource, toggleDatasource, testDatasource,
  } = useDatasources(user?.username || 'guest');
  const {
    hotTables, logs, activateTable, activateMany, deactivateByDatasource, clearLogs,
  } = useTableRegistry(user?.username || 'guest', datasources);
  // 热表与本地 Schema 合并，统一进入左侧面板与模型召回
  const allTables = [...tables, ...hotTables];
  const hotCountByDs = hotTables.reduce(
    (acc, t) => ({ ...acc, [t.datasourceId]: (acc[t.datasourceId] || 0) + 1 }), {}
  );
  const activeNames = hotTables.map((t) => `${t.db}.${t.name}`);
  const {
    models, currentModel, currentModelId, setCurrentModelId,
    upsertModel, removeModel, toggleModelShared,
  } = useModelConfig(user?.username || 'guest');
  const { promptTemplate, defaultTemplate, setPromptTemplate, resetPrompt } = useSystemPrompt(user?.username || 'guest');
  const {
    messages, isLoading, activeSql, recalledTables, history, askQuestion, clearHistory,
    newConversation, historyShared, toggleHistoryShare, interruptGeneration,
  } = useTextToSql(user?.username || 'guest', currentModel, allTables, promptTemplate);

  // 未登录：只展示登录注册页
  if (!user) {
    return <LoginPage onLogin={login} onRegister={register} />;
  }

  return (
    <div className="h-screen flex flex-col bg-[#0a0e14] overflow-hidden">
      <AppHeader
        models={models}
        currentModel={currentModel}
        onSelectModel={setCurrentModelId}
        onOpenModelBackend={() => setBackendOpen(true)}
        username={user.username}
        role={user.role}
        onLogout={logout}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenPrompt={() => setPromptOpen(true)}
      />
      <div className="flex-1 flex overflow-hidden">
        {activeTab === 'admin' ? (
          <UserManagement tables={allTables} />
        ) : activeTab === 'datasource' ? (
          <DatasourcePanel
            datasources={datasources}
            logs={logs}
            hotCountByDs={hotCountByDs}
            onAdd={addDatasource}
            onUpdate={updateDatasource}
            onRemove={(id) => { removeDatasource(id); deactivateByDatasource(id); }}
            onToggle={toggleDatasource}
            onTest={testDatasource}
            onClearLogs={clearLogs}
          />
        ) : (
          <>
            <SchemaPanel
              width={schemaWidth}
              tables={allTables}
              dbList={dbList}
              loading={loading}
              onRefresh={refresh}
              onUpload={uploadDdl}
              onEditTable={updateTable}
              onAddTable={addTable}
              onDeleteTable={deleteTable}
              onAddDatabase={addDatabase}
              onDeleteDatabase={deleteDatabase}
              onRenameDatabase={renameDatabase}
              onRenameDbType={renameDbType}
              onClearDdl={clearDdl}
              onOpenFetch={() => setFetchOpen(true)}
            />
            <div
              onMouseDown={startSchemaDrag}
              onDoubleClick={resetSchemaWidth}
              title="拖动调节宽度，双击恢复默认"
              className="w-1 shrink-0 cursor-col-resize bg-[#1f2733] hover:bg-cyan-500/50 active:bg-cyan-500/70 transition-colors"
            />
            <ChatArea
              messages={messages}
              isLoading={isLoading}
              activeSql={activeSql}
              onAsk={askQuestion}
              currentModel={currentModel}
              onNewChat={newConversation}
              onInterrupt={interruptGeneration}
            />
            <RightPanel
              sql={activeSql}
              recalledTables={recalledTables}
              history={history}
              onClearHistory={clearHistory}
              onSelectHistory={askQuestion}
              historyShared={historyShared}
              onToggleHistoryShare={toggleHistoryShare}
              datasources={datasources.filter((d) => d.status === 'active')}
            />
          </>
        )}
      </div>
      <PromptSettingsDialog
        open={promptOpen}
        onOpenChange={setPromptOpen}
        template={promptTemplate}
        defaultTemplate={defaultTemplate}
        onSave={setPromptTemplate}
        onReset={resetPrompt}
      />
      <ModelBackendDialog
        open={backendOpen}
        onOpenChange={setBackendOpen}
        username={user?.username || 'guest'}
        models={models}
        currentModelId={currentModelId}
        onSave={upsertModel}
        onDelete={removeModel}
        onToggleShared={toggleModelShared}
      />
      {/* 从数据库拉取弹窗：数据源 → 业务库 → 表，冷表预览后接入热表 */}
      <FetchTablesDialog
        open={fetchOpen}
        onOpenChange={setFetchOpen}
        datasources={datasources}
        activeNames={activeNames}
        onActivate={activateTable}
        onActivateMany={activateMany}
      />
    </div>
  );
};

export default Index;
