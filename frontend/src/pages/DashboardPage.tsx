/**
 * =============================================================================
 * DashboardPage.tsx — 主控制台（答辩核心页面）
 * =============================================================================
 *
 * 【模块职责】
 *   登录后的唯一主页。根据 user.role 分为两套 UI：
 *   - 家长 PARENT：儿童列表、地图、聊天、AI、绑定/解绑、接收儿童位置
 *   - 儿童 CHILD：家长列表、聊天、AI、待确认绑定、自动上报位置
 *
 * 【答辩可按下面模块讲】
 *   1. 来电监听 — globalSignalBus 收 CALL_OFFER，弹 IncomingCallModal
 *   2. 绑定列表 — getBindChildrenAll / getBindParents / pending 申请
 *   3. 儿童 30s 上报 — 高德定位优先，浏览器 GPS 兜底，WGS84→GCJ-02
 *   4. 家长拉位置 — getChildLocation(childId)，注意用 childId 不是 bind.id
 *   5. 绑定/解绑 — bindChild、accept/reject、unbind
 *   6. 右侧内容 — activeMenu 切换 map | chat | ai
 *
 * 【依赖子组件】
 *   MapComponent / ChatPanel / AiChatPanel / IncomingCallModal / MobileServerSettings
 * =============================================================================
 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { translateApiMessage } from '../i18n/translateApi';
import {
  Layout,
  Menu,
  Card,
  Button,
  Avatar,
  Typography,
  Modal,
  Drawer,
  Input,
  App,
  Tag,
  Empty,
  Badge,
} from 'antd';
import {
  EnvironmentOutlined,
  MessageOutlined,
  UserOutlined,
  LogoutOutlined,
  PlusOutlined,
  DeleteOutlined,
  ReloadOutlined,
  RobotOutlined,
  TeamOutlined,
  MenuOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../store/AuthContext';
import {
  getBindChildrenAll,
  bindChild,
  unbindChild,
  getChildLocation,
  getChildLocationHistory,
  reportLocation,
  getBindParents,
  getPendingBindRequests,
  acceptBindRequest,
  rejectBindRequest,
} from '../services/locationService';
import { logout as logoutApi } from '../services/authService';
import { subscribeChatNavigate } from '../services/uiBus';
import { broadcastService } from '../services/broadcastService';
import { wgs84ToGcj02 } from '../utils/coord';
import AMapLoader from '@amap/amap-jsapi-loader';

/* eslint-disable @typescript-eslint/no-explicit-any */
const AMAP_KEY = import.meta.env.VITE_AMAP_KEY || 'YOUR_AMAP_KEY';
const AMAP_SECRET = import.meta.env.VITE_AMAP_SECRET || '';
import MapComponent from '../components/MapComponent';
import ChatPanel from '../components/ChatPanel';
import AiChatPanel from '../components/AiChatPanel';
import NotificationBell from '../components/NotificationBell';
import MobileServerSettings from '../components/MobileServerSettings';
import { ThemeSettingsPopoverButton } from '../components/ThemeSettings';
import IncomingCallModal from '../components/IncomingCallModal';
import ProfileSettings from '../components/ProfileSettings';
import {
  APP_CONTENT_HEIGHT,
  cardBodyStyle,
  MOBILE_BREAKPOINT,
  readMobileViewport,
} from '../constants/layout';
import { globalSignalBus } from '../services/chatService';
import { useTheme } from '../store/ThemeContext';
import { UserRole } from '../types';
import type { Bindable, ParentBind, Location, PendingBindRequest } from '../types';

const { Header, Sider, Content } = Layout;
const { Title, Text } = Typography;

/**
 * DashboardPage —主控制台
 *
 * 路由守卫已确保只有已登录用户才能访问此页面（ProtectedRoute 处理） */
const DashboardPage: React.FC = () => {
  const { message } = App.useApp();
  const { t } = useTranslation();
  const { user, logout, accessToken } = useAuth();
  const navigate = useNavigate();
  // 从主题 Context 读取暗色状态，用于动态设置组件背景色
  const { isDark } = useTheme();

  // 是否为家长端（基于 user.role）
  const isParent = user?.role === UserRole.PARENT;

  // ---- 页面状态----
  // 当前激活的菜单项（家长默认"地图"，儿童默认"聊天"）
  const [activeMenu, setActiveMenu] = useState(isParent ? 'map' : 'chat');

  // 家长端：全部绑定记录（含 PENDING）
  const [allChildBinds, setAllChildBinds] = useState<Bindable[]>([]);
  const children = allChildBinds.filter((b) => b.status === 'ACCEPTED' || !b.status);
  const pendingChildBinds = allChildBinds.filter((b) => b.status === 'PENDING');
  // 儿童端：绑定的家长列表
  const [parents, setParents] = useState<ParentBind[]>([]);
  // 儿童端：家长发起但尚未确认的绑定申请（status=PENDING）
  const [pendingRequests, setPendingRequests] = useState<PendingBindRequest[]>([]);

  // 家长端：当前选中查看的儿童
  const [selectedChild, setSelectedChild] = useState<Bindable | null>(null);
  // 儿童端：当前选中聊天的家长
  const [selectedParent, setSelectedParent] = useState<ParentBind | null>(null);

  // 家长端：当前选中儿童的位置数据
  const [childLocation, setChildLocation] = useState<Location | null>(null);
  const [locationTrail, setLocationTrail] = useState<
    Array<{ latitude: number; longitude: number }>
  >([]);

  // 绑定儿童弹窗状态
  const [bindModalOpen, setBindModalOpen] = useState(false);
  // 绑定儿童输入的手机号
  const [bindPhone, setBindPhone] = useState('');

  // 加载状态（获取位置时显示加载）
  const [loading, setLoading] = useState(false);

  // 移动端：侧栏作联系人抽屉；主导航走底部 Tab
  const [isMobile, setIsMobile] = useState(readMobileViewport);
  const [siderCollapsed, setSiderCollapsed] = useState(readMobileViewport);
  const [serverSettingsOpen, setServerSettingsOpen] = useState(false);

  // 儿童端位置上报定时器 ref（用于清理）
  const locationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const selectedChildIdRef = useRef<number | null>(null);

  // ---- 来电状态（收到 CALL_OFFER 时弹出来电弹窗）----
  const [incomingCall, setIncomingCall] = useState<{
    callType: 'voice' | 'video';
    callerName: string;
    callerId: number;
    offer: RTCSessionDescriptionInit;
  } | null>(null);
  const incomingCallRef = useRef(incomingCall);
  useEffect(() => {
    incomingCallRef.current = incomingCall;
  }, [incomingCall]);

  // ====== 来电监听：订阅WebRTC CALL_OFFER 信令 ======
  /**
   * 当用户收到CALL_OFFER 信令时，弹出来电弹窗。
   * WebSocket 由 ChatWsBridge 全局维持，这里只订阅信令总线。
   */
  useEffect(() => {
    if (!accessToken) return;

    const unsubscribe = globalSignalBus.subscribe((signal) => {
      if (signal.type === 'CALL_OFFER' && signal.data) {
        // 收到来电：保存来电信息，弹出来电弹窗
        setIncomingCall({
          callType: (signal.callType as 'voice' | 'video') || 'voice',
          callerName: signal.senderName,
          callerId: signal.senderId,
          offer: signal.data as RTCSessionDescriptionInit,
        });
      } else if (signal.type === 'CALL_HANGUP') {
        const current = incomingCallRef.current;
        if (current && signal.senderId === current.callerId) {
          setIncomingCall(null);
        }
      } else if (signal.type === 'CALL_REJECT') {
        const current = incomingCallRef.current;
        if (!current || signal.senderId === current.callerId) {
          setIncomingCall(null);
        }
      }
    });

    return unsubscribe;
  }, [accessToken]);

  // 通知铃铛点击 → 跳转聊天并选中联系人
  useEffect(() => {
    return subscribeChatNavigate((senderId, senderName) => {
      setActiveMenu('chat');
      if (isParent) {
        const child = children.find((c) => c.childId === senderId);
        if (child) {
          setSelectedChild(child);
        } else {
          setSelectedChild({
            childId: senderId,
            childNickname: senderName,
            status: 'ACCEPTED',
          } as Bindable);
        }
      } else {
        const parent = parents.find((p) => p.parentId === senderId);
        if (parent) {
          setSelectedParent(parent);
        } else {
          setSelectedParent({
            parentId: senderId,
            parentNickname: senderName,
          } as ParentBind);
        }
      }
      if (isMobile) setSiderCollapsed(true);
    });
  }, [isParent, children, parents, isMobile]);

  // ====== 家长端 加载绑定的儿童列表 ======
  /**
   * 通过 GET /api/bindable/children 获取该家长绑定的所有儿童
   * 只有家长才执行（isParent 守卫）
   */
  const loadChildren = useCallback(async () => {
    if (!isParent) return;
    try {
      const res = await getBindChildrenAll();
      if (res.code === 200) {
        const list = res.data as Bindable[];
        setAllChildBinds(list);
        const accepted = list.filter((b) => b.status === 'ACCEPTED' || !b.status);
        if (accepted.length > 0) {
          setSelectedChild((prev) => prev ?? accepted[0]);
        }
      }
    } catch {
      console.error('加载儿童列表失败');
    }
  }, [isParent]);

  // ====== 儿童端 加载绑定的家长列行======
  /**
   * 通过 GET /api/bindable/parents 获取该儿童被绑定的所有家长
   * 加载后自动选中第一个家长（方便直接聊天）
   * 只有儿童才执行（!isParent 守卫）
   */
  const loadParents = useCallback(async () => {
    if (isParent) return;
    try {
      const res = await getBindParents();
      if (res.code === 200) {
        const list = res.data as ParentBind[];
        setParents(list);
        // 自动选中第一个家长（避免儿童手动选择）
        if (list.length > 0 && !selectedParent) {
          setSelectedParent(list[0]);
        }
      }
    } catch {
      console.error('加载家长列表失败');
    }
  }, [isParent, selectedParent]);

  // ====== 儿童端 加载待确认的绑定申请 ======
  /**
   * 通过 GET /api/bindable/pending 获取所有 status=PENDING 的申请
   * 儿童点击"同意"后才会让该家长绑定关系生效
   */
  const loadPendingRequests = useCallback(async () => {
    if (isParent) return;
    try {
      const res = await getPendingBindRequests();
      if (res.code === 200) {
        setPendingRequests(res.data as PendingBindRequest[]);
      }
    } catch {
      console.error('加载绑定申请失败');
    }
  }, [isParent]);

  // 页面初始化：加载绑定关系列表
  useEffect(() => {
    loadChildren();
    loadParents();
    loadPendingRequests();
  }, [loadChildren, loadParents, loadPendingRequests]);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_BREAKPOINT);
    const syncViewport = () => {
      setIsMobile(mq.matches);
      if (mq.matches) setSiderCollapsed(true);
    };
    syncViewport();
    mq.addEventListener('change', syncViewport);
    return () => mq.removeEventListener('change', syncViewport);
  }, []);

  // 儿童端：每 15 秒轮询一次新的绑定申请，保证家长发起后能及时看到
  useEffect(() => {
    if (isParent) return;
    const timer = setInterval(loadPendingRequests, 15000);
    return () => clearInterval(timer);
  }, [isParent, loadPendingRequests]);

  // ====== 儿童端 同意 / 拒绝 绑定申请 ======
  const handleAcceptBind = async (bindId: number, parentName: string) => {
    try {
      const res = await acceptBindRequest(bindId);
      if (res.code === 200) {
        message.success(t('dashboard.acceptedBind', { name: parentName }));
        loadPendingRequests();
        loadParents();
      } else {
        message.error(translateApiMessage(res.message));
      }
    } catch {
      message.error(t('dashboard.operationFailed'));
    }
  };

  const handleRejectBind = async (bindId: number, parentName: string) => {
    Modal.confirm({
      title: t('dashboard.rejectTitle'),
      content: t('dashboard.rejectConfirm', { name: parentName }),
      okText: t('dashboard.reject'),
      okType: 'danger',
      cancelText: t('common.cancel'),
      onOk: async () => {
        try {
          const res = await rejectBindRequest(bindId);
          if (res.code === 200) {
            message.success(t('dashboard.rejectedBind'));
            loadPendingRequests();
          } else {
            message.error(translateApiMessage(res.message));
          }
        } catch {
          message.error(t('dashboard.operationFailed'));
        }
      },
    });
  };

  // ====== 跨页面实时通信：订阅BroadcastChannel 位置更新 ======
  /**
   * 家长端监听来自儿童端页面的位置更新广播
   * 当儿童端上报位置后，儿童端页面通过 BroadcastChannel 发出通知
   * 家长端页面收到后立即刷新当前选中儿童的位置   *
   * 实现原理：BroadcastChannel API 是浏览器原生跨标签页通信 API。
   *   同源同名 Channel 的所有页面都会收到消息。
   */
  useEffect(() => {
    if (isParent) {
      const unsubscribe = broadcastService.subscribe((msg) => {
        if (msg.type === 'LOCATION_UPDATE' && selectedChild) {
          // 只有更新的儿童是当前选中的儿童时才刷新
          if (msg.childId === selectedChild.childId) {
            console.info('[Broadcast] 收到位置更新，立即刷新');
            refreshChildLocation();
          }
        }
      });
      return unsubscribe;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isParent, selectedChild]);

  // ====== 儿童端 自动上报位置 ======
  /**
   * 实现逻辑：
   *   1. 检查是否为儿童端且用户已加载（!isParent && user）
   *   2. 调用 navigator.geolocation.getCurrentPosition 获取 GPS 坐标
   *   3. POST /api/location/report 上报坐标到后端
   *   4. 上报成功后，通过 BroadcastChannel 通知家长端页面刷新
   *   5. 每 30 秒重复上报一次（定时器）
   *
   * 错误处理：
   *   - 浏览器不支持 Geolocation API → 显示警告
   *   - 权限被拒绝（code=1）→ 提示用户在浏览器设置中允许定位
   *   - 位置不可用（code=2）→ 提示检查 GPS
   *   - 超时（code=3）→ 提示重试
   */
  useEffect(() => {
    console.info('[位置上报] 检查条以', {
      isParent,
      userRole: user?.role,
      userId: user?.id,
      hasUser: !!user,
    });

    // 必须是儿童端且用户已加载完成
    if (isParent || !user) {
      console.info('[位置上报] 条件不满足，跳过:', isParent ? '是家长端' : '用户未加载');
      return;
    }

    console.info('[位置上报] 当前是儿童端，启动位置上报');

    // 高德 AMap.Geolocation 实例（每次 doReport 复用）
    let amapGeo: any = null;
    let cancelled = false;

    // 提交到后端的统一方法
    const submit = async (
      lng: number,
      lat: number,
      accuracy: number,
      source: 'amap' | 'browser'
    ) => {
      if (cancelled) return;
      if (accuracy > 500) {
        console.warn(`[位置上报] 精度太低(${Math.round(accuracy)}m)，跳过本次上报`);
        return;
      }
      const location = {
        latitude: lat,
        longitude: lng,
        address: '',
        accuracy: Math.round(accuracy || 0),
      };
      console.info(`[位置上报] source=${source} 获取成功(GCJ-02):`, location);
      try {
        const res = await reportLocation(location);
        if (res.code === 200) {
          broadcastService.sendLocationUpdate(user.id, {
            ...location,
            userId: user.id,
            timestamp: new Date().toISOString(),
          });
        } else {
          console.error('[位置上报] 上报失败:', res.message);
        }
      } catch (err) {
        console.error('[位置上报] 失败:', err);
      }
    };

    // 备胎：浏览器原生 API + WGS84→GCJ-02 手工转换
    const fallbackBrowserGeo = () => {
      if (!navigator.geolocation) {
        message.warning(t('dashboard.locationUnsupported'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const [gcjLng, gcjLat] = wgs84ToGcj02(pos.coords.longitude, pos.coords.latitude);
          submit(gcjLng, gcjLat, pos.coords.accuracy || 0, 'browser');
        },
        (err) => {
          console.warn('[位置上报] 浏览器定位失败:', err.message, 'code:', err.code);
          if (err.code === 1) message.error(t('dashboard.locationDenied'));
          else if (err.code === 2) message.error(t('dashboard.locationUnavailable'));
          else if (err.code === 3) message.error(t('dashboard.locationTimeout'));
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    };

    // 优先用高德 AMap.Geolocation（国内精度更好，自动返回 GCJ-02）
    const doReport = () => {
      if (cancelled) return;
      if (amapGeo) {
        amapGeo.getCurrentPosition((status: string, result: any) => {
          if (status === 'complete' && result.position) {
            // result.position 是高德 LngLat（GCJ-02），accuracy 单位米
            const lng = result.position.lng ?? result.position.getLng?.();
            const lat = result.position.lat ?? result.position.getLat?.();
            const accuracy = result.accuracy ?? 0;
            submit(lng, lat, accuracy, 'amap');
          } else {
            console.debug('[位置上报] AMap 定位失败，回退浏览器原生 API:', result?.message);
            fallbackBrowserGeo();
          }
        });
      } else {
        fallbackBrowserGeo();
      }
    };

    // 加载高德 SDK + Geolocation 插件（整个页面生命周期内只加载一次）
    (window as any)._AMapSecurityConfig = { securityJsCode: AMAP_SECRET };
    AMapLoader.load({
      key: AMAP_KEY,
      version: '2.0',
      plugins: ['AMap.Geolocation'],
    })
      .then((AMap: any) => {
        if (cancelled) return;
        amapGeo = new AMap.Geolocation({
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0,
          // 关键：允许 IP 定位兼容低精度网络定位
          GeoLocationFirst: false,
          noIpLocate: 0,
          noGeoLocation: 0,
        });
        console.info('[位置上报] AMap.Geolocation 加载成功，使用高德定位');
        // 加载成功后立即展开首次上报
        doReport();
      })
      .catch((e: Error) => {
        console.warn('[位置上报] AMap 加载失败，回退浏览器定位:', e.message);
        // 加载失败时直接用浏览器原生 API
        doReport();
      });

    // 之后每 30 秒上报一次（首次上报在 AMap 加载成功或失败后由 doReport 触发）
    locationTimerRef.current = setInterval(doReport, 30000);

    // 组件卸载时清理定时器，避免内存泄漏
    return () => {
      console.info('[位置上报] 清理定时器');
      cancelled = true;
      if (locationTimerRef.current) {
        clearInterval(locationTimerRef.current);
      }
    };
  }, [isParent, user]);

  // ====== 家长端 获取选中儿童的位置======
  /**
   * 通过 GET /api/location/child/:childId 获取儿童最新上报的位置
   * 后端校验绑定关系后返回位置数据
   */
  const refreshChildLocation = useCallback(async () => {
    if (!selectedChild) return;
    const childId = selectedChild.childId;
    setLoading(true);
    try {
      console.info('[位置获取] 开始获取儿童位置 childId:', childId);
      const res = await getChildLocation(childId);
      if (selectedChildIdRef.current !== childId) return;
      console.info('[位置获取] 接口返回:', res);
      if (res.code === 200 && res.data) {
        console.info('[位置获取] 位置数据:', res.data);
        setChildLocation(res.data);
      } else {
        // 儿童尚未上报位置：04）或其他错误
        console.warn('[位置获取] 无位置数捴', res.message);
        setChildLocation(null);
      }
    } catch (err) {
      console.error('[位置获取] 获取失败:', err);
      message.error(t('dashboard.locationFetchFailed'));
    } finally {
      setLoading(false);
    }
  }, [selectedChild, message, t]);

  const loadLocationTrail = useCallback(async () => {
    if (!selectedChild) {
      setLocationTrail([]);
      return;
    }
    try {
      const res = await getChildLocationHistory(selectedChild.childId, { hours: 24, limit: 200 });
      if (res.code === 200 && Array.isArray(res.data)) {
        setLocationTrail(
          res.data.map((p) => ({ latitude: p.latitude, longitude: p.longitude }))
        );
      }
    } catch {
      setLocationTrail([]);
    }
  }, [selectedChild]);

  // 选中儿童后，立即获取位置并启动 30 秒轮询刷新
  useEffect(() => {
    selectedChildIdRef.current = selectedChild?.childId ?? null;
    if (selectedChild) {
      refreshChildLocation();
      loadLocationTrail();
      const timer = setInterval(refreshChildLocation, 30000);
      return () => clearInterval(timer);
    }
    setLocationTrail([]);
  }, [selectedChild, refreshChildLocation, loadLocationTrail]);

  // ====== 家长端 绑定儿童 ======
  /**
   * 输入儿童手机发→校验格式 →调用 POST /api/bindable/bindChild
   * 后端查找该手机号的儿童账号并建立绑定关系
   */
  const handleBindChild = async () => {
    // 手机号格式校验
    if (!bindPhone || !/^1[3-9]\d{9}$/.test(bindPhone)) {
      message.warning(t('auth.phoneInvalid'));
      return;
    }
    try {
      const res = await bindChild({ childPhone: bindPhone });
      if (res.code === 200) {
        message.success(t('dashboard.bindSent'));
        setBindModalOpen(false);
        setBindPhone('');
        loadChildren(); // 刷新儿童列表
      } else {
        message.error(translateApiMessage(res.message));
      }
    } catch {
      message.error(t('dashboard.bindFailed'));
    }
  };

  // ====== 家长端 解绑儿童 ======
  /**
   * 弹出确认框 → 确认后调用 DELETE /api/bindable/unbind/:childId
   * 如果解绑的是当前选中儿童，清空选中状态和位置数据
   */
  const handleUnbind = async (childId: number) => {
    Modal.confirm({
      title: t('dashboard.unbindTitle'),
      content: t('dashboard.unbindConfirm'),
      okText: t('common.confirm'),
      cancelText: t('common.cancel'),
      onOk: async () => {
        try {
          const res = await unbindChild(childId);
          if (res.code === 200) {
            message.success(t('dashboard.unbindSuccess'));
            // 若解绑的是当前选中的儿童，清空相关状态
            if (selectedChild?.childId === childId) {
              setSelectedChild(null);
              setChildLocation(null);
            }
            loadChildren(); // 刷新儿童列表
          }
        } catch {
          message.error(t('dashboard.unbindFailed'));
        }
      },
    });
  };

  // 退出登录：通知后端 + 清除认证状态 → 跳转到登录页
  const handleLogout = async () => {
    try {
      await logoutApi();
    } catch {
      /* 无状态 JWT，本地清除即可 */
    }
    logout();
    navigate('/login');
  };

  // ====== 菜单配置 ======
  // 家长端菜单：定位 / 聊天 / AI 助手
  const parentMenuItems = useMemo(
    () => [
      { key: 'map', icon: <EnvironmentOutlined />, label: t('dashboard.menuMap') },
      { key: 'chat', icon: <MessageOutlined />, label: t('dashboard.menuChat') },
      { key: 'ai', icon: <RobotOutlined />, label: t('dashboard.menuAi') },
    ],
    [t]
  );

  const childMenuItems = useMemo(
    () => [
      { key: 'chat', icon: <MessageOutlined />, label: t('dashboard.menuChildChat') },
      { key: 'ai', icon: <RobotOutlined />, label: t('dashboard.menuAi') },
    ],
    [t]
  );

  const mobileNavItems = useMemo(
    () =>
      (isParent ? parentMenuItems : childMenuItems).map((item) => ({
        ...item,
        shortLabel:
          item.key === 'map'
            ? t('dashboard.menuMapShort')
            : item.key === 'chat'
              ? t('dashboard.menuChatShort')
              : t('dashboard.menuAiShort'),
      })),
    [isParent, parentMenuItems, childMenuItems, t]
  );

  const mobileContactLabel = isParent
    ? selectedChild?.childNickname || t('dashboard.selectChildShort')
    : selectedParent?.parentNickname || t('dashboard.selectParentShort');

  const renderContactList = (options?: { hideHeader?: boolean }) => (
    <>
      {isParent ? (
        <div style={{ padding: isMobile ? '8px 12px 16px' : '16px' }}>
          {!options?.hideHeader && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <Text strong>{t('dashboard.myChildren')}</Text>
              <Button
                type="link"
                size="small"
                icon={<PlusOutlined />}
                onClick={() => setBindModalOpen(true)}
              >
                {t('dashboard.bind')}
              </Button>
            </div>
          )}
          {pendingChildBinds.length > 0 && (
            <div
              style={{
                marginBottom: 12,
                padding: 10,
                background: isDark ? 'rgba(24, 144, 255, 0.08)' : '#e6f7ff',
                borderRadius: 8,
                fontSize: 12,
              }}
            >
              <Text type="secondary" style={{ display: 'block', marginBottom: 6 }}>
                {t('dashboard.pendingParent', { count: pendingChildBinds.length })}
              </Text>
              {pendingChildBinds.map((b) => (
                <div key={b.id} style={{ marginBottom: 4 }}>
                  {b.childNickname} · {b.childPhone}
                </div>
              ))}
            </div>
          )}
          {children.length === 0 && pendingChildBinds.length === 0 ? (
            <Empty description={t('dashboard.noChildren')} image={Empty.PRESENTED_IMAGE_SIMPLE} />
          ) : children.length === 0 ? null : (
            <div className="dashboard-contact-list">
              {children.map((child) => {
                const selected = selectedChild?.childId === child.childId;
                return (
                  <div
                    key={child.id}
                    className={`dashboard-contact-row${selected ? ' selected' : ''}`}
                    style={{
                      background: selected ? (isDark ? '#111d2c' : '#e6f7ff') : 'transparent',
                    }}
                    onClick={() => {
                      setSelectedChild(child);
                      if (isMobile) setSiderCollapsed(true);
                    }}
                  >
                    <Avatar icon={<UserOutlined />} style={{ background: '#87d068' }} />
                    <div className="dashboard-contact-meta">
                      <Text strong>{child.childNickname}</Text>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {child.childPhone?.replace(/(\d{3})\d{4}(\d{4})/, '$1****$2')}
                      </Text>
                    </div>
                    <Button
                      type="text"
                      size="small"
                      danger
                      icon={<DeleteOutlined />}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleUnbind(child.childId);
                      }}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div style={{ padding: isMobile ? '8px 12px 16px' : '16px' }}>
          {pendingRequests.length > 0 && (
            <div
              style={{
                marginBottom: 16,
                padding: 12,
                background: isDark ? 'rgba(250, 173, 20, 0.08)' : '#fffbe6',
                border: `1px solid ${isDark ? 'rgba(250, 173, 20, 0.35)' : '#ffe58f'}`,
                borderRadius: 10,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 6,
                }}
              >
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: isDark ? '#ffd666' : '#d48806',
                  }}
                >
                  {t('dashboard.pendingRequests')}
                </span>
                <Badge
                  count={pendingRequests.length}
                  size="small"
                  style={{ backgroundColor: '#fa8c16' }}
                />
              </div>
              <Text
                type="secondary"
                style={{ fontSize: 11, display: 'block', marginBottom: 10, lineHeight: 1.5 }}
              >
                {t('dashboard.pendingHint')}
              </Text>
              {pendingRequests.map((req) => (
                <div
                  key={req.id}
                  style={{
                    padding: 10,
                    marginBottom: 8,
                    background: isDark ? 'rgba(255,255,255,0.03)' : '#ffffff',
                    borderRadius: 8,
                    border: `1px solid ${isDark ? 'rgba(255,255,255,0.06)' : '#f0f0f0'}`,
                  }}
                >
                  <div
                    style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}
                  >
                    <Avatar
                      size={32}
                      icon={<UserOutlined />}
                      style={{ background: '#faad14', flexShrink: 0 }}
                    />
                    <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 500,
                          color: isDark ? '#e6e6e6' : '#262626',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {req.parentNickname}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: '#8c8c8c',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {req.parentPhone}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Button
                      type="primary"
                      size="small"
                      block
                      onClick={() => handleAcceptBind(req.id, req.parentNickname)}
                    >
                      {t('dashboard.accept')}
                    </Button>
                    <Button
                      size="small"
                      danger
                      block
                      onClick={() => handleRejectBind(req.id, req.parentNickname)}
                    >
                      {t('dashboard.reject')}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              marginBottom: 12,
            }}
          >
            <TeamOutlined />
            <Text strong>{t('dashboard.myParents')}</Text>
          </div>
          {parents.length === 0 ? (
            <Empty description={t('dashboard.noParents')} image={Empty.PRESENTED_IMAGE_SIMPLE} />
          ) : (
            <div className="dashboard-contact-list">
              {parents.map((parent) => {
                const selected = selectedParent?.parentId === parent.parentId;
                return (
                  <div
                    key={parent.parentId}
                    className={`dashboard-contact-row${selected ? ' selected' : ''}`}
                    style={{
                      background: selected ? (isDark ? '#111d2c' : '#e6f7ff') : 'transparent',
                    }}
                    onClick={() => {
                      setSelectedParent(parent);
                      if (isMobile) setSiderCollapsed(true);
                    }}
                  >
                    <Badge dot color="green">
                      <Avatar icon={<UserOutlined />} style={{ background: '#1890ff' }} />
                    </Badge>
                    <div className="dashboard-contact-meta">
                      <Text strong>{parent.parentNickname}</Text>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {parent.parentPhone}
                      </Text>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div
            style={{
              marginTop: 16,
              padding: '8px',
              background: isDark ? '#162312' : '#f6ffed',
              borderRadius: 6,
              fontSize: 12,
              color: '#52c41a',
            }}
          >
            <EnvironmentOutlined style={{ marginRight: 4 }} />
            {t('dashboard.reportingStatus')}
          </div>
        </div>
      )}
    </>
  );

  const contentHeight = APP_CONTENT_HEIGHT;

  const renderMobilePanel = (panelChildren: React.ReactNode) => (
    <div className="dashboard-mobile-panel">
      <div className="dashboard-mobile-panel-body">{panelChildren}</div>
    </div>
  );

  const renderContentCard = (
    title: React.ReactNode,
    body: React.ReactNode,
    extra?: React.ReactNode
  ) =>
    isMobile ? (
      renderMobilePanel(
        <>
          {extra}
          {body}
        </>
      )
    ) : (
      <Card title={title} style={{ height: contentHeight }} styles={{ body: cardBodyStyle }}>
        {body}
      </Card>
    );

  // ====== 渲染 ======
  return (
    <Layout
      className={isMobile ? 'dashboard-mobile-layout' : undefined}
      style={
        isMobile
          ? { height: '100dvh', minHeight: '100dvh', overflow: 'hidden' }
          : { minHeight: '100dvh' }
      }
    >
      {/* ---- 顶部导航栏 ---- */}
      <Header
        style={{
          background: isDark ? '#1f1f1f' : '#ffffff',
          padding: isMobile ? '0 12px' : '0 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          boxShadow: isDark ? '0 2px 8px rgba(0,0,0,0.4)' : '0 2px 8px rgba(0,0,0,0.08)',
          zIndex: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {isMobile && (
            <Button
              type="text"
              icon={<MenuOutlined />}
              onClick={() => setSiderCollapsed(false)}
              title={t('dashboard.contactsDrawer')}
            />
          )}
          <Title level={isMobile ? 5 : 4} style={{ margin: 0 }} className="dashboard-header-title">
            {isMobile ? t('app.nameShort') : t('app.name')}
          </Title>
        </div>
        <div className="dashboard-header-actions" style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 6 : 16 }}>
          <Tag color={isParent ? 'blue' : 'green'} className="dashboard-header-role-tag">
            {isParent ? t('dashboard.parentRole') : t('dashboard.childRole')}
          </Tag>
          <ProfileSettings compact={isMobile} />
          {/* 消息通知铃铛：有未读消息时显示红色数字徽标*/}
          <NotificationBell />
          <ThemeSettingsPopoverButton
            buttonTitle={t('theme.tooltip')}
            footer={(close) => (
              <Button
                type="link"
                block
                onClick={() => {
                  close();
                  setServerSettingsOpen(true);
                }}
              >
                {t('dashboard.serverSettingsTitle')}
              </Button>
            )}
          />
          <Button type="text" icon={<LogoutOutlined />} onClick={handleLogout}>
            {isMobile ? '' : t('common.logout')}
          </Button>
        </div>
      </Header>

      <Layout className={isMobile ? 'dashboard-mobile-main' : undefined}>
        {/* ---- 左侧边栏 ---- */}
        {!isMobile && (
          <Sider
            width={240}
            breakpoint="lg"
            collapsedWidth={0}
            trigger={null}
            collapsible
            collapsed={false}
            onBreakpoint={(broken) => {
              setIsMobile(broken);
              setSiderCollapsed(broken);
            }}
            style={{ background: isDark ? '#1f1f1f' : '#ffffff' }}
          >
            <Menu
              mode="inline"
              selectedKeys={[activeMenu]}
              items={isParent ? parentMenuItems : childMenuItems}
              onClick={({ key }) => setActiveMenu(key)}
              style={{ borderRight: 0, paddingTop: 8 }}
            />
            {renderContactList()}
          </Sider>
        )}

        {isMobile && (
          <Drawer
            className="dashboard-mobile-drawer"
            placement="left"
            open={!siderCollapsed}
            onClose={() => setSiderCollapsed(true)}
            title={
              isParent ? (
                <div className="dashboard-mobile-drawer-title">
                  <span>{t('dashboard.myChildren')}</span>
                  <Button
                    type="link"
                    size="small"
                    icon={<PlusOutlined />}
                    onClick={() => setBindModalOpen(true)}
                  >
                    {t('dashboard.bind')}
                  </Button>
                </div>
              ) : (
                t('dashboard.myParents')
              )
            }
            styles={{
              wrapper: { width: 'min(300px, 86vw)' },
              body: { padding: 0 },
              header: { padding: '12px 16px' },
            }}
          >
            {renderContactList({ hideHeader: isParent })}
          </Drawer>
        )}

        <Content
          className={isMobile ? 'dashboard-mobile-content' : undefined}
          style={{
            padding: isMobile ? undefined : 16,
            background: isDark ? '#0d0d0d' : '#f0f2f5',
          }}
        >
          {isMobile && activeMenu !== 'ai' && (
            <button
              type="button"
              className="dashboard-mobile-contact-bar"
              onClick={() => setSiderCollapsed(false)}
            >
              <Avatar
                size={32}
                icon={<UserOutlined />}
                style={{ background: isParent ? '#87d068' : '#1890ff', flexShrink: 0 }}
              />
              <span className="dashboard-mobile-contact-bar-main">
                <span className="dashboard-mobile-contact-bar-label">{mobileContactLabel}</span>
                <span className="dashboard-mobile-contact-bar-hint">{t('dashboard.tapToSwitch')}</span>
              </span>
              <RightOutlined className="dashboard-mobile-contact-bar-arrow" />
            </button>
          )}
          {/* ====== 地图定位页（仅家长端，menu=map：===== */}
          {activeMenu === 'map' && isParent &&
            renderContentCard(
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>
                  <EnvironmentOutlined style={{ marginRight: 8 }} />
                  {selectedChild
                    ? t('dashboard.childLocationTitle', { name: selectedChild.childNickname })
                    : t('dashboard.mapTitle')}
                </span>
                {selectedChild && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {t('map.trailHint')}
                    </Text>
                    <Button
                      size="small"
                      icon={<ReloadOutlined />}
                      onClick={refreshChildLocation}
                      loading={loading}
                    >
                      {t('dashboard.refreshLocation')}
                    </Button>
                  </span>
                )}
              </div>,
              selectedChild ? (
                <div className="map-panel-host">
                  <MapComponent
                    childLocation={
                      childLocation
                        ? {
                            latitude: childLocation.latitude,
                            longitude: childLocation.longitude,
                            address: childLocation.address,
                          }
                        : null
                    }
                    locationTrail={locationTrail}
                  />
                </div>
              ) : (
                <div className="dashboard-mobile-empty">
                  <Empty description={t('dashboard.mapSelectChild')} />
                </div>
              ),
              isMobile && selectedChild ? (
                <div className="dashboard-mobile-panel-toolbar">
                  <Button
                    size="small"
                    icon={<ReloadOutlined />}
                    onClick={refreshChildLocation}
                    loading={loading}
                  >
                    {t('dashboard.refreshLocation')}
                  </Button>
                </div>
              ) : undefined
            )}

          {/* ====== 聊天页（menu=chat，家长和儿童均可用）====== */}
          {activeMenu === 'chat' &&
            renderContentCard(
              <span>
                <MessageOutlined style={{ marginRight: 8 }} />
                {t('dashboard.chatTitle')}
              </span>,
              isParent ? (
                selectedChild ? (
                  <ChatPanel
                    targetUserId={selectedChild.childId}
                    targetUserName={selectedChild.childNickname}
                  />
                ) : (
                  <div className="dashboard-mobile-empty">
                    <Empty description={t('dashboard.chatSelectChild')} />
                  </div>
                )
              ) : selectedParent ? (
                <ChatPanel
                  targetUserId={selectedParent.parentId}
                  targetUserName={selectedParent.parentNickname}
                />
              ) : (
                <div className="dashboard-mobile-empty">
                  <Empty
                    description={
                      parents.length === 0
                        ? t('dashboard.noParentWaitBind')
                        : t('dashboard.chatSelectParent')
                    }
                  />
                </div>
              )
            )}

          {/* ====== AI 助手页（menu=ai，家长和儿童均可用）====== */}
          {activeMenu === 'ai' &&
            renderContentCard(
              <span>
                <RobotOutlined className="dashboard-ai-menu-icon" style={{ marginRight: 8 }} />
                {t('dashboard.aiTitle')}
              </span>,
              <AiChatPanel />
            )}
        </Content>
      </Layout>

      {isMobile && (
        <nav className="mobile-bottom-nav" aria-label={t('dashboard.mobileNav')}>
          {mobileNavItems.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`mobile-bottom-nav-item${activeMenu === item.key ? ' active' : ''}`}
              onClick={() => setActiveMenu(item.key)}
            >
              <span className="mobile-bottom-nav-icon">{item.icon}</span>
              <span className="mobile-bottom-nav-label">{item.shortLabel}</span>
            </button>
          ))}
        </nav>
      )}

      {/* ====== 绑定儿童弹窗（家长端）====== */}
      <Modal
        className="dashboard-bind-modal"
        title={t('dashboard.bindModalTitle')}
        open={bindModalOpen}
        onOk={handleBindChild}
        onCancel={() => {
          setBindModalOpen(false);
          setBindPhone('');
        }}
        okText={t('dashboard.sendBind')}
        cancelText={t('common.cancel')}
        width="min(400px, calc(100vw - 32px))"
      >
        <div style={{ padding: '16px 0' }}>
          <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
            {t('dashboard.bindModalHint')}
          </Text>
          <Input
            placeholder={t('dashboard.bindPhonePlaceholder')}
            value={bindPhone}
            onChange={(e) => setBindPhone(e.target.value)}
            maxLength={11}
            size="large"
          />
        </div>
      </Modal>

      {/* ====== 来电弹窗（收到CALL_OFFER 信令时显示）====== */}
      {incomingCall && (
        <IncomingCallModal
          visible={true}
          callType={incomingCall.callType}
          callerName={incomingCall.callerName}
          callerId={incomingCall.callerId}
          offer={incomingCall.offer}
          onClose={() => setIncomingCall(null)}
        />
      )}

      <MobileServerSettings
        open={serverSettingsOpen}
        onClose={() => setServerSettingsOpen(false)}
      />
    </Layout>
  );
};

export default DashboardPage;
