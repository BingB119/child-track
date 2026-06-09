/**
 * =============================================================================
 * 文件：websocket/chat.js
 * 用途：WebSocket 实时通道 — 聊天消息 + WebRTC 通话信令
 *
 * 【答辩可讲】
 *   1. 连接地址 ws://host/ws/chat?token=JWT（浏览器 WS 不便带 Header，故 token 放 query）
 *   2. 握手阶段验 JWT，失败直接 401 断开
 *   3. 在线用户 Map<userId, WebSocket>，同用户新连接会踢旧连接
 *   4. 消息分两类：CALL_* 信令只转发不存库；普通聊天 INSERT 后推送给对端
 *   5. 每条消息前都调 areUsersBound，未绑定不能通信
 * =============================================================================
 */

const { WebSocketServer } = require('ws');
const url = require('url');
const { verifyAccessToken } = require('../utils/jwt');
const { areUsersBound } = require('../utils/bindCheck');
const db = require('../config/database');

/** 当前在线用户的 WebSocket 连接表：key = 用户 id，value = ws 实例 */
const onlineClients = new Map();

/** WebRTC 信令类型：走「只转发、不存库」分支 */
const SIGNAL_TYPES = ['CALL_OFFER', 'CALL_ANSWER', 'CALL_ICE', 'CALL_HANGUP', 'CALL_REJECT'];

/** 单条聊天内容最大长度，防止恶意超长消息 */
const MAX_CONTENT_LENGTH = 2000;

/**
 * 挂载 WebSocket 到已有 HTTP Server（与 Express 共用 8080 端口）
 * @param {import('http').Server} server - app.js 里 createServer 得到的 server
 */
function setupWebSocket(server) {
  // noServer: true 表示不由 ws 自己 listen，而是手动处理 HTTP Upgrade
  const wss = new WebSocketServer({ noServer: true });

  // ── 握手升级：普通 HTTP 请求升级为 WebSocket ──
  server.on('upgrade', (req, socket, head) => {
    const { pathname, query } = url.parse(req.url, true);

    // 只接受 /ws/chat 路径，其它 upgrade 请求直接断开
    if (pathname !== '/ws/chat') {
      socket.destroy();
      return;
    }

    // 从 URL 参数取 JWT（前端 connect 时拼在 ?token= 后面）
    const token = query.token;
    if (!token) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    // 验证 Access Token 签名与过期时间
    const payload = verifyAccessToken(token);
    if (!payload) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    // 确认用户仍在数据库中存在（防 Token 有效但用户已删）
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId);
    if (!user) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    // 鉴权通过，完成 WebSocket 握手，并把 user 挂在 ws 上供后续消息使用
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.user = user;
      wss.emit('connection', ws, req);
    });
  });

  // ── 连接建立：登记在线、绑定事件 ──
  wss.on('connection', (ws) => {
    const userId = ws.user.id;

    // 同一用户若已有旧连接（多标签页），关闭旧连接，只保留最新一条
    const prev = onlineClients.get(userId);
    if (prev && prev !== ws && prev.readyState === 1) {
      prev.close();
    }
    onlineClients.set(userId, ws);
    console.log(`[WS] 用户上线: ${userId} (${ws.user.nickname})`);

    // 收到客户端 JSON 消息
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'PING') {
          ws.send(JSON.stringify({ type: 'PONG', ts: Date.now() }));
          return;
        }
        if (msg.type === 'PONG') {
          return;
        }
        handleMessage(ws, msg);
      } catch (e) {
        console.error('[WS] 消息解析失败:', e.message);
      }
    });

    // 连接关闭：从在线表移除
    ws.on('close', () => {
      if (onlineClients.get(userId) === ws) {
        onlineClients.delete(userId);
      }
      console.log(`[WS] 用户离线: ${userId}`);
    });

    ws.on('error', (err) => {
      console.error(`[WS] 错误 userId=${userId}:`, err.message);
      if (onlineClients.get(userId) === ws) {
        onlineClients.delete(userId);
      }
    });
  });
}

/**
 * 向指定用户推送消息（聊天或信令）
 * @returns {boolean} 对端在线且发送成功为 true
 */
function sendToUser(userId, payload) {
  const receiverWs = onlineClients.get(Number(userId));
  // readyState === 1 表示 OPEN 状态
  if (receiverWs && receiverWs.readyState === 1) {
    receiverWs.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
    return true;
  }
  return false;
}

/**
 * 处理客户端发来的单条消息（聊天 or 信令）
 */
function handleMessage(ws, msg) {
  const receiverId = Number(msg.receiverId);
  if (!Number.isInteger(receiverId) || receiverId <= 0) return;

  const senderId = ws.user.id;

  // 安全：必须先有「已确认」的亲子绑定，否则拒绝（HTTP 与 WS 同一套规则）
  if (!areUsersBound(senderId, receiverId)) {
    ws.send(JSON.stringify({
      type: 'ERROR',
      message: '未绑定关系，无法通信',
      receiverId,
    }));
    return;
  }

  // ── 分支 A：WebRTC 信令 — 透传，不写 chat_messages 表 ──
  if (SIGNAL_TYPES.includes(msg.type)) {
    const forwarded = sendToUser(receiverId, {
      type: msg.type,
      senderId,
      senderName: ws.user.nickname,
      receiverId,
      data: msg.data ?? null,
      callType: msg.callType ?? null,
    });
    if (forwarded) {
      console.log(`[WS] 信令透传: ${msg.type} ${senderId} -> ${receiverId}`);
    } else {
      // 被叫不在线：通知主叫 CALL_UNAVAILABLE
      ws.send(JSON.stringify({ type: 'CALL_UNAVAILABLE', receiverId }));
    }
    return;
  }

  // ── 分支 B：普通聊天 — 入库 + 推在线对端 ──
  const content = typeof msg.content === 'string' ? msg.content.trim() : '';
  const type = msg.type || 'TEXT';
  if (!content || content.length > MAX_CONTENT_LENGTH) return;

  const info = db
    .prepare(
      `INSERT INTO chat_messages (sender_id, receiver_id, content, msg_type)
       VALUES (?, ?, ?, ?)`
    )
    .run(senderId, receiverId, content, type);

  const saved = db.prepare('SELECT * FROM chat_messages WHERE id = ?').get(info.lastInsertRowid);

  const payload = JSON.stringify({
    id: String(saved.id),
    senderId,
    senderName: ws.user.nickname,
    receiverId,
    content,
    type,
    timestamp: saved.created_at,
  });

  sendToUser(receiverId, payload);
  // 回显给发送方，聊天列表可实时更新（含通话记录）
  sendToUser(senderId, payload);
}

/** 推送单条消息删除（双方在线时实时同步） */
function notifyMessageDelete(userIdA, userIdB, messageId) {
  const payload = {
    type: 'MESSAGE_DELETE',
    messageId: String(messageId),
    peerUserId: userIdB,
  };
  sendToUser(userIdA, payload);
  sendToUser(userIdB, { ...payload, peerUserId: userIdA });
}

/** 推送清空会话（双方在线时实时同步） */
function notifyChatClear(userIdA, userIdB) {
  const payloadA = { type: 'CHAT_CLEAR', peerUserId: userIdB };
  const payloadB = { type: 'CHAT_CLEAR', peerUserId: userIdA };
  sendToUser(userIdA, payloadA);
  sendToUser(userIdB, payloadB);
}

module.exports = { setupWebSocket, notifyMessageDelete, notifyChatClear };
