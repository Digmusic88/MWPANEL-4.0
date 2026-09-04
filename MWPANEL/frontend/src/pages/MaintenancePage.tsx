import React from 'react';
import { Result, Button, Card, Typography, Space, Divider } from 'antd';
import { ToolOutlined, ReloadOutlined, ClockCircleOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';

const { Title, Paragraph } = Typography;

interface MaintenancePageProps {
  onRetry?: () => void;
  estimatedTime?: string;
}

const MaintenancePage: React.FC<MaintenancePageProps> = ({ 
  onRetry, 
  estimatedTime = "1 hora" 
}) => {
  const handleRefresh = () => {
    if (onRetry) {
      onRetry();
    } else {
      window.location.reload();
    }
  };

  return (
    <div 
      className="min-h-screen flex items-center justify-center"
      style={{
        background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
        padding: '20px'
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 50 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="w-full max-w-2xl"
      >
        <Card
          className="text-center shadow-2xl"
          style={{
            borderRadius: '16px',
            background: 'rgba(255, 255, 255, 0.95)',
            backdropFilter: 'blur(10px)'
          }}
        >
          <Space direction="vertical" size="large" className="w-full">
            {/* Animated Icon */}
            <motion.div
              animate={{ 
                rotate: [0, 360],
                scale: [1, 1.1, 1] 
              }}
              transition={{ 
                rotate: { duration: 3, repeat: Infinity, ease: "linear" },
                scale: { duration: 2, repeat: Infinity, ease: "easeInOut" }
              }}
            >
              <ToolOutlined 
                style={{ 
                  fontSize: '72px', 
                  color: '#667eea' 
                }} 
              />
            </motion.div>

            {/* Title and Description */}
            <div>
              <Title level={2} style={{ color: '#2c3e50', marginBottom: '16px' }}>
                Sistema en Mantenimiento
              </Title>
              
              <Paragraph style={{ fontSize: '18px', color: '#5a6c7d', marginBottom: '24px' }}>
                Estamos realizando mejoras en el sistema para ofrecerte una mejor experiencia.
              </Paragraph>

              <div className="bg-blue-50 p-4 rounded-lg mb-6">
                <Space align="center" className="w-full justify-center">
                  <ClockCircleOutlined style={{ color: '#667eea', fontSize: '20px' }} />
                  <span style={{ fontSize: '16px', color: '#4a5568' }}>
                    Tiempo estimado: <strong>{estimatedTime}</strong>
                  </span>
                </Space>
              </div>

              <Paragraph style={{ color: '#7a8699' }}>
                Lamentamos las molestias ocasionadas. El sistema volverá a estar disponible pronto.
              </Paragraph>
            </div>

            {/* Action Buttons */}
            <Space size="middle">
              <Button 
                type="primary" 
                size="large"
                icon={<ReloadOutlined />}
                onClick={handleRefresh}
                style={{
                  background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                  border: 'none',
                  height: '48px',
                  paddingLeft: '24px',
                  paddingRight: '24px',
                  borderRadius: '8px'
                }}
              >
                Intentar de Nuevo
              </Button>
            </Space>

            {/* Admin Emergency Access */}
            <Divider style={{ margin: '24px 0' }} />
            
            <div style={{ background: '#fff7e6', padding: '16px', borderRadius: '8px', border: '1px solid #ffd591' }}>
              <Space direction="vertical" align="center" className="w-full">
                <SafetyCertificateOutlined style={{ color: '#fa8c16', fontSize: '24px' }} />
                <Paragraph style={{ margin: 0, textAlign: 'center', fontSize: '14px' }}>
                  <strong>¿Eres administrador del sistema?</strong>
                </Paragraph>
                <Link to="/admin-emergency">
                  <Button 
                    type="link" 
                    size="small"
                    style={{ color: '#fa8c16', fontWeight: 'bold', padding: 0 }}
                  >
                    Acceso de Emergencia para Administradores →
                  </Button>
                </Link>
              </Space>
            </div>

            {/* Additional Info */}
            <div className="text-sm text-gray-500 mt-6">
              <Paragraph type="secondary">
                Si necesitas asistencia urgente, contacta al administrador del sistema.
              </Paragraph>
            </div>
          </Space>
        </Card>
      </motion.div>
    </div>
  );
};

export default MaintenancePage;