import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import http, { getToken, errMsg } from '@/services/api';

// 默认提示词模板：{schema} 会被替换为共享表结构，{question} 会被替换为用户问题
// （与服务端内置默认模板保持一致；SQL 生成实际使用服务端保存的模板）
export const DEFAULT_PROMPT_TEMPLATE =
  '你是资深数据分析师，只输出可执行的 SQL，不要任何解释。请严格基于以下表结构回答：\n\n{schema}\n\n用户问题：{question}';

// 管理当前用户的 System 提示词模板：服务端持久化（读取 / 编辑 / 重置）
export const useSystemPrompt = (username) => {
  const [promptTemplate, setPromptTemplate] = useState(DEFAULT_PROMPT_TEMPLATE);

  // 登录后读取该用户的自定义模板；未配置时使用内置默认
  useEffect(() => {
    if (!getToken() || !username) {
      setPromptTemplate(DEFAULT_PROMPT_TEMPLATE);
      return undefined;
    }
    let alive = true;
    http
      .get('/settings/prompt')
      .then(({ data }) => {
        if (alive && data?.template) setPromptTemplate(data.template);
      })
      .catch(() => {
        // 读取失败时使用默认模板
      });
    return () => {
      alive = false;
    };
  }, [username]);

  // 保存模板到服务端；失败时提示但不影响本地编辑
  const savePrompt = useCallback(async (template) => {
    setPromptTemplate(template);
    try {
      await http.put('/api/settings/prompt', { template });
    } catch (e) {
      toast.error(`提示词保存失败：${errMsg(e)}`);
    }
  }, []);

  // 重置：删除服务端自定义模板，回到内置默认
  const resetPrompt = useCallback(async () => {
    setPromptTemplate(DEFAULT_PROMPT_TEMPLATE);
    try {
      await http.delete('/api/settings/prompt');
    } catch {
      // 重置失败时本地仍为默认模板
    }
  }, []);

  return { promptTemplate, setPromptTemplate: savePrompt, resetPrompt };
};
