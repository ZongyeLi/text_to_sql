// Schema 三层分组工具：数据库类型（如 Doris / MySQL）→ 业务库 → 表

// 默认库名：未指定所属库的表统一归入「业务库」
export const DEFAULT_DB = '业务库';
// 默认数据库类型：未指定类型的库 / 表统一归入 Doris
export const DEFAULT_DB_TYPE = 'Doris';

// 读取某张表的数据库类型：优先表自身 dbType，其次库登记的类型，最后默认 Doris
export const resolveDbType = (table, dbTypeMap) =>
  table.dbType || dbTypeMap[table.db || DEFAULT_DB] || DEFAULT_DB_TYPE;

// 把平铺的表数组构建为「数据库类型 → 业务库 → 表」三层分组结构
// dbList 为库登记列表（[{ name, type }]），未登记的库按表数据自动补充分组
export const buildTypeGroups = (tables = [], dbList = []) => {
  // 库名 → 数据库类型 映射
  const dbTypeMap = {};
  dbList.forEach((d) => {
    dbTypeMap[d.name] = d.type || DEFAULT_DB_TYPE;
  });

  const groups = [];
  const seenTypes = new Set();

  const pushType = (type) => {
    if (seenTypes.has(type)) return;
    seenTypes.add(type);
    const dbs = [];
    const seenDbs = new Set();
    const pushDb = (db) => {
      if (seenDbs.has(db)) return;
      seenDbs.add(db);
      // 只收集「属于该库且类型匹配」的表，避免同名库跨类型串组
      dbs.push({
        db,
        tables: tables.filter(
          (t) => (t.db || DEFAULT_DB) === db && resolveDbType(t, dbTypeMap) === type
        ),
      });
    };
    // 先按登记顺序补齐空库，再补充实际出现的库
    dbList.filter((d) => (d.type || DEFAULT_DB_TYPE) === type).forEach((d) => pushDb(d.name));
    tables.forEach((t) => pushDb(t.db || DEFAULT_DB));
    groups.push({ type, dbs });
  };

  // 登记过的类型优先按登记顺序展示
  dbList.map((d) => d.type || DEFAULT_DB_TYPE).forEach(pushType);
  tables.forEach((t) => pushType(resolveDbType(t, dbTypeMap)));
  return groups;
};
