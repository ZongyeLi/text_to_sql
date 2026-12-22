// 纯前端 DDL 解析器：把用户上传的 DDL 内容（CREATE TABLE 语句）
// 解析为前端统一的 Schema 结构。全程本地正则解析，不调用任何大模型接口，
// 因此解析过程 0 token 消耗。

// 需要跳过的约束/索引行关键字（它们不是字段）
const SKIP_KEYWORDS = ['PRIMARY', 'UNIQUE', 'KEY', 'INDEX', 'CONSTRAINT', 'FOREIGN', 'FULLTEXT', 'SPATIAL'];

// 按顶层括号深度切分字段定义，避免 DECIMAL(18,2) 内的逗号被误切
const splitTopLevel = (body) => {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of body) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur);
  return parts;
};

// 解析单个字段行：提取字段名、类型、COMMENT 注释
const parseFieldLine = (line) => {
  const trimmed = line.trim().replace(/,\s*$/, '');
  if (!trimmed) return null;
  const tokens = trimmed.match(/^(`[^`]+`|"[^"]+"|\S+)\s+(.+)$/);
  if (!tokens) return null;
  const name = tokens[1].replace(/[`"]/g, '');
  if (SKIP_KEYWORDS.some((k) => name.toUpperCase() === k)) return null;
  const typeMatch = tokens[2].match(/^([a-zA-Z]+(?:\s*\([^)]*\))?)/);
  const commentMatch = trimmed.match(/COMMENT\s+'((?:[^'\\]|\\.)*)'/i);
  const type = typeMatch ? typeMatch[1].replace(/\s+/g, '') : '';
  const comment = commentMatch ? commentMatch[1].replace(/\\'/g, "'") : '';
  const display = `${name} ${type}${comment ? ` -- ${comment}` : ''}`.trim();
  return { name, display };
};

// 解析整段 DDL 文本，返回 Schema 表数组
// 若表名形如 `db.table`，库名部分会写入 db 字段，用于按库分组展示
export const parseDdlText = (text) => {
  if (!text) return [];
  const tables = [];
  const createRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"']?([\w.$]+)[`"']?\s*\(/gi;
  let m;
  while ((m = createRe.exec(text))) {
    let depth = 1;
    let end = m.index + m[0].length;
    const bodyStart = end;
    while (end < text.length && depth > 0) {
      if (text[end] === '(') depth += 1;
      if (text[end] === ')') depth -= 1;
      end += 1;
    }
    const body = text.slice(bodyStart, end - 1);
    const tableComment = (text.slice(end, end + 300).match(/COMMENT\s*=?\s*'((?:[^'\\]|\\.)*)'/i) || [])[1] || '';
    const rawName = m[1];
    // 拆分库名与表名：`bi_ads.ads_fact` → 库 bi_ads，表 ads_fact；无前缀时归入默认库「业务库」
    const nameParts = rawName.split('.');
    const name = nameParts.pop();
    const db = nameParts.join('.') || '业务库';
    const fields = splitTopLevel(body)
      .map(parseFieldLine)
      .filter(Boolean)
      .map((f) => f.display);
    if (name && fields.length) {
      tables.push({
        id: tables.length + 1,
        db,
        name,
        desc: tableComment,
        fields,
        fieldCount: fields.length,
      });
    }
  }
  return tables;
};
