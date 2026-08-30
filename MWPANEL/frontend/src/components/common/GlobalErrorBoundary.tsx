/** Límite global que muestra los fallos de renderizado sin fingir una carga de datos. */

import React from 'react';
import { Button, Result } from 'antd';
import { ReloadOutlined, BugOutlined } from '@ant-design/icons';

interface GlobalErrorBoundaryState {
  hasError: boolean;
  error?: Error;
  errorCount: number;
}

interface GlobalErrorBoundaryProps {
  children: React.ReactNode;
}

export class GlobalErrorBoundary extends React.Component<
  GlobalErrorBoundaryProps,
  GlobalErrorBoundaryState
> {
  constructor(props: GlobalErrorBoundaryProps) {
    super(props);
    this.state = { 
      hasError: false, 
      errorCount: 0,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<GlobalErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    this.setState(prevState => ({
      errorCount: prevState.errorCount + 1
    }));

    console.error('Error de renderizado capturado por el límite global', {
      error: error.message,
      componentStack: errorInfo.componentStack?.substring(0, 500),
      errorCount: this.state.errorCount + 1
    });
  }

  handleRetry = () => {
    this.setState({ 
      hasError: false, 
      error: undefined 
    });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '50px 20px', textAlign: 'center' }}>
          <Result
            status="warning"
            icon={<BugOutlined />}
            title="No se pudo mostrar esta pantalla"
            subTitle={
              <div>
                <p>Se ha producido un error de visualización. Puede reintentar sin perder la sesión.</p>
                <div style={{ 
                  background: '#f5f5f5', 
                  padding: '10px', 
                  borderRadius: '4px', 
                  margin: '10px 0',
                  fontSize: '12px',
                  color: '#666'
                }}>
                  <strong>Error técnico:</strong> {this.state.error?.message}
                </div>
              </div>
            }
            extra={[
              <Button 
                type="primary" 
                key="retry"
                icon={<ReloadOutlined />}
                onClick={this.handleRetry}
              >
                Reintentar
              </Button>,
              <Button 
                key="reload"
                icon={<ReloadOutlined />}
                onClick={this.handleReload}
              >
                Recargar Página
              </Button>
            ]}
          />
        </div>
      );
    }

    return this.props.children;
  }
}

export default GlobalErrorBoundary;
