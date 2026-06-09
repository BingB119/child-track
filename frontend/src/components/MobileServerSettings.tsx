/**
 * =============================================================================
 * MobileServerSettings.tsx — 手机访问时配置后端地址
 * =============================================================================
 * 用户填入 电脑IP:8080 → setApiOrigin 存 localStorage → checkApiHealth 测试。
 * LoginPage 在移动端 API 不通时会自动弹出此弹窗。
 * =============================================================================
 */
import { useState, useEffect } from 'react';
import { Modal, Input, Button, Typography, Space, Alert, App } from 'antd';
import { ApiOutlined, CheckCircleOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import {
  getApiOrigin,
  setApiOrigin,
  clearApiOrigin,
  checkApiHealth,
  getHealthCheckUrl,
} from '../utils/apiConfig';

const { Text } = Typography;

interface MobileServerSettingsProps {
  open: boolean;
  onClose: () => void;
}

const MobileServerSettings: React.FC<MobileServerSettingsProps> = ({ open, onClose }) => {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [host, setHost] = useState('');
  const [checking, setChecking] = useState(false);
  const [ok, setOk] = useState<boolean | null>(null);

  useEffect(() => {
    if (open) {
      const origin = getApiOrigin();
      if (import.meta.env.DEV) {
        setHost(window.location.host);
      } else {
        setHost(origin.replace(/^https?:\/\//, '').replace(/\/api.*$/, ''));
      }
      setOk(null);
    }
  }, [open]);

  const normalizeInput = (raw: string): string => {
    let v = raw.trim();
    if (!v) return '';
    if (!/^https?:\/\//i.test(v)) v = `http://${v}`;
    return v.replace(/\/+$/, '');
  };

  const handleTest = async () => {
    const origin = normalizeInput(host);
    if (!origin) {
      message.warning(t('server.hostRequired'));
      return;
    }
    setApiOrigin(origin);
    setChecking(true);
    setOk(null);
    try {
      const healthy = await checkApiHealth();
      setOk(healthy);
      if (healthy) {
        message.success(t('server.connectOk'));
      } else {
        message.error(t('server.connectFail'));
      }
    } finally {
      setChecking(false);
    }
  };

  const handleSave = async () => {
    if (import.meta.env.DEV) {
      clearApiOrigin();
      message.info(t('server.devProxyHint'));
      onClose();
      window.location.reload();
      return;
    }
    const origin = normalizeInput(host);
    if (!origin) {
      message.warning(t('server.hostRequired'));
      return;
    }
    setApiOrigin(origin);
    const healthy = await checkApiHealth();
    if (!healthy) {
      message.error(t('server.saveNeedTest'));
      return;
    }
    message.success(t('server.saved'));
    onClose();
    window.location.reload();
  };

  return (
    <Modal
      className="server-settings-modal"
      title={
        <Space>
          <ApiOutlined />
          {t('server.title')}
        </Space>
      }
      open={open}
      onCancel={onClose}
      width="min(480px, calc(100vw - 32px))"
      footer={[
        <Button key="cancel" onClick={onClose}>
          {t('common.cancel')}
        </Button>,
        <Button key="test" loading={checking} onClick={handleTest}>
          {t('common.test')}
        </Button>,
        <Button key="save" type="primary" onClick={handleSave}>
          {t('common.save')}
        </Button>,
      ]}
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message={t('server.alertTitle')}
        description={
          <>
            <div>{t('server.alert1')}</div>
            <div>{t('server.alert2')}</div>
            <div>{t('server.alert3')}</div>
            <div>{t('server.alert4')}</div>
          </>
        }
      />
      <Text type="secondary">{t('server.hostLabel')}</Text>
      <Input
        style={{ marginTop: 8 }}
        placeholder={t('server.hostPlaceholder')}
        value={host}
        onChange={(e) => setHost(e.target.value)}
        prefix="http://"
      />
      {ok === true && (
        <Text type="success" style={{ display: 'block', marginTop: 12 }}>
          <CheckCircleOutlined /> {t('server.connectedAt', { url: getHealthCheckUrl() })}
        </Text>
      )}
      {ok === false && (
        <Text type="danger" style={{ display: 'block', marginTop: 12 }}>
          {t('server.connectFail')}
        </Text>
      )}
    </Modal>
  );
};

export default MobileServerSettings;
