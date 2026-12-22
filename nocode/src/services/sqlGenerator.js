// SQL 生成服务：全部经后端代理调用模型后台（OpenAI 兼容格式）。
// API Key 保存在服务端，浏览器只传 model_id；失败时按约定返回 source:"error"。
import http, { errMsg } from './api';

// 生成失败时展示在 SQL 预览区的注释文本
const errorSqlComment = (msg) => `-- SQL 生成失败：${msg}`;

// 从模型返回内容中提取 SQL 已由后端完成，这里只做最后的空白清理
const clean = (s) => String(s || '').trim();

// 调用后端生成 SQL；支持通过 signal 打断进行中的请求。
// schema 召回与提示词拼装均在服务端完成，前端只负责提问与展示。
export const generateSql = async ({ question, model, history = [], signal }) => {
  if (!model?.id) {
    return {
      sql: '-- 尚未配置模型\n-- 请点击顶部「模型后台」新增模型并填写 API 地址与 Secret 后重试',
      tokens: 0,
      source: 'error',
      error: '未配置模型',
      modelName: '未配置模型',
    };
  }
  try {
    const { data } = await http.post(
      '/api/chat/generate',
      {
        model_id: model.id,
        question,
        // 上下文记忆：仅带最近几轮 user/assistant 消息
        history: history
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .map(({ role, content }) => ({ role, content })),
      },
      { timeout: 120000, signal }
    );
    return {
      sql: clean(data.sql),
      tokens: data.tokens || 0,
      source: data.source || 'error',
      error: data.error,
      modelName: data.model_name || model.name,
      recalledTables: Array.isArray(data.recalled_tables) ? data.recalled_tables : [],
    };
  } catch (e) {
    // 用户主动打断：axios 取消请求抛 CanceledError
    if (e?.code === 'ERR_CANCELED' || e?.name === 'CanceledError' || e?.name === 'AbortError') {
      return { sql: '', tokens: 0, source: 'aborted', error: '生成已打断', modelName: model.name };
    }
    const error = errMsg(e, '未知错误');
    return { sql: errorSqlComment(error), tokens: 0, source: 'error', error, modelName: model.name };
  }
};

// 测试后台连通性（全部由服务端发起，避免浏览器跨域与密钥泄露）：
// 已保存模型传 { id }；未保存的临时配置传 { endpoint, apiKey, remoteName }
export const testModelConnection = async (target) => {
  try {
    if (target?.id) {
      const { data } = await http.post(`/api/models/${target.id}/test`, {}, { timeout: 70000 });
      return { ok: Boolean(data.ok), msg: data.ok ? '连接成功，模型后台可用！' : data.msg || '连接失败' };
    }
    const { data } = await http.post(
      '/api/models/test',
      {
        endpoint: target?.endpoint || '',
        api_key: target?.apiKey || '',
        remote_name: target?.remoteName || '',
      },
      { timeout: 70000 }
    );
    return { ok: Boolean(data.ok), msg: data.ok ? '连接成功，模型后台可用！' : data.msg || '连接失败' };
  } catch (e) {
    return { ok: false, msg: errMsg(e, '连接失败') };
  }
};
