import { useEffect, useState } from 'react';
import { PencilLine, Plus, Save, AlignLeft, HardDrive, Code2, Wand2, ChevronRight } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import FieldRow from './FieldRow';
import { parseFieldDisplay, buildFieldDisplay } from '@/services/fieldUtils';
import { DEFAULT_DB_TYPE } from '@/services/schemaGrouping';
import { parseDdlText } from '@/services/ddlParser';

// 表编辑 / 新增弹窗：修改或创建数据库类型 / 所属库 / 表名 / 表备注 / 字段列表
// 支持粘贴 DDL 快速填充：所有新增表（编辑表同样可用）都可以直接粘贴建表语句，
// 本地解析后自动回填表名 / 库名 / 表备注 / 字段列表，0 token 消耗
const TableEditDialog = ({ open, onOpenChange, table, onSave }) => {
  const [dbType, setDbType] = useState('');
  const [db, setDb] = useState('');
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [fields, setFields] = useState([]);
  // DDL 快速填充：折叠面板状态与粘贴的 DDL 文本
  const [ddlOpen, setDdlOpen] = useState(false);
  const [ddlText, setDdlText] = useState('');

  // 打开时把当前表数据回填到表单（新增模式预填目标类型与库），并重置 DDL 输入区
  useEffect(() => {
    if (open && table) {
      setDbType(table.dbType || DEFAULT_DB_TYPE);
      setDb(table.db || '业务库');
      setName(table.name || '');
      setDesc(table.desc || '');
      setFields((table.fields || []).map(parseFieldDisplay));
      setDdlOpen(false);
      setDdlText('');
    }
  }, [open, table]);

  const updateField = (idx, key, value) =>
    setFields((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));

  const removeField = (idx) => setFields((prev) => prev.filter((_, i) => i !== idx));

  const addField = () =>
    setFields((prev) => [...prev, { name: '', type: 'VARCHAR(50)', comment: '' }]);

  // 解析粘贴的 DDL：取第一条 CREATE TABLE，回填表名（新增模式）/ 库名 / 备注 / 字段列表
  const applyDdl = () => {
    const parsed = parseDdlText(ddlText);
    if (!parsed.length) {
      toast.error('未解析到 CREATE TABLE 语句，请检查 DDL 内容');
      return;
    }
    const t = parsed[0];
    // 新增模式：允许 DDL 自动回填表名与库名（db.table 形式）；编辑模式不覆盖已有名称
    if (!table?.id) {
      if (t.name) setName(t.name);
      if (t.db && t.db !== '业务库') setDb(t.db);
    }
    if (t.desc) setDesc(t.desc);
    if (t.fields.length) {
      setFields(t.fields.map(parseFieldDisplay));
      toast.success(`已从 DDL 解析出 ${t.fields.length} 个字段并填充`);
    } else {
      toast.error('该建表语句中未解析到字段，请检查 DDL 格式');
    }
  };

  const handleSave = () => {
    if (!dbType.trim()) {
      toast.error('数据库类型不能为空');
      return;
    }
    if (!db.trim()) {
      toast.error('所属库不能为空');
      return;
    }
    if (!name.trim()) {
      toast.error('表名不能为空');
      return;
    }
    // 过滤掉字段名为空的行，避免产生无效字段
    const validFields = fields.filter((f) => f.name.trim());
    onSave({
      ...table,
      dbType: dbType.trim(),
      db: db.trim(),
      name: name.trim(),
      desc: desc.trim(),
      fields: validFields.map(buildFieldDisplay),
      fieldCount: validFields.length,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#0d1117] border-[#1f2733] text-gray-200 max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-white text-base">
            <PencilLine size={15} className="text-cyan-400" /> {table?.id ? `编辑表 · ${table?.name}` : '新增表'}
          </DialogTitle>
          <DialogDescription className="text-gray-500 text-xs">
            {table?.id
              ? '可修改数据库类型、所属库、表名、表备注，以及各字段；也可粘贴 DDL 快速覆盖字段列表。'
              : '填写表信息或直接粘贴 DDL 快速填充；保存后该表将归入所选的数据库类型与业务库分组。'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          {/* 第一行：数据库类型 + 所属库 + 表名 */}
          <div className="flex gap-2">
            <Input value={dbType}
              onChange={(e) => setDbType(e.target.value)}
              placeholder="类型，如：Doris"
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 text-xs font-mono w-32 shrink-0"
            />
            <Input value={db}
              onChange={(e) => setDb(e.target.value)}
              placeholder="所属库，如：bi_ads"
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 text-xs font-mono w-36 shrink-0"
            />
            <Input value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="表名"
              className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 text-xs font-mono flex-1 min-w-0"
            />
          </div>
          {/* 第二行：表备注独占一行 */}
          <Input value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="表备注 / 中文说明"
            className="bg-[#131a24] border-[#1f2733] text-gray-200 placeholder:text-gray-600 h-9 text-xs w-full"
          />

          {/* DDL 快速填充：所有新增 / 编辑表均可粘贴建表语句，一键解析回填 */}
          <div className="rounded-lg border border-[#1f2733] overflow-hidden">
            <button
              type="button"
              onClick={() => setDdlOpen((v) => !v)}
              className="w-full flex items-center gap-2 px-3 py-2 bg-[#10161f] hover:bg-[#1a2332] transition-colors text-left"
            >
              <ChevronRight size={13} className={`text-gray-500 transition-transform ${ddlOpen ? 'rotate-90' : ''}`} />
              <Code2 size={13} className="text-purple-400 shrink-0" />
              <span className="text-xs text-gray-300 flex-1">粘贴 DDL 快速填充（自动解析表名 / 备注 / 字段）</span>
              <span className="text-[10px] text-purple-300 bg-purple-500/10 border border-purple-500/30 px-1.5 rounded shrink-0">0 token</span>
            </button>
            {ddlOpen && (
              <div className="p-2 space-y-2">
                <textarea
                  value={ddlText}
                  onChange={(e) => setDdlText(e.target.value)}
                  rows={6}
                  spellCheck={false}
                  placeholder="粘贴 CREATE TABLE 语句，例如：&#10;CREATE TABLE bi_ads.ads_fact_daily_revenue (&#10;  order_id VARCHAR(32) COMMENT '订单ID',&#10;  revenue DECIMAL(18,2) COMMENT '实收金额'&#10;) COMMENT='每日订单营收事实表';"
                  className="w-full bg-[#131a24] border border-[#1f2733] rounded-lg p-2.5 text-[11px] font-mono text-cyan-200/90 leading-relaxed focus:outline-none focus:border-cyan-500/50 resize-none"
                />
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-gray-600">{ddlText.length} 字符 · 解析全程本地完成，不消耗任何模型 tokens</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!ddlText.trim()}
                    className="text-purple-300 hover:text-purple-200 hover:bg-purple-500/10 border border-purple-500/30 h-7 text-xs"
                    onClick={applyDdl}
                  >
                    <Wand2 size={13} className="mr-1" /> 解析并填充
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] text-gray-500 flex items-center gap-1">
              <AlignLeft size={11} className="text-amber-400" /> 字段列表（{fields.length} 个）
            </p>
            <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
              {fields.map((f, i) => (
                <FieldRow key={i}
                  field={f}
                  index={i}
                  onChange={updateField}
                  onRemove={removeField}
                />
              ))}
              {fields.length === 0 && (
                <p className="text-xs text-gray-600 text-center py-4">暂无字段，点击下方按钮添加</p>
              )}
            </div>
            <Button variant="ghost"
              size="sm"
              onClick={addField}
              className="text-cyan-300 hover:text-cyan-200 hover:bg-cyan-500/10 border border-cyan-500/30 h-7 text-xs"
            >
              <Plus size={13} className="mr-1" /> 添加字段
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1 text-[11px] text-gray-600">
            <HardDrive size={11} className="text-amber-400/70" /> 保存后该表将归入「{dbType.trim() || DEFAULT_DB_TYPE} / {db.trim() || '业务库'}」分组
          </span>
          <div className="flex justify-end gap-2">
            <Button variant="ghost"
              size="sm"
              className="text-gray-400 hover:text-gray-200 h-8 text-xs"
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <Button size="sm"
              className="bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 border border-cyan-500/40 h-8 text-xs"
              onClick={handleSave}
            >
              <Save size={13} className="mr-1" /> {table?.id ? '保存修改' : '创建表'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default TableEditDialog;
