import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Result, Button } from 'antd';
import i18n from '../i18n';
import { report } from '../utils/errorMonitor';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
    report(error, 'react', info.componentStack ?? undefined);
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      const t = i18n.t.bind(i18n);
      return (
        <div
          style={{
            height: '100vh',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            background: 'var(--color-bg-base)',
          }}
        >
          <Result
            status="error"
            title={t('error.boundaryTitle')}
            subTitle={
              <span>
                {t('error.boundaryInfo', { msg: this.state.errorMessage })}
                <br />
                <span style={{ fontSize: 12, color: '#999' }}>{t('error.boundaryReported')}</span>
              </span>
            }
            extra={[
              <Button key="reload" type="primary" onClick={() => window.location.reload()}>
                {t('error.reload')}
              </Button>,
              <Button key="retry" onClick={this.handleReset}>
                {t('error.retry')}
              </Button>,
            ]}
          />
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
