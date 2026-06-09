/**
 * =============================================================================
 * database.js — SQLite 初始化（答辩：讲表结构设计）
 * =============================================================================
 *
 * 【四张核心表】
 *   users              — phone_hash+role 唯一，同号可有两个角色
 *   parent_child_binds — status: PENDING / ACCEPTED
 *   child_locations    — 每次上报 INSERT，查最新用 ORDER BY DESC LIMIT 1
 *   chat_messages      — 聊天持久化，配合 WebSocket 实时推送
 *
 * 【技术】sql.js 纯 JS SQLite，数据文件 backend-node/data/childtrack.db
 * =============================================================================
 */
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');

const DB_PATH = path.join(__dirname, '..', '..', 'data', 'childtrack.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

let db = null;
let ready = false;

// 初始化 Promise
const initPromise = (async () => {
  const SQL = await initSqlJs();

  // 若已有数据库文件则加载，否则新建
  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  // ── 用户表：同一手机号可分别注册家长、儿童（phone_hash + role 联合唯一）──
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      phone_hash  TEXT    NOT NULL,
      phone_tail  TEXT    NOT NULL,
      nickname    TEXT    NOT NULL,
      role        TEXT    NOT NULL CHECK(role IN ('PARENT','CHILD')),
      avatar      TEXT    DEFAULT '',
      created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
      updated_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
      UNIQUE(phone_hash, role)
    )
  `);

  // ── 亲子绑定表：status 待确认 PENDING / 已确认 ACCEPTED ──
  db.run(`
    CREATE TABLE IF NOT EXISTS parent_child_binds (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      parent_id   INTEGER NOT NULL,
      child_id    INTEGER NOT NULL,
      status      TEXT    NOT NULL DEFAULT 'PENDING'
                          CHECK(status IN ('PENDING','ACCEPTED','REJECTED')),
      created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
      updated_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
      UNIQUE(parent_id, child_id),
      FOREIGN KEY (parent_id) REFERENCES users(id),
      FOREIGN KEY (child_id)  REFERENCES users(id)
    )
  `);

  // ---- 旧表迁移：如果 status/updated_at 列不存在则 ALTER 添加 ----
  // （特别针对已经存在 parent_child_binds 数据但没有 status 字段的旧库）
  try {
    const cols = db.exec('PRAGMA table_info(parent_child_binds)');
    const columnNames = cols[0] ? cols[0].values.map((r) => r[1]) : [];
    if (!columnNames.includes('status')) {
      // SQLite 不支持直接加带 CHECK 的列，所以简化为无约束默认值
      db.run(`ALTER TABLE parent_child_binds ADD COLUMN status TEXT NOT NULL DEFAULT 'ACCEPTED'`);
      console.log('[DB] 迁移：parent_child_binds 新增 status 字段，存量数据默认 ACCEPTED');
    }
    if (!columnNames.includes('updated_at')) {
      db.run(`ALTER TABLE parent_child_binds ADD COLUMN updated_at TEXT`);
      db.run(`UPDATE parent_child_binds SET updated_at = created_at WHERE updated_at IS NULL`);
      console.log('[DB] 迁移：parent_child_binds 新增 updated_at 字段');
    }
  } catch (e) {
    console.warn('[DB] parent_child_binds 迁移跳过：', e.message);
  }

  // ── 儿童位置流水：每次上报 INSERT；查最新 ORDER BY reported_at DESC LIMIT 1 ──
  db.run(`
    CREATE TABLE IF NOT EXISTS child_locations (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL,
      latitude    REAL    NOT NULL,
      longitude   REAL    NOT NULL,
      address     TEXT    DEFAULT '',
      reported_at TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  db.run(`
    CREATE INDEX IF NOT EXISTS idx_location_user_time
      ON child_locations(user_id, reported_at DESC)
  `);

  // ── 聊天记录：WebSocket 收到 TEXT 时 INSERT；历史接口 HTTP 分页查询 ──
  db.run(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_id   INTEGER NOT NULL,
      receiver_id INTEGER NOT NULL,
      content     TEXT    NOT NULL,
      msg_type    TEXT    NOT NULL DEFAULT 'TEXT',
      created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (sender_id)   REFERENCES users(id),
      FOREIGN KEY (receiver_id) REFERENCES users(id)
    )
  `);

  db.run(`
    CREATE INDEX IF NOT EXISTS idx_chat_pair
      ON chat_messages(sender_id, receiver_id, created_at DESC)
  `);

  // ── 前端错误监控持久化 ──
  db.run(`
    CREATE TABLE IF NOT EXISTS error_logs (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      type        TEXT    NOT NULL DEFAULT 'unknown',
      message     TEXT    NOT NULL,
      stack       TEXT,
      url         TEXT    NOT NULL,
      line        INTEGER,
      col         INTEGER,
      user_id     INTEGER,
      user_agent  TEXT,
      reported_at TEXT    NOT NULL,
      received_at TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
    )
  `);

  db.run(`
    CREATE INDEX IF NOT EXISTS idx_error_logs_time
      ON error_logs(received_at DESC)
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS refresh_sessions (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL,
      token_hash  TEXT    NOT NULL UNIQUE,
      expires_at  TEXT    NOT NULL,
      revoked     INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  db.run(`
    CREATE INDEX IF NOT EXISTS idx_refresh_sessions_user
      ON refresh_sessions(user_id, revoked)
  `);

  persist();
  ready = true;
  console.log('[DB] SQLite (sql.js) 初始化完成');
})();

// ----- 持久化到磁盘 -----
function persist() {
  if (!db) return;
  const data = db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

// 每 30 秒自动持久化
setInterval(() => { if (ready) persist(); }, 30_000);

// 进程退出时持久化
process.on('exit', () => persist());
process.on('SIGINT', () => { persist(); process.exit(0); });
process.on('SIGTERM', () => { persist(); process.exit(0); });

// ============== 封装查询方法（兼容 better-sqlite3 风格 API）==============

/**
 * 将 sql.js 的查询结果（columns + values）转为对象数组
 */
function toObjects(result) {
  if (!result || result.length === 0) return [];
  const { columns, values } = result[0];
  return values.map((row) => {
    const obj = {};
    columns.forEach((col, i) => { obj[col] = row[i]; });
    return obj;
  });
}

const dbHelper = {
  /** 等待数据库就绪 */
  ready: initPromise,

  /**
   * prepare(sql) 返回一个模拟 statement 的对象
   */
  prepare(sql) {
    return {
      /** 查询返回第一行 */
      get(...params) {
        const result = db.exec(sql, params);
        const rows = toObjects(result);
        return rows[0] || undefined;
      },
      /** 查询返回所有行 */
      all(...params) {
        const result = db.exec(sql, params);
        return toObjects(result);
      },
      /** 执行写操作，返回 { lastInsertRowid, changes } */
      run(...params) {
        db.run(sql, params);
        const lastId = db.exec('SELECT last_insert_rowid() AS id');
        const changes = db.getRowsModified();
        const lastInsertRowid = lastId[0]?.values[0]?.[0] ?? 0;
        persist(); // 写操作后立即持久化
        return { lastInsertRowid, changes };
      },
    };
  },
};

module.exports = dbHelper;
