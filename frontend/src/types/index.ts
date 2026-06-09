/**
 * ============================================================
 * types/index.ts — 全局 TypeScript 类型定义
 * ============================================================
 *
 * 【用途】
 *   集中定义整个前端应用使用的所有数据类型和接口。
 *   后端 API 返回的数据结构、请求参数、业务实体都在这里定义。
 */

// ============================================================
// 用户相关
// ============================================================

/**
 * 用户角色枚举
 * PARENT - 家长端：可查看儿童位置、导航、聊天、绑定儿童
 * CHILD  - 儿童端：自动上报位置、与家长聊天
 */
// 导出 const UserRole = {
export const UserRole = {
  // 执行 PARENT: 'PARENT',
  PARENT: 'PARENT',
  // 执行 CHILD: 'CHILD',
  CHILD: 'CHILD',
// 执行 } as const;
} as const;
// 导出 type UserRole = (typeof UserRole)[keyof typeof U
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

/**
 * 用户信息（登录成功后由后端返回）
 * 注意：phone 字段已脱敏处理，格式为 ***XXXX
 */
// 导出 interface User {
export interface User {
  id: number; // 用户 ID（数据库自增主键）
  phone: string; // 手机号（脱敏，格式：***1234）
  nickname: string; // 昵称（注册时自动生成：家长1234 / 宝贝1234）
  role: UserRole; // 角色（PARENT / CHILD）
  avatar?: string; // 头像 URL（可选）
  createdAt: string; // 注册时间（ISO 格式）
// 结束代码块
}

// ============================================================
// 认证相关
// ============================================================

/**
 * 登录成功响应（双 Token 机制）
 * - accessToken：短期令牌（2小时），用于访问受保护接口
 * - refreshToken：长期令牌（7天），用于刷新 accessToken
 */
// 导出 interface LoginResponse {
export interface LoginResponse {
  // 执行 accessToken: string;
  accessToken: string;
  // 执行 refreshToken: string;
  refreshToken: string;
  // 执行 user: User;
  user: User;
// 结束代码块
}

/**
 * 刷新 Token 响应（Access Token 过期时调用 /auth/refresh）
 */
// 导出 interface RefreshResponse {
export interface RefreshResponse {
  // 执行 accessToken: string;
  accessToken: string;
// 结束代码块
}

/**
 * 发送短信验证码请求参数
 */
// 导出 interface SmsRequest {
export interface SmsRequest {
  phone: string; // 手机号
  captchaId?: string; // 人机验证ID（防止短信接口被刷）
// 结束代码块
}

/**
 * 登录请求参数
 * 系统使用手机号 + 短信验证码登录，未注册则自动注册
 */
// 导出 interface LoginRequest {
export interface LoginRequest {
  phone: string; // 手机号
  code: string; // 6位短信验证码
  role: UserRole; // 登录角色（家长端 / 儿童端，同一手机号两个角色相互独立）
// 结束代码块
}

// ============================================================
// 位置相关
// ============================================================

/**
 * 儿童位置信息
 * 儿童端上报 → 后端存储 → 家长端查询
 */
// 导出 interface Location {
export interface Location {
  userId: number; // 上报位置的儿童用户 ID
  latitude: number; // 纬度（WGS84 坐标系）
  longitude: number; // 经度（WGS84 坐标系）
  address?: string; // 地址文字描述（可选）
  timestamp?: string; // 上报时间（后端返回，ISO 格式，可选）
// 结束代码块
}

// ============================================================
// 聊天相关
// ============================================================

/**
 * 聊天消息（家长与儿童之间的即时通讯）
 * 通过 WebSocket 实时发送，同时持久化到数据库
 */
// 导出 interface ChatMessage {
export interface ChatMessage {
  id: string; // 消息唯一 ID（数据库自增，转字符串）
  senderId: number; // 发送者用户 ID
  senderName: string; // 发送者昵称（用于显示）
  receiverId: number; // 接收者用户 ID
  content: string; // 消息内容
  type: 'TEXT' | 'LOCATION' | 'IMAGE'; // 消息类型（目前只用 TEXT）
  timestamp: string; // 发送时间（ISO 格式）
// 结束代码块
}

// ============================================================
// 地图导航相关
// ============================================================

/**
 * 高德地图导航模式
 * driving - 驾车导航
 * walking - 步行导航
 */
// 导出 type NavigationMode = 'driving' | 'walking';
export type NavigationMode = 'driving' | 'walking';

// ============================================================
// API 通用响应
// ============================================================

/**
 * 后端 API 统一响应格式
 * 所有接口都遵循此格式，code=200 表示成功
 * @template T 响应数据的具体类型
 */
// 导出 interface ApiResponse<T = unknown> {
export interface ApiResponse<T = unknown> {
  code: number; // 状态码（200=成功，400=参数错误，401=未认证，500=服务错误）
  message: string; // 提示信息（成功时为 'success'，失败时为错误描述）
  data: T; // 响应数据（失败时通常为 null）
// 结束代码块
}

// ============================================================
// 绑定关系相关
// ============================================================

/**
 * 绑定关系状态
 * PENDING  - 家长已发起申请，等待儿童确认
 * ACCEPTED - 儿童已同意，绑定正式生效。只有这个状态才能查位置/聊天
 * REJECTED - 儿童拒绝（但实际代码里拒绝会直接删除记录）
 */
// 导出 type BindStatus = 'PENDING' | 'ACCEPTED' | 'REJE
export type BindStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';

/**
 * 家长绑定儿童的关系记录（家长端视角）
 * 家长可绑定多个儿童，通过儿童手机号建立关联
 */
// 导出 interface Bindable {
export interface Bindable {
  id: number; // 绑定记录 ID
  parentId: number; // 家长用户 ID
  childId: number; // 儿童用户 ID
  childNickname: string; // 儿童昵称（用于显示）
  childPhone: string; // 儿童手机号（脱敏，格式：***1234）
  status?: BindStatus; // 绑定状态（/children 接口默认只返 ACCEPTED）
  createdAt?: string; // 申请发起时间
// 结束代码块
}

/**
 * 家长绑定关系记录（儿童端视角）
 * 儿童可查看哪些家长绑定了自己
 */
// 导出 interface ParentBind {
export interface ParentBind {
  id: number; // 绑定记录 ID
  parentId: number; // 家长用户 ID
  childId: number; // 儿童用户 ID
  parentNickname: string; // 家长昵称（用于显示）
  parentPhone: string; // 家长手机号（脱敏）
  status?: BindStatus; // 绑定状态
  // 执行 createdAt?: string;
  createdAt?: string;
// 结束代码块
}

/**
 * 待确认的绑定申请（儿童端视角）
 * 家长发起绑定后，儿童看到的未处理申请列表（status=PENDING）
 */
// 导出 interface PendingBindRequest {
export interface PendingBindRequest {
  id: number; // 绑定记录 ID，accept/reject 时需要
  // 执行 parentId: number;
  parentId: number;
  // 执行 childId: number;
  childId: number;
  // 执行 parentNickname: string;
  parentNickname: string;
  parentPhone: string; // 脱敏家长手机号
  createdAt: string; // 申请时间
// 结束代码块
}

// ============================================================
// AI 对话相关
// ============================================================

/**
 * AI 对话消息（多轮对话历史）
 * role='user' 表示用户发送，role='assistant' 表示 AI 回复
 */
// 导出 interface AiMessage {
export interface AiMessage {
  role: 'user' | 'assistant'; // 消息角色
  content: string; // 消息内容
  timestamp?: string; // 时间戳（可选，本地显示用）
// 结束代码块
}

// ============================================================
// 语音 / 视频通话相关
// ============================================================

/**
 * 通话类型
 * voice - 仅语音（麦克风）
 * video - 视频（摄像头 + 麦克风）
 */
// 导出 type CallType = 'voice' | 'video';
export type CallType = 'voice' | 'video';

/**
 * 通话状态机
 * idle      - 空闲，未发起通话
 * calling   - 呼叫中（等待对方接听）
 * connected - 已接通，正在通话
 * ended     - 通话结束
 */
// 导出 type CallState = 'idle' | 'calling' | 'connected
export type CallState = 'idle' | 'calling' | 'connected' | 'ended';
