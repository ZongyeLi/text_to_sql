// 各模型每月 Token 用量统计（单位：万 tokens）
export const monthlyTokenUsage = [
  { month: '1月', gpt4o: 120, deepseek: 85, qwen: 60, custom: 20 },
  { month: '2月', gpt4o: 135, deepseek: 92, qwen: 55, custom: 25 },
  { month: '3月', gpt4o: 150, deepseek: 110, qwen: 72, custom: 30 },
  { month: '4月', gpt4o: 142, deepseek: 105, qwen: 68, custom: 28 },
  { month: '5月', gpt4o: 168, deepseek: 130, qwen: 80, custom: 35 },
  { month: '6月', gpt4o: 175, deepseek: 138, qwen: 85, custom: 40 },
];

// 各模型对应图表颜色
export const modelColors = {
  gpt4o: '#22d3ee',
  deepseek: '#a78bfa',
  qwen: '#34d399',
  custom: '#fbbf24',
  siliconflow: '#f472b6',
};

// 可切换的模型列表（custom 为用户自建后台模型，siliconflow 预填硅基流动官方接口）
export const availableModels = [
  { id: 'gpt4o', name: 'GPT-4o', provider: 'openai', endpoint: '', apiKey: '', remoteName: '' },
  { id: 'deepseek', name: 'DeepSeek-V3', provider: 'deepseek', endpoint: '', apiKey: '', remoteName: '' },
  { id: 'qwen', name: '通义千问-Max', provider: 'qwen', endpoint: '', apiKey: '', remoteName: '' },
  { id: 'siliconflow', name: '硅基流动', provider: 'siliconflow', endpoint: 'https://api.siliconflow.cn/v1/chat/completions', apiKey: '', remoteName: 'Qwen/Qwen2.5-7B-Instruct' },
  { id: 'custom', name: '自定义模型', provider: 'custom', endpoint: '', apiKey: '', remoteName: '' },
];

// 常用服务商快速填入预设（OpenAI 兼容格式），供配置弹窗一键填充
export const apiPresets = [
  { label: '硅基流动', endpoint: 'https://api.siliconflow.cn/v1/chat/completions', modelName: 'Qwen/Qwen2.5-7B-Instruct' },
  { label: 'DeepSeek', endpoint: 'https://api.deepseek.com/chat/completions', modelName: 'deepseek-chat' },
  { label: '通义千问', endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', modelName: 'qwen-max' },
  { label: 'Kimi', endpoint: 'https://api.moonshot.cn/v1/chat/completions', modelName: 'moonshot-v1-8k' },
  { label: '智谱 GLM', endpoint: 'https://open.bigmodel.cn/api/paas/v4/chat/completions', modelName: 'glm-4-plus' },
  { label: '豆包', endpoint: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions', modelName: 'doubao-pro-32k' },
  { label: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1/chat/completions', modelName: 'openai/gpt-4o' },
  { label: '本地 Ollama', endpoint: 'http://localhost:11434/v1/chat/completions', modelName: 'qwen2.5:7b' },
];

// 【完整厂商预设库】覆盖目前市面上所有主流模型服务商（均为 OpenAI 兼容格式）
// docsUrl = 官方文档 / Key 申请地址；note = 该厂商的特殊配置提示
export const providerPresets = [
  { id: 'openai', label: 'ChatGPT (OpenAI)', endpoint: 'https://api.openai.com/v1/chat/completions', modelName: 'gpt-4o', docsUrl: 'https://platform.openai.com/api-keys' },
  { id: 'deepseek', label: 'DeepSeek 深度求索', endpoint: 'https://api.deepseek.com/chat/completions', modelName: 'deepseek-chat', docsUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'qwen', label: '通义千问 (阿里云百炼)', endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', modelName: 'qwen-max', docsUrl: 'https://bailian.console.aliyun.com/' },
  { id: 'zhipu', label: '智谱 GLM', endpoint: 'https://open.bigmodel.cn/api/paas/v4/chat/completions', modelName: 'glm-4-plus', docsUrl: 'https://open.bigmodel.cn/usercenter/apikeys' },
  { id: 'moonshot', label: '月之暗面 Kimi', endpoint: 'https://api.moonshot.cn/v1/chat/completions', modelName: 'moonshot-v1-8k', docsUrl: 'https://platform.moonshot.cn/console/api-keys' },
  { id: 'siliconflow', label: '硅基流动 SiliconFlow', endpoint: 'https://api.siliconflow.cn/v1/chat/completions', modelName: 'Qwen/Qwen2.5-7B-Instruct', docsUrl: 'https://cloud.siliconflow.cn/account/ak' },
  { id: 'doubao', label: '字节豆包 (火山方舟)', endpoint: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions', modelName: 'doubao-pro-32k', docsUrl: 'https://console.volcengine.com/ark', note: '模型名称需填入方舟接入点 ID（ep-xxxxxx）或模型 ID' },
  { id: 'hunyuan', label: '腾讯混元', endpoint: 'https://api.hunyuan.tencentcloudapi.com/v1/chat/completions', modelName: 'hunyuan-turbo', docsUrl: 'https://console.cloud.tencent.com/hunyuan/api-key' },
  { id: 'ernie', label: '百度文心一言 (千帆)', endpoint: 'https://qianfan.baidubce.com/v2/chat/completions', modelName: 'ernie-4.0-8k-latest', docsUrl: 'https://console.bce.baidu.com/iam/#/iam/apikey/list' },
  { id: 'spark', label: '讯飞星火', endpoint: 'https://spark-api-open.xf-yun.com/v1/chat/completions', modelName: 'generalv3.5', docsUrl: 'https://console.xfyun.cn/services/bm3', note: 'API Key 格式为「APIKey:APISecret」，用冒号拼接后填入' },
  { id: 'yi', label: '零一万物 Yi', endpoint: 'https://api.lingyiwanwu.com/v1/chat/completions', modelName: 'yi-large', docsUrl: 'https://platform.lingyiwanwu.com/apikeys' },
  { id: 'minimax', label: 'MiniMax 海螺', endpoint: 'https://api.minimax.chat/v1/text/chatcompletion_v2', modelName: 'abab6.5s-chat', docsUrl: 'https://platform.minimaxi.com/user-center/basic-information/interface-key' },
  { id: 'stepfun', label: '阶跃星辰 Step', endpoint: 'https://api.stepfun.com/v1/chat/completions', modelName: 'step-1-8k', docsUrl: 'https://platform.stepfun.com/interface-key' },
  { id: 'gemini', label: 'Google Gemini', endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', modelName: 'gemini-2.0-flash', docsUrl: 'https://aistudio.google.com/apikey', note: '使用 Google 官方提供的 OpenAI 兼容端点，Key 为 AI Studio API Key' },
  { id: 'grok', label: 'xAI Grok', endpoint: 'https://api.x.ai/v1/chat/completions', modelName: 'grok-2-latest', docsUrl: 'https://console.x.ai' },
  { id: 'mistral', label: 'Mistral AI', endpoint: 'https://api.mistral.ai/v1/chat/completions', modelName: 'mistral-large-latest', docsUrl: 'https://console.mistral.ai/api-keys' },
  { id: 'groq', label: 'Groq (极速推理)', endpoint: 'https://api.groq.com/openai/v1/chat/completions', modelName: 'llama-3.3-70b-versatile', docsUrl: 'https://console.groq.com/keys' },
  { id: 'openrouter', label: 'OpenRouter (多模型聚合)', endpoint: 'https://openrouter.ai/api/v1/chat/completions', modelName: 'openai/gpt-4o', docsUrl: 'https://openrouter.ai/keys', note: '模型名称格式为「厂商/模型」，如 anthropic/claude-3.5-sonnet' },
  { id: 'ollama', label: '本地 Ollama', endpoint: 'http://localhost:11434/v1/chat/completions', modelName: 'qwen2.5:7b', docsUrl: 'https://ollama.com', note: '本地服务无需鉴权，API Key 可留空；跨域需设置 OLLAMA_ORIGINS=*' },
  { id: 'lmstudio', label: '本地 LM Studio', endpoint: 'http://localhost:1234/v1/chat/completions', modelName: 'local-model', docsUrl: 'https://lmstudio.ai', note: '本地服务无需鉴权，需在 LM Studio 中开启本地服务' },
  { id: 'vllm', label: '本地 vLLM', endpoint: 'http://localhost:8000/v1/chat/completions', modelName: 'my-model', docsUrl: 'https://docs.vllm.ai', note: '模型名称需与 vLLM 启动时 --served-model-name 一致' },
  { id: 'custom', label: '自定义 / 其他厂商', endpoint: '', modelName: '', docsUrl: '', note: '任何 OpenAI 兼容格式的接口都可以直接接入' },
];
