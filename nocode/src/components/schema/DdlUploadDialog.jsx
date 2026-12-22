import { useState, useRef } from 'react';
import { Upload, FileUp, Trash2, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

// DDL 上传弹窗：选择本地文件或直接粘贴 DDL 内容，本地解析后「追加添加」到现有 Schema
const DdlUploadDialog = ({ open, onOpenChange, onApply, onClear }) => {
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [applying, setApplying] = useState(false);
  const fileRef = useRef(null);

  // 读取本地文件内容填入编辑区
  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    setText(content);
    setFileName(file.name);
  };

  // 解析并应用：追加模式（服务端落库），成功后关闭弹窗
  const handleApply = async () => {
    setApplying(true);
    const res = await onApply(text);
    setApplying(false);
    if (res.ok) {
      const parts = [`共解析 ${res.count} 张表`];
      if (res.added) parts.push(`新增 ${res.added} 张`);
      if (res.updated) parts.push(`同名更新 ${res.updated} 张`);
      toast.success(`DDL 解析成功：${parts.join('，')}，已追加到 Schema`);
      onOpenChange(false);
    } else {
      toast.error(res.msg);
    }
  };

  // 清除全部表结构
  const handleClear = () => {
    onClear();
    setText('');
    setFileName('');
    toast.success('已清除全部表结构');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#0d1117] border-[#1f2733] text-gray-200 max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-white text-base">
            <Upload size={15} className="text-cyan-400" /> 上传 DDL 追加 Schema
          </DialogTitle>
          <DialogDescription className="text-gray-500 text-xs">
            上传 .sql / .txt 文件或直接粘贴 DDL，解析后的表将【追加】到现有 Schema，不会覆盖已添加的其他表；同名表仅更新自身内容。
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2 py-1">
          <input ref={fileRef} type="file" accept=".sql,.txt,.ddl,text/plain" onChange={handleFileChange} className="hidden" />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => fileRef.current?.click()}
            className="text-cyan-300 hover:text-cyan-200 hover:bg-cyan-500/10 border border-cyan-500/30 h-7 text-xs"
          >
            <FileUp size={13} className="mr-1" /> 选择本地文件
          </Button>
          {fileName && <span className="text-[11px] text-gray-400 truncate">已选择：{fileName}</span>}
          <span className="ml-auto text-[11px] text-gray-500">{text.length} 字符</span>
        </div>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={12}
          spellCheck={false}
          placeholder="也可直接粘贴 DDL 内容，例如：&#10;CREATE TABLE ads_fact_daily_revenue (&#10;  order_id VARCHAR(32) COMMENT '订单ID',&#10;  revenue DECIMAL(18,2) COMMENT '实收金额'&#10;) COMMENT='每日订单营收事实表';"
          className="w-full bg-[#131a24] border border-[#1f2733] rounded-lg p-3 text-xs font-mono text-cyan-200/90 leading-relaxed focus:outline-none focus:border-cyan-500/50 resize-none"
        />

        <div className="flex justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleClear}
            className="text-red-400 hover:text-red-300 hover:bg-red-500/10 h-8 text-xs"
          >
            <Trash2 size={13} className="mr-1" /> 清除全部表结构
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" className="text-gray-400 hover:text-gray-200 h-8 text-xs" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button
              size="sm"
              disabled={!text.trim() || applying}
              className="bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40 h-8 text-xs"
              onClick={handleApply}
            >
              {applying ? <Loader2 size={13} className="mr-1 animate-spin" /> : <Upload size={13} className="mr-1" />}
              解析并添加
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default DdlUploadDialog;
