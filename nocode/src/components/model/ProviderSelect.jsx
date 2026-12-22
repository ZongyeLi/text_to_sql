import { useState, useMemo } from 'react';
import { Search, PackageSearch } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { providerPresets } from '@/data/modelData';

// 可搜索的模型厂商选择器：厂商数量多，通过关键字快速定位目标服务商
// 支持按厂商名称（中英文）与 id 双重过滤
const ProviderSelect = ({ value, onChange }) => {
  const [keyword, setKeyword] = useState('');

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return providerPresets;
    return providerPresets.filter(
      (p) => p.label.toLowerCase().includes(kw) || p.id.includes(kw)
    );
  }, [keyword]);

  return (
    <div className="space-y-2">
      {/* 搜索框：即时过滤下方下拉列表中的厂商选项 */}
      <div className="relative">
        <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-600" />
        <Input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="搜索厂商，如：DeepSeek / Kimi / 豆包 / Ollama..."
          className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-8 pl-8 text-xs"
        />
      </div>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="bg-[#131a24] border-[#1f2733] text-gray-200 h-9 text-xs w-full">
          <SelectValue placeholder="选择 AI 厂商" />
        </SelectTrigger>
        <SelectContent className="bg-[#0d1117] border-[#1f2733] text-gray-300 max-h-60">
          {filtered.map((p) => (
            <SelectItem key={p.id} value={p.id} className="text-xs hover:bg-[#1a2332]">
              {p.label}
            </SelectItem>
          ))}
          {filtered.length === 0 && (
            <div className="flex items-center justify-center gap-1.5 py-4 text-xs text-gray-500">
              <PackageSearch size={13} /> 未找到匹配的厂商，可直接选「自定义」
            </div>
          )}
        </SelectContent>
      </Select>
    </div>
  );
};

export default ProviderSelect;
