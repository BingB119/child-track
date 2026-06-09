/**
 * 登录后全局维持 WebSocket 长连接（聊天 + 来电信令 + WebRTC）
 * 不依赖是否打开聊天页
 */
import { useEffect } from 'react';
import { useAuth } from '../store/AuthContext';
import { chatWs } from '../services/chatService';

const ChatWsBridge: React.FC = () => {
  const { accessToken, isAuthenticated } = useAuth();

  useEffect(() => {
    if (!isAuthenticated || !accessToken) {
      chatWs.disconnect();
      return;
    }

    chatWs.connect(accessToken);

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        chatWs.ensureConnected(accessToken);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);

    const timer = window.setInterval(() => {
      chatWs.ensureConnected(accessToken);
    }, 30_000);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
      window.clearInterval(timer);
    };
  }, [accessToken, isAuthenticated]);

  return null;
};

export default ChatWsBridge;
