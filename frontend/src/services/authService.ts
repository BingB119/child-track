/**
 * ============================================================
 * authService.ts — 认证相关 API
 * ============================================================
 *
 * 【用途】
 *   封装所有与用户认证相关的 HTTP 请求，供登录页面调用。
 *
 * 【实现的功能】
 *   1. 发送短信验证码（支持开发模式直接返回验证码）
 *   2. 手机号 + 验证码登录（未注册自动创建账号）
 *   3. 获取当前登录用户信息
 *   4. 退出登录（后端无状态，前端清除 Token 即可）
 */

import request from '../utils/request';
import type { ApiResponse, LoginRequest, LoginResponse, SmsRequest } from '../types';

/**
 * 发送短信验证码
 * - 有 Spug 模板ID 时：调用 Spug 推送助手发送真实短信
 * - 无模板ID（开发模式）时：验证码打印到后端控制台，
 *   响应中包含 devCode 字段方便开发调试
 */
export function sendSmsCode(data: SmsRequest): Promise<ApiResponse<{ devCode?: string } | null>> {
  return request.post('/auth/sms/send', data);
}

/**
 * 手机号 + 验证码登录/注册
 * - 手机号已注册：直接登录，返回双 Token
 * - 手机号未注册：自动创建账号，返回双 Token
 * - 同一手机号可分别以家长端和儿童端注册（role 不同则是两个独立账号）
 */
export function loginByPhone(data: LoginRequest): Promise<ApiResponse<LoginResponse>> {
  return request.post('/auth/login', data);
}

/** 开发虚拟登录：免短信验证码（仅开发环境后端开启时可用） */
export function devLoginByPhone(data: Omit<LoginRequest, 'code'>): Promise<ApiResponse<LoginResponse>> {
  return request.post('/auth/dev-login', data);
}

/**
 * 获取当前登录用户的详细信息
 * 需要携带有效的 Access Token（由 request.ts 拦截器自动附加）
 */
export function getCurrentUser(): Promise<ApiResponse> {
  return request.get('/auth/me');
}

/**
 * 退出登录（通知后端，前端同时清除 Token）
 * 后端采用无状态 JWT，实际登出主要靠前端清除 localStorage
 */
export function logout(): Promise<ApiResponse> {
  return request.post('/auth/logout');
}

/** 更新当前用户昵称/头像 */
export function updateProfile(data: {
  nickname?: string;
  avatar?: string;
}): Promise<ApiResponse> {
  return request.patch('/auth/profile', data);
}
