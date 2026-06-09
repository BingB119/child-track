/**
 * ============================================================
 * locationService.ts — 位置上报与绑定关系 API
 * ============================================================
 *
 * 【答辩要点】
 *   封装定位与绑定相关的 HTTP 调用，对应答辩稿第三节（双角色绑定）
 *   和第四节（定位与地图）。DashboardPage 等业务组件通过本文件
 *   访问后端，不直接拼 URL。
 *
 * 【模块划分】
 *   位置：儿童上报 GPS、家长查询最新位置
 *   绑定：发起/同意/拒绝/解绑、列表查询（含 PENDING 待确认）
 *
 * 【绑定状态说明】
 *   PENDING  — 家长已发起，等儿童确认
 *   ACCEPTED — 儿童已同意，可查看位置/聊天/通话
 *
 * 【权限】
 *   位置上报需 CHILD 角色；查位置、发起绑定需 PARENT 角色；
 *   后端 bindCheck 会二次校验绑定关系，非 ACCEPTED 一律拒绝。
 */

import request from '../utils/request';
import type { ApiResponse, Location } from '../types';

// ============================================================
// 位置相关 — 对应 backend-node/src/routes/location.js
// ============================================================

/**
 * 儿童端上报当前位置
 * 儿童端每 30 秒自动调用一次，将 GPS 坐标存入后端数据库
 * 需要 CHILD 角色权限
 */
export function reportLocation(data: {
  latitude: number;
  longitude: number;
  address?: string;
  accuracy?: number;
}): Promise<ApiResponse> {
  return request.post('/location/report', data);
}

/**
 * 家长端查询指定儿童的最新位置
 * 返回儿童最近一次上报的位置信息
 * 需要 PARENT 角色权限 + 绑定关系验证
 * @param childId 儿童的用户 ID
 */
export function getChildLocation(childId: number): Promise<ApiResponse<Location>> {
  return request.get(`/location/child/${childId}`);
}

/** 家长端查询儿童位置轨迹（默认最近 24 小时） */
export function getChildLocationHistory(
  childId: number,
  params?: { hours?: number; limit?: number }
): Promise<ApiResponse<Location[]>> {
  const query = new URLSearchParams();
  if (params?.hours) query.set('hours', String(params.hours));
  if (params?.limit) query.set('limit', String(params.limit));
  const qs = query.toString();
  return request.get(`/location/history/${childId}${qs ? `?${qs}` : ''}`);
}

// ============================================================
// 绑定关系 — 对应 backend-node/src/routes/bindable.js
// 核心规则：家长发起 → 儿童确认 → ACCEPTED 后才可监护
// ============================================================

/** 家长端：全部绑定记录（含待儿童确认的 PENDING，用于列表展示不同状态） */
export function getBindChildrenAll(): Promise<ApiResponse> {
  return request.get('/bindable/children/all');
}

/**
 * 家长端绑定儿童（仅发起申请）
 * 通过儿童注册时使用的手机号发起绑定申请（status=PENDING）
 * 申请需儿童端点击同意后才会正式生效，家长才能看到其位置/聊天
 * 儿童必须已以"儿童端"角色注册过账号
 * @param data.childPhone 儿童注册的手机号
 */
export function bindChild(data: { childPhone: string }): Promise<ApiResponse> {
  return request.post('/bindable/bindChild', data);
}

/**
 * 儿童端：查询待确认的绑定申请列表（status=PENDING）
 * 儿童看到后可以逐条同意或拒绝
 */
export function getPendingBindRequests(): Promise<ApiResponse> {
  return request.get('/bindable/pending');
}

/**
 * 儿童端：同意家长的绑定申请
 * status PENDING → ACCEPTED，绑定正式生效
 * @param bindId 绑定记录 ID（从 /pending 接口返回的 id）
 */
export function acceptBindRequest(bindId: number): Promise<ApiResponse> {
  return request.post(`/bindable/accept/${bindId}`);
}

/**
 * 儿童端：拒绝家长的绑定申请
 * 后端会直接删除该记录，家长可重新发起申请
 */
export function rejectBindRequest(bindId: number): Promise<ApiResponse> {
  return request.post(`/bindable/reject/${bindId}`);
}

/**
 * 家长端解绑儿童
 * 解绑后家长将无法再查看该儿童的位置
 * @param childId 要解绑的儿童用户 ID
 */
export function unbindChild(childId: number): Promise<ApiResponse> {
  return request.delete(`/bindable/unbind/${childId}`);
}

/**
 * 儿童端获取已绑定自己的家长列表
 * 儿童可以查看哪些家长绑定了自己，用于选择聊天对象
 */
export function getBindParents(): Promise<ApiResponse> {
  return request.get('/bindable/parents');
}
