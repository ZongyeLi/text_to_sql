import { useEffect, useState, useCallback } from 'react';
import { Users, Clock, Activity, Database } from 'lucide-react';
import { getAllUsers } from '@/hooks/useAuth';

const formatTime = (iso) =>
 iso ? new Date(iso).toLocaleString('zh-CN', {
 year: 'numeric',
 month: '2-digit',
 day: '2-digit',
 hour: '2-digit',
 minute: '2-digit',
 })
 : '从未登录';

const UserManagement = ({ tables = [] }) => {
 const [users, setUsers] = useState([]);

 const refresh = useCallback(async () => {
 const list = await getAllUsers();
 setUsers(
 list.sort((a, b) => (b.lastLoginAt || '').localeCompare(a.lastLoginAt || ''))
 );
 }, []);

 useEffect(() => {
 refresh();
 }, [refresh]);

 const sevenDaysAgo = Date.now() -7 *24 *3600 *1000;
 const activeCount = users.filter(
 (u) => u.lastLoginAt && new Date(u.lastLoginAt).getTime() > sevenDaysAgo ).length;

 const stats = [
 { icon: Users, label: '注册用户总数', value: users.length, color: 'text-cyan-400' },
 { icon: Activity, label: '近7天活跃', value: activeCount, color: 'text-green-400' },
 { icon: Database, label: '共享 Schema 表', value: tables.length, color: 'text-purple-400' },
 ];

 return (
 <main className="flex-1 overflow-y-auto bg-[#0a0e14]">
 <div className="max-w-3xl mx-auto p-6 space-y-5">
 <div className="flex items-center gap-2.5">
 <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center">
 <Users size={17} className="text-cyan-400" />
 </div>
 <div>
 <h2 className="text-white text-base font-semibold">用户管理</h2>
 <p className="text-[11px] text-gray-500">
 查看注册用户及登录情况 · Schema 数据全部用户共享 </p>
 </div>
 </div>

 <div className="grid grid-cols-3 gap-4">
 {stats.map(({ icon: Icon, label, value, color }) => (
 <div key={label}
 className="rounded-xl bg-[#0d1117] border border-[#1f2733] p-4"
 >
 <Icon size={16} className={`${color} mb-2`} />
 <p className="text-2xl text-white font-semibold">{value}</p>
 <p className="text-[11px] text-gray-500 mt-0.5">{label}</p>
 </div>
 ))}
 </div>

 <div className="rounded-xl bg-[#0d1117] border border-[#1f2733] overflow-hidden">
 <div className="px-4 py-3 border-b border-[#1f2733] text-sm text-gray-200 font-medium">
 用户列表 </div>
 {users.length ===0 ? (
 <p className="text-xs text-gray-600 text-center py-10">暂无注册用户</p>
 ) : (
 <div className="divide-y divide-[#1f2733]">
 {users.map((u) => (
 <div key={u.username}
 className="flex items-center gap-3 px-4 py-3 hover:bg-[#131a24] transition-colors"
 >
 <div className="w-8 h-8 rounded-full bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center text-cyan-300 text-xs font-medium shrink-0">
 {u.username.slice(0,1).toUpperCase()}
 </div>
 <div className="flex-1 min-w-0">
 <p className="text-sm text-gray-200 truncate">{u.username}</p>
 <p className="text-[11px] text-gray-600">
 注册于 {formatTime(u.createdAt)}
 </p>
 </div>
 <div className="text-right shrink-0">
 <p className="text-xs text-gray-300 flex items-center gap-1 justify-end">
 <Clock size={11} className="text-gray-500" /> 上次登录 </p>
 <p className={`text-[11px] mt-0.5 ${
 u.lastLoginAt ? 'text-gray-500' : 'text-gray-600'
 }`}
 >
 {formatTime(u.lastLoginAt)}
 </p>
 </div>
 </div>
 ))}
 </div>
 )}
 </div>
 </div>
 </main>
 );
};

export default UserManagement;
