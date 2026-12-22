import { useState, useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { generateSql } from '@/services/sqlGenerator';
import http, { getToken } from '@/services/api';

// 送入模型的上下文条数上限：只带最近 6 条消息（约 3 轮问答），防止提示词过长
const CONTEXT_LIMIT = 6;

// ISO 时间 → HH:MM 展示
const toTime = (iso) => {
  try {
    return new Date(iso).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
};

// 管理：对话消息、加载状态、SQL 预览、服务端持久化的查询历史（可自愿开启共享）、会话 ID
export const useTextToSql = (username, currentModel) => {
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [activeSql, setActiveSql] = useState('');
  // 本次 SQL 生成时后端召回的 Schema 表（db.table），在右侧 SQL 预览区展示
  const [recalledTables, setRecalledTables] = useState([]);
  const [historyShared, setHistoryShared] = useState(false);
  const [history, setHistory] = useState([]);
  // 会话 ID：每次开启新对话都会重新生成，用于标识一次独立对话
  const [conversationId, setConversationId] = useState(() => Date.now());
  // 当前请求的打断控制器：打断按钮点击后终止进行中的模型请求
  const abortRef = useRef(null);

  // 从服务端拉取查询历史（个人库或共享库）
  const reloadHistory = useCallback(async (shared) => {
    if (!getToken()) {
      setHistory([]);
      return;
    }
    try {
      const { data } = await http.get('/api/history', { params: { scope: shared ? 'shared' : 'personal' } });
      setHistory(
        (data || []).map((h) => ({
          id: h.id,
          question: h.question,
          sql: h.sql,
          tokens: h.tokens,
          time: toTime(h.created_at),
        }))
      );
    } catch {
      // 拉取失败保持现有列表
    }
  }, []);

  // 切换用户时：加载该用户的共享偏好与历史记录，并开启全新对话
  useEffect(() => {
    setMessages([]);
    setActiveSql('');
    setConversationId(Date.now());
    if (!getToken()) {
      setHistory([]);
      return;
    }
    let alive = true;
    http
      .get('/history/shared')
      .then(({ data }) => {
        if (!alive) return;
        const shared = Boolean(data?.shared);
        setHistoryShared(shared);
        reloadHistory(shared);
      })
      .catch(() => {
        if (alive) reloadHistory(false);
      });
    return () => {
      alive = false;
    };
  }, [username, reloadHistory]);

  // 切换历史共享开关：偏好存服务端；开启后展示共享库记录
  const toggleHistoryShare = useCallback(async () => {
    const next = !historyShared;
    try {
      await http.put('/api/history/shared', { shared: next });
      setHistoryShared(next);
      await reloadHistory(next);
      toast.success(next ? '查询历史已开启共享，所有用户可见' : '查询历史已切换为仅自己可见');
    } catch {
      toast.error('切换共享状态失败，请稍后重试');
    }
  }, [historyShared, reloadHistory]);

  const askQuestion = useCallback(async (question) => {
    if (!question.trim() || isLoading) return;
    setIsLoading(true);
    setMessages((prev) => [...prev, { role: 'user', content: question }]);

    // 提取当前对话的上下文记忆：取本次提问之前的最近几条消息
    const contextMessages = messages.slice(-CONTEXT_LIMIT);

    // 每次提问创建新的打断控制器，供输入框的「打断」按钮使用
    const controller = new AbortController();
    abortRef.current = controller;

    // Schema 召回与提示词拼装在后端完成，前端只带 model_id + 问题 + 上下文
    const result = await generateSql({
      question,
      model: currentModel,
      history: contextMessages,
      signal: controller.signal,
    });
    abortRef.current = null;

    // 用户已打断：不再展示失败 SQL，改为记录一条打断提示
    if (result.source === 'aborted' || controller.signal.aborted) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: '已打断本次 SQL 生成', tokens: 0, interrupted: true },
      ]);
      setActiveSql('');
      setRecalledTables([]);
      setIsLoading(false);
      return;
    }

    // 结果提示：远程调用成功 / 失败分别给出准确描述
    if (result.source === 'error') {
      toast.error(`模型「${result.modelName}」调用失败（${result.error}），请到「模型后台」检查配置`);
    } else if (result.source === 'remote') {
      toast.success(`已使用模型「${result.modelName}」生成 SQL`);
    }

    setMessages((prev) => [
      ...prev,
      {
        role: 'assistant',
        content: result.sql,
        tokens: result.tokens,
        source: result.source,
        modelName: result.modelName,
      },
    ]);
    setActiveSql(result.sql);
    setRecalledTables(result.recalledTables || []);
    // 历史记录由服务端在生成时写入，这里拉取最新列表
    reloadHistory(historyShared);
    setIsLoading(false);
  }, [isLoading, currentModel, messages, reloadHistory, historyShared]);

  // 打断：终止进行中的模型请求，由 askQuestion 感知后记录打断消息
  const interruptGeneration = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  // 开启新对话：清空消息与 SQL 预览，上下文记忆随之清零，并生成新的会话 ID
  const newConversation = useCallback(() => {
    setMessages([]);
    setActiveSql('');
    setRecalledTables([]);
    setConversationId(Date.now());
  }, []);

  const clearHistory = useCallback(async () => {
    try {
      await http.delete('/api/history');
      setHistory([]);
    } catch {
      toast.error('清空历史失败，请稍后重试');
    }
  }, []);

  const resetChat = useCallback(() => { setMessages([]); setActiveSql(''); setRecalledTables([]); }, []);

  return {
    messages, isLoading, activeSql, recalledTables, history, conversationId,
    askQuestion, clearHistory, newConversation, resetChat, interruptGeneration,
    historyShared, toggleHistoryShare,
  };
};
