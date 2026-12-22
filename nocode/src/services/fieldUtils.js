// 字段工具：在「展示串」与「结构化字段」之间互转
// 展示串格式（与 DDL 解析器保持一致）：`字段名 类型 -- 备注`
// 例如：`order_id VARCHAR(32) -- 订单ID`

// 把展示串解析为 { name, type, comment } 结构，便于在编辑弹窗中分别修改
export const parseFieldDisplay = (display = '') => {
  const [left, ...rest] = String(display).split(' -- ');
  const comment = rest.join(' -- ');
  const spaceIdx = left.indexOf(' ');
  const name = spaceIdx === -1 ? left : left.slice(0, spaceIdx);
  const type = spaceIdx === -1 ? '' : left.slice(spaceIdx + 1);
  return { name: name.trim(), type: type.trim(), comment: comment.trim() };
};

// 把 { name, type, comment } 结构还原为展示串，供 Schema / 提示词渲染使用
export const buildFieldDisplay = ({ name = '', type = '', comment = '' } = {}) => {
  const base = `${name.trim()} ${type.trim()}`.trim();
  return comment.trim() ? `${base} -- ${comment.trim()}` : base;
};
