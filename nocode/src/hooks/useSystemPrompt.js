import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import http, { getToken, errMsg } from '@/services/api';

// 默认提示词模板：{schema} 会被替换为共享表结构，{question} 会被替换为用户问题
// （与服务端 prompts.DEFAULT_TEMPLATE 保持一致；服务端 GET 会返回 default_template 作为权威值）
export const DEFAULT_PROMPT_TEMPLATE =
  '你是资深数仓工程师，根据 {schema} 把用户问题 {question} 转成一条可直接执行的只读 SQL；只输出一条 SQL 语句本身，不要解释；表名/列名必须来自给定 schema。';

// 管理当前用户的 System 提示词模板：服务端持久化（读取 / 编辑 / 重置）
export const useSystemPrompt = (username) => {
  const [promptTemplate, setPromptTemplate] = useState(DEFAULT_PROMPT_TEMPLATE);
  const [defaultTemplate, setDefaultTemplate] = useState(DEFAULT_PROMPT_TEMPLATE);

  // 登录后读取该用户的自定义模板；未配置时使用内置默认
  useEffect(() => {
    if (!getToken() || !username) {
      setDefaultTemplate(DEFAULT_PROMPT_TEMPLATE);
      setPromptTemplate(DEFAULT_PROMPT_TEMPLATE);
      return undefined;
    }
    let alive = true;
    http
      .get('/api/settings/prompt')
      .then(({ data }) => {
        if (!alive) return;
        const dft = data?.default_template || DEFAULT_PROMPT_TEMPLATE;
        setDefaultTemplate(dft);
        setPromptTemplate(data?.template || dft);
      })
      .catch((e) => {
        if (alive) toast.error(`提示词读取失败：${errMsg(e)}`);
      });
    return () => {
      alive = false;
    };
  }, [username]);

  // 保存模板到服务端；返回 { ok }，调用方据此提示并决定是否关闭弹窗
  const savePrompt = useCallback(
    async (template) => {
      try {
        const { data } = await http.put('/api/settings/prompt', { template });
        setPromptTemplate(data?.template || defaultTemplate);
        return { ok: true };
      } catch (e) {
        const msg = errMsg(e);
        toast.error(`提示词保存失败：${msg}`);
        return { ok: false, error: msg };
      }
    },
    [defaultTemplate]
  );

  // 重置：删除服务端自定义模板，回到内置默认
  const resetPrompt = useCallback(async () => {
    try {
      const { data } = await http.delete('/api/settings/prompt');
      setPromptTemplate(data?.default_template || defaultTemplate);
      return { ok: true };
    } catch (e) {
      const msg = errMsg(e);
      toast.error(`恢复默认失败：${msg}`);
      return { ok: false, error: msg };
    }
  }, [defaultTemplate]);

  return { promptTemplate, defaultTemplate, setPromptTemplate: savePrompt, resetPrompt };
};
