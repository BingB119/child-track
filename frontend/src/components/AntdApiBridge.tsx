import { useEffect } from 'react';
import { App } from 'antd';
import { bindAntdApis } from '../utils/antdStaticApi';

/** 将 App.useApp() 的 message / notification 注入全局，供 request 等非组件模块使用 */
const AntdApiBridge: React.FC = () => {
  const { message, notification } = App.useApp();

  useEffect(() => {
    bindAntdApis({ message, notification });
  }, [message, notification]);

  return null;
};

export default AntdApiBridge;
