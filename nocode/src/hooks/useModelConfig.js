import { useState, useCallback, useMemo, useEffect } from 'react';
import { toast } from 'sonner';
import http, { getToken, errMsg } from '@/services/api';

// 模型配置统一保存在服务端：API Key 只写不读（响应仅回 has_key），
// 列表 = 本人模型 + 他人共享模型；单个模型可独立开启 / 关闭共享。
const toUi = (m) => ({
  id: m.id,
  name: m.name,
  provider: m.provider || 'custom',
  endpoint: m.endpoint || '',
  apiKey: '', // 密钥永不下发浏览器；编辑时留空 = 不修改
  hasKey: Boolean(m.has_key),
  remoteName: m.remote_name || '',
  temperature: m.temperature ?? 0.2,
  connected: Boolean(m.endpoint),
  shared: Boolean(m.shared),
  owner: m.owner || '',
});

const toPayload = (model, isCreate) => {
  const payload = {
    name: model.name,
    provider: model.provider,
    endpoint: model.endpoint,
    remote_name: model.remoteName,
    temperature: model.temperature ?? 0.2,
    shared: Boolean(model.shared),
  };
  // 仅当用户填了新的 Key 才提交（留空 = 保持服务端已存 Key 不变）
  if (model.apiKey) payload.api_key = model.apiKey;
  if (isCreate && !model.apiKey) payload.api_key = '';
  return payload;
};

// 管理模型后台：模型列表的增删改查（服务端持久化）、当前选中模型、单模型共享开关
export const useModelConfig = (username) => {
  const [models, setModels] = useState([]);
  const [currentModelId, setCurrentModelId] = useState(null);

  const reload = useCallback(async () => {
    if (!getToken()) {
      setModels([]);
      setCurrentModelId(null);
      return;
    }
    try {
      const { data } = await http.get('/api/models');
      const list = (data || []).map(toUi);
      setModels(list);
      // 当前选中失效（被删除 / 退出共享）时回退到第一个模型
      setCurrentModelId((cur) => (list.some((m) => m.id === cur) ? cur : list[0]?.id ?? null));
    } catch {
      // 未登录或网络异常时保持现状
    }
  }, []);

  useEffect(() => {
    reload();
  }, [username, reload]);

  const currentModel = useMemo(
    () => models.find((m) => m.id === currentModelId) || models[0],
    [models, currentModelId]
  );

  // 新增或更新模型：成功后自动设为当前使用模型；返回 { ok, msg } 供表单提示
  const upsertModel = useCallback(async (model) => {
    const isCreate = model.isNew || model.id === undefined || model.id === null;
    try {
      if (isCreate) {
        const { data } = await http.post('/api/models', toPayload(model, true));
        await reload();
        setCurrentModelId(data.id);
      } else {
        await http.put(`/api/models/${model.id}`, toPayload(model, false));
        await reload();
        setCurrentModelId(model.id);
      }
      return { ok: true };
    } catch (e) {
      const msg = errMsg(e, '保存失败');
      toast.error(`模型保存失败：${msg}`);
      return { ok: false, msg };
    }
  }, [reload]);

  // 切换单个模型的共享状态：仅发布者可操作（服务端二次校验）
  const toggleModelShared = useCallback(async (id) => {
    const target = models.find((m) => m.id === id);
    if (!target) return;
    if (target.owner && target.owner !== username) {
      toast.error('该模型由其他用户共享，仅发布者可修改共享状态');
      return;
    }
    try {
      await http.put(`/api/models/${id}`, { shared: !target.shared });
      await reload();
      toast.success(
        target.shared
          ? `模型「${target.name}」已停止共享，仅自己可见`
          : `模型「${target.name}」已共享给所有用户`
      );
    } catch (e) {
      toast.error(`操作失败：${errMsg(e)}`);
    }
  }, [username, models, reload]);

  // 删除模型：仅可删除自己创建的模型（已共享的一并下架）
  const removeModel = useCallback(async (id) => {
    const target = models.find((m) => m.id === id);
    if (target?.owner && target.owner !== username) {
      toast.error('该模型由其他用户共享，仅发布者可删除');
      return;
    }
    try {
      await http.delete(`/api/models/${id}`);
      await reload();
    } catch (e) {
      toast.error(`删除失败：${errMsg(e)}`);
    }
  }, [username, models, reload]);

  return {
    models, currentModel, currentModelId, setCurrentModelId,
    upsertModel, removeModel, toggleModelShared,
  };
};
