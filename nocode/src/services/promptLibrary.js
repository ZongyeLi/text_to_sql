// 提示词工程库 API：所有登录用户可浏览共享模板、应用到自己名下；本人可发布 / 编辑 / 删除自己的模板
import http from './api';

const BASE = '/api/prompt-library';

export const listPromptLibrary = async ({ q = '', mineOnly = false } = {}) => {
  const { data } = await http.get(BASE, {
    params: { q: q || undefined, mine_only: mineOnly ? true : undefined },
  });
  return Array.isArray(data) ? data : [];
};

export const createPromptLibraryItem = async (payload) => {
  const { data } = await http.post(BASE, payload);
  return data;
};

export const updatePromptLibraryItem = async (id, payload) => {
  const { data } = await http.put(`${BASE}/${id}`, payload);
  return data;
};

export const deletePromptLibraryItem = async (id) => {
  const { data } = await http.delete(`${BASE}/${id}`);
  return data;
};
