/**
 * ============================================================
 * LoginPage.tsx — 登录页（手机号 + 短信验证码）
 * ============================================================
 *
 * 【答辩要点】
 *   本页是用户进入系统的入口，实现「先认人、再进业务」的第一步。
 *
 * 【核心流程】
 *   1. 输入手机号 → 点击获取验证码
 *   2. 首次发送前弹出滑块验证码（CaptchaModal），防止脚本刷短信接口
 *   3. 滑块通过后调用后端发短信，前端 60 秒倒计时防重复点击
 *   4. 用户选择角色（家长 / 儿童），输入 6 位验证码提交
 *   5. 登录成功后将 JWT 双 Token 写入 AuthContext，跳转 /dashboard
 *
 * 【移动端适配】
 *   检测到手机环境时自动探测 API 连通性；若后端不可达则弹出
 *   MobileServerSettings，方便真机调试时修改服务器地址。
 *
 * 【开发模式】
 *   后端可在响应中返回 devCode，前端自动填入验证码框，便于本地联调。
 */

import { useState, useEffect, useRef } from 'react';
import { Form, Input, Button, Radio, Card, Typography, App, Divider } from 'antd';
import { MobileOutlined, LockOutlined, UserOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { sendSmsCode, loginByPhone, devLoginByPhone } from '../services/authService';
import { useAuth } from '../store/AuthContext';
import CaptchaModal from '../components/CaptchaModal';
import MobileServerSettings from '../components/MobileServerSettings';
import { ThemeSettingsFab } from '../components/ThemeSettings';
import { UserRole, type LoginResponse } from '../types';
import { checkApiHealth } from '../utils/apiConfig';
import { translateApiMessage } from '../i18n/translateApi';

const { Title, Text } = Typography;

const LoginPage: React.FC = () => {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [form] = Form.useForm();

  // ---- 状态管理 ----
  const [loading, setLoading] = useState(false); // 登录按钮 loading
  const [devLoading, setDevLoading] = useState(false); // 虚拟登录 loading
  const [sending, setSending] = useState(false); // 发送验证码 loading
  const [countdown, setCountdown] = useState(0); // 短信重发倒计时（秒）
  const [captchaOpen, setCaptchaOpen] = useState(false); // 滑块弹窗显隐
  const [captchaVerified, setCaptchaVerified] = useState(false); // 本会话是否已通过滑块
  const [serverSettingsOpen, setServerSettingsOpen] = useState(false); // 移动端服务器设置弹窗
  const captchaSentRef = useRef(false); // 防止滑块回调重复触发发短信
  const navigate = useNavigate();
  const { login, isAuthenticated } = useAuth();

  // ---- 已登录用户访问登录页时自动跳转控制台 ----
  useEffect(() => {
    if (isAuthenticated) {
      navigate('/dashboard');
    }
  }, [isAuthenticated, navigate]);

  // ---- 移动端：启动时检测 API 是否可达，不可达则引导配置服务器地址 ----
  useEffect(() => {
    const isMobile =
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      window.matchMedia('(max-width: 991.98px)').matches;
    if (!isMobile) return;
    // 开发模式统一走 Vite 代理，清除旧的手动配置避免混合内容白屏
    if (import.meta.env.DEV && localStorage.getItem('mobile_api_origin')) {
      localStorage.removeItem('mobile_api_origin');
    }
    checkApiHealth().then((ok) => {
      if (!ok) setServerSettingsOpen(true);
    });
  }, []);

  // ---- 短信倒计时：每秒递减，到 0 后允许重新发送 ----
  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [countdown]);

  /**
   * 点击「获取验证码」
   * 先校验手机号格式；已通过滑块则直接发短信，否则弹出滑块
   */
  const handleSendCode = async () => {
    if (sending || countdown > 0) return;
    try {
      const phone = form.getFieldValue('phone');
      if (!phone || !/^1[3-9]\d{9}$/.test(phone)) {
        message.warning(t('auth.phoneInvalid'));
        return;
      }
      if (captchaVerified) {
        await doSendSms(phone);
      } else {
        captchaSentRef.current = false;
        setCaptchaOpen(true);
      }
    } catch {
      message.error(t('auth.smsSendFailed'));
    }
  };

  /**
   * 实际调用后端发短信接口
   * 成功：启动 60 秒倒计时；开发环境可自动回填 devCode
   * 429：后端限流，展示友好提示
   */
  const doSendSms = async (phone: string) => {
    if (sending) return;
    setSending(true);
    try {
      const res = await sendSmsCode({ phone });
      if (res.code === 200) {
        setCountdown(60);
        if (res.data?.devCode) {
          form.setFieldValue('code', res.data.devCode);
          message.success({
            content: t('auth.smsDevCode', { code: res.data.devCode }),
            key: 'sms',
          });
        } else {
          message.success({ content: t('auth.smsSent'), key: 'sms' });
        }
      } else {
        const waitMatch = /请(\d+)秒后再试/.exec(res.message || '');
        if (waitMatch) setCountdown(Number(waitMatch[1]));
        message.error({ content: translateApiMessage(res.message), key: 'sms' });
      }
    } catch (err: unknown) {
      const e = err as { response?: { status?: number; data?: { message?: string } } };
      if (e?.response?.status === 429) {
        message.error({
          content: translateApiMessage(e.response.data?.message) || t('auth.smsRateLimit'),
          key: 'sms',
        });
      } else {
        message.error({ content: t('auth.smsSendFailed'), key: 'sms' });
      }
    } finally {
      setSending(false);
    }
  };

  /** 滑块验证通过 → 标记已验证并自动发送短信 */
  const handleCaptchaSuccess = () => {
    if (captchaSentRef.current) return;
    captchaSentRef.current = true;
    setCaptchaVerified(true);
    const phone = form.getFieldValue('phone');
    if (phone) {
      doSendSms(phone);
    }
  };

  /**
   * 表单提交：手机号 + 验证码 + 角色 → 调用 loginByPhone
   * 成功：AuthContext.login 持久化 Token，跳转控制台
   */
  const completeLogin = (data: LoginResponse) => {
    login(data.accessToken, data.refreshToken, data.user);
    message.success(t('auth.loginSuccess'));
    navigate('/dashboard');
  };

  const handleDevLogin = async (phone: string, role: UserRole) => {
    if (!phone || !/^1[3-9]\d{9}$/.test(phone)) {
      message.warning(t('auth.phoneInvalid'));
      return;
    }
    setDevLoading(true);
    try {
      const res = await devLoginByPhone({ phone, role });
      if (res.code === 200 && res.data) {
        form.setFieldsValue({ phone, role });
        completeLogin(res.data);
      } else {
        message.error(translateApiMessage(res.message) || t('auth.devLoginFailed'));
      }
    } catch {
      message.error(t('auth.devLoginFailed'));
    } finally {
      setDevLoading(false);
    }
  };

  const handleSubmit = async (values: { phone: string; code: string; role: UserRole }) => {
    setLoading(true);
    try {
      const res = await loginByPhone(values);
      if (res.code === 200 && res.data) {
        completeLogin(res.data);
      } else {
        message.error(translateApiMessage(res.message) || t('auth.loginFailed'));
      }
    } catch {
      message.error(t('auth.loginFailedCheckCode'));
    } finally {
      setLoading(false);
    }
  };

  return (
    // ---- 3D 背景 + 登录卡片 ----
    <div className="login-3d-scene">
      <div className="shape shape-1" />
      <div className="shape shape-2" />
      <div className="shape shape-3" />
      <div className="shape shape-4" />
      <div className="shape shape-5" />

      <Card className="login-3d-card" style={{ width: '90%', maxWidth: 420, borderRadius: 16 }}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <Title level={3} style={{ marginBottom: 8 }}>
            <UserOutlined style={{ marginRight: 8 }} />
            {t('app.name')}
          </Title>
          <Text type="secondary">{t('auth.loginSubtitle')}</Text>
        </div>

        {/* 登录表单：手机号 → 验证码 → 角色选择 → 提交 */}
        <Form
          form={form}
          onFinish={handleSubmit}
          initialValues={{ role: UserRole.PARENT }}
          size="large"
        >
          {/* 手机号：中国大陆 11 位，1 开头 */}
          <Form.Item
            name="phone"
            rules={[
              { required: true, message: t('auth.phoneRequired') },
              { pattern: /^1[3-9]\d{9}$/, message: t('auth.phoneInvalid') },
            ]}
          >
            <Input prefix={<MobileOutlined />} placeholder={t('auth.phonePlaceholder')} maxLength={11} />
          </Form.Item>

          <div className="login-code-group">
            <Form.Item
              name="code"
              className="login-code-item"
              rules={[
                { required: true, message: t('auth.codeRequired') },
                { len: 6, message: t('auth.codeLength') },
              ]}
            >
              <Input
                prefix={<LockOutlined />}
                placeholder={t('auth.codePlaceholder')}
                maxLength={6}
              />
            </Form.Item>
            <Button
              type="default"
              className="login-sms-btn"
              onClick={handleSendCode}
              disabled={countdown > 0 || sending}
              loading={sending}
              block
            >
              {countdown > 0 ? t('auth.resendIn', { count: countdown }) : t('auth.getCode')}
            </Button>
          </div>

          {/* 角色选择：决定登录为家长端还是儿童端，影响后续权限与界面 */}
          <Form.Item name="role" rules={[{ required: true, message: t('auth.roleRequired') }]}>
            <Radio.Group buttonStyle="solid" style={{ width: '100%', display: 'flex' }}>
              <Radio.Button value={UserRole.PARENT} style={{ flex: 1, textAlign: 'center' }}>
                {t('auth.parent')}
              </Radio.Button>
              <Radio.Button value={UserRole.CHILD} style={{ flex: 1, textAlign: 'center' }}>
                {t('auth.child')}
              </Radio.Button>
            </Radio.Group>
          </Form.Item>

          <Form.Item>
            <Button type="primary" htmlType="submit" loading={loading} block>
              {t('auth.submit')}
            </Button>
          </Form.Item>
        </Form>

        {import.meta.env.DEV && (
          <div className="login-dev-section">
            <Divider plain>{t('auth.devLoginTitle')}</Divider>
            <Text type="secondary" className="login-dev-hint">
              {t('auth.devLoginHint')}
            </Text>
            <Button
              block
              loading={devLoading}
              onClick={() => {
                const phone = form.getFieldValue('phone');
                const role = form.getFieldValue('role') as UserRole;
                handleDevLogin(phone, role);
              }}
            >
              {t('auth.devLogin')}
            </Button>
            <div className="login-dev-quick">
              <Button
                type="link"
                size="small"
                disabled={devLoading}
                onClick={() => handleDevLogin('13800000001', UserRole.PARENT)}
              >
                {t('auth.devQuickParent')}
              </Button>
              <Button
                type="link"
                size="small"
                disabled={devLoading}
                onClick={() => handleDevLogin('13800000002', UserRole.CHILD)}
              >
                {t('auth.devQuickChild')}
              </Button>
            </div>
          </div>
        )}

        <div style={{ textAlign: 'center' }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {t('auth.autoRegister')}
          </Text>
          <div style={{ marginTop: 8 }}>
            <Button type="link" size="small" onClick={() => setServerSettingsOpen(true)}>
              {t('auth.serverSettings')}
            </Button>
          </div>
        </div>
      </Card>

      {/* 移动端真机调试：可修改后端 API 地址 */}
      <MobileServerSettings open={serverSettingsOpen} onClose={() => setServerSettingsOpen(false)} />

      {/* 滑块验证码：发短信前的防刷门槛 */}
      <CaptchaModal
        open={captchaOpen}
        onClose={() => setCaptchaOpen(false)}
        onSuccess={handleCaptchaSuccess}
      />

      <ThemeSettingsFab />
    </div>
  );
};

export default LoginPage;
