/**
 * 手机 HTTP 访问时提示：定位/通话/语音需要 HTTPS（安全上下文）
 */
import { useEffect, useState } from 'react';
import { Alert } from 'antd';
import { useTranslation } from 'react-i18next';

const MobileSecureContextBanner: React.FC = () => {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    if (isMobile && !window.isSecureContext) {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  const httpsUrl = `https://${window.location.hostname}:5173`;

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 2000,
        padding: '8px 8px 0',
        pointerEvents: 'none',
      }}
    >
      <Alert
        type="warning"
        showIcon
        closable
        onClose={() => setVisible(false)}
        message={t('mobileDev.insecureTitle')}
        description={t('mobileDev.insecureHint', { url: httpsUrl })}
        style={{ pointerEvents: 'auto', boxShadow: '0 2px 8px rgba(0,0,0,0.12)' }}
      />
    </div>
  );
};

export default MobileSecureContextBanner;
