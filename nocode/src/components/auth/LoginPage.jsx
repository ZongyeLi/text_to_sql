import { useState } from 'react';
import { Database, LogIn, UserPlus, Lock, Loader2 } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

// 登录 / 注册页：未登录用户无法进入主界面
// 注册 / 登录请求走数据库，账号长期保留，无需重复注册
const LoginPage = ({ onLogin, onRegister }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  // 异步提交：等待注册 / 登录结果后给出提示
  const handleSubmit = async (fn, successMsg) => {
    if (loading) return;
    setLoading(true);
    const res = await fn(username.trim(), password);
    res.ok ? toast.success(successMsg) : toast.error(res.msg);
    setLoading(false);
  };

  return (
    <div className="h-screen flex items-center justify-center bg-[#0a0e14] px-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mb-4">
            <Database size={26} className="text-cyan-400" />
          </div>
          <h1 className="text-white text-xl font-semibold">Text-to-SQL 智能助手</h1>
          <p className="text-gray-500 text-xs mt-2 flex items-center gap-1">
            <Lock size={11} /> 账号云端保存 · 注册一次即可长期使用
          </p>
        </div>
        <Tabs defaultValue="login" className="bg-[#0d1117] border border-[#1f2733] rounded-xl p-5">
          <TabsList className="grid grid-cols-2 w-full bg-[#131a24] mb-5">
            <TabsTrigger value="login" className="text-xs data-[state=active]:bg-cyan-500/20 data-[state=active]:text-cyan-300">登录</TabsTrigger>
            <TabsTrigger value="register" className="text-xs data-[state=active]:bg-cyan-500/20 data-[state=active]:text-cyan-300">注册</TabsTrigger>
          </TabsList>
          <div className="space-y-3">
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="用户名"
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-10"
            />
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="密码（注册至少 6 位）"
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-10"
            />
          </div>
          <TabsContent value="login" className="mt-4">
            <Button
              disabled={loading}
              className="w-full bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40"
              onClick={() => handleSubmit(onLogin, '登录成功，欢迎回来！')}
            >
              {loading ? <Loader2 size={15} className="mr-1.5 animate-spin" /> : <LogIn size={15} className="mr-1.5" />}
              {loading ? '验证中...' : '登录'}
            </Button>
          </TabsContent>
          <TabsContent value="register" className="mt-4">
            <Button
              disabled={loading}
              className="w-full bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40"
              onClick={() => handleSubmit(onRegister, '注册成功，已自动登录！')}
            >
              {loading ? <Loader2 size={15} className="mr-1.5 animate-spin" /> : <UserPlus size={15} className="mr-1.5" />}
              {loading ? '注册中...' : '注册并登录'}
            </Button>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default LoginPage;
