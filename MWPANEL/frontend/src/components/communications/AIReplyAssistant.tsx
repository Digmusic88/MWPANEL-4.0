import React, { useState, useEffect } from 'react';
import { 
  Button, 
  Select, 
  message as antdMessage, 
  Popover, 
  Space, 
  Typography, 
  Card,
  Tooltip,
  Alert
} from 'antd';
import {
  RobotOutlined,
  ThunderboltOutlined,
  BulbOutlined,
  SettingOutlined,
  LoadingOutlined,
} from '@ant-design/icons';
import '../../styles/ai-assistant.css';
import aiAssistantService, { AIResponseOptions } from '../../services/aiAssistantService';
import { useAuthStore } from '../../store/authStore';

const { Text, Paragraph } = Typography;
const { Option } = Select;

interface Message {
  id: string;
  content: string;
  sender: {
    id: string;
    profile: {
      firstName: string;
      lastName: string;
    };
  };
  relatedStudent?: {
    user: {
      profile: {
        firstName: string;
        lastName: string;
      };
    };
  };
}

interface AIReplyAssistantProps {
  message: Message;
  previousMessages?: Message[];
  onResponseGenerated: (content: string) => void;
  className?: string;
}

const AIReplyAssistant: React.FC<AIReplyAssistantProps> = ({
  message,
  previousMessages = [],
  onResponseGenerated,
  className = '',
}) => {
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [canUseAI, setCanUseAI] = useState(false);
  const [tone, setTone] = useState<'formal' | 'empático' | 'informativo' | 'neutro'>('empático');
  const [isTyping, setIsTyping] = useState(false);

  useEffect(() => {
    checkAIAvailability();
  }, []);

  const checkAIAvailability = async () => {
    try {
      const [enabled, permissions] = await Promise.all([
        aiAssistantService.isAIEnabled(),
        aiAssistantService.validateUserPermissions(),
      ]);
      
      setAiEnabled(enabled);
      setCanUseAI(permissions);
    } catch (err) {
      console.error('Error checking AI availability:', err);
      setAiEnabled(false);
      setCanUseAI(false);
    }
  };

  const isUserAuthorized = () => {
    return user?.role === 'teacher' || user?.role === 'admin';
  };

  const generateAIResponse = async () => {
    if (!canUseAI || !aiEnabled || !isUserAuthorized()) {
      antdMessage.error('No tienes permisos para usar la IA o la funcionalidad está deshabilitada');
      return;
    }

    setLoading(true);
    setIsTyping(true);

    try {
      const messageContext = previousMessages.slice(-3).map(msg => msg.content);
      
      const options: AIResponseOptions = {
        tone,
        messageContext,
        senderRole: message.sender ? 'family' : 'unknown',
        recipientRole: user?.role || 'teacher',
        relatedStudent: message.relatedStudent?.user.profile.firstName || undefined,
      };

      const aiResponse = await aiAssistantService.generateResponse(
        message.content,
        options
      );

      await aiAssistantService.deliverResponse(
        aiResponse.content,
        (partialText) => {
          onResponseGenerated(partialText);
        },
        50
      );

      antdMessage.success('Respuesta generada con IA');
    } catch (err) {
      console.error('Error generating AI response:', err);
      antdMessage.error('Error al generar respuesta automática');
    } finally {
      setLoading(false);
      setIsTyping(false);
    }
  };

  const insertQuickTemplate = (template: string) => {
    const templates = aiAssistantService.getQuickTemplates(user?.role || 'teacher');
    let content = templates[template] || template;
    
    // Reemplazar placeholders
    if (message.relatedStudent) {
      content = content.replace(
        '{estudiante}', 
        message.relatedStudent.user.profile.firstName
      );
    }

    onResponseGenerated(content);
    antdMessage.success('Plantilla insertada');
  };

  const settingsContent = (
    <div style={{ width: 250 }}>
      <div style={{ marginBottom: 16 }}>
        <Text strong>Tono de respuesta:</Text>
        <Select
          value={tone}
          onChange={setTone}
          style={{ width: '100%', marginTop: 8 }}
          size="small"
        >
          <Option value="empático">😊 Empático</Option>
          <Option value="formal">📋 Formal</Option>
          <Option value="informativo">📚 Informativo</Option>
          <Option value="neutro">⚖️ Neutro</Option>
        </Select>
      </div>
      
      <div>
        <Text strong>Estado del sistema:</Text>
        <div style={{ marginTop: 8 }}>
          <Text type={aiEnabled ? 'success' : 'danger'}>
            IA: {aiEnabled ? 'Activa' : 'Inactiva'}
          </Text>
          <br />
          <Text type={canUseAI ? 'success' : 'danger'}>
            Permisos: {canUseAI ? 'Autorizados' : 'Sin autorización'}
          </Text>
        </div>
      </div>
    </div>
  );

  const quickTemplates = aiAssistantService.getQuickTemplates(user?.role || 'teacher');
  const templateContent = (
    <div style={{ width: 300, maxHeight: 400, overflowY: 'auto' }}>
      <Space direction="vertical" style={{ width: '100%' }} size="small">
        {Object.entries(quickTemplates).map(([key, template]) => (
          <Button
            key={key}
            size="small"
            block
            onClick={() => insertQuickTemplate(key)}
            style={{ 
              textAlign: 'left', 
              height: 'auto', 
              whiteSpace: 'normal',
              padding: '8px 12px',
            }}
          >
            <div>
              <Text strong style={{ fontSize: '12px' }}>{key}</Text>
              <br />
              <Text type="secondary" style={{ fontSize: '11px' }}>
                {template.length > 60 ? `${template.substring(0, 60)}...` : template}
              </Text>
            </div>
          </Button>
        ))}
      </Space>
    </div>
  );

  if (!isUserAuthorized()) {
    return null;
  }

  if (!aiEnabled) {
    return (
      <Alert
        message="IA no disponible"
        description="La funcionalidad de respuesta inteligente está deshabilitada"
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
      />
    );
  }

  if (!canUseAI) {
    return (
      <Alert
        message="Sin permisos"
        description="No tienes autorización para usar la respuesta inteligente"
        type="warning"
        showIcon
        style={{ marginBottom: 16 }}
      />
    );
  }

  return (
      <Card 
        size="small" 
        className={`mw-ai-panel mb-4 ${className}`}
        data-busy={isTyping}
      >
      <Space direction="vertical" style={{ width: '100%' }} size="small">
        <div className="flex items-center justify-between">
          <Space>
            <RobotOutlined className="mw-ai-panel__icon" />
            <Text strong style={{ 
              color: 'rgba(51, 65, 85, 0.9)', 
              fontSize: '16px', 
              fontWeight: 600,
              letterSpacing: '-0.01em'
            }}>
              Asistente IA
            </Text>
            {isTyping && <Text type="secondary"><LoadingOutlined /> Generando respuesta…</Text>}
          </Space>
          
          <Space>
            <Popover
              content={templateContent}
              title="Plantillas rápidas"
              trigger="click"
              placement="topRight"
            >
              <Tooltip title="Plantillas rápidas">
                  <Button 
                    size="small" 
                    icon={<BulbOutlined />}
                    type="text"
                    className="mw-ai-panel__tool"
                  />
              </Tooltip>
            </Popover>
            
            <Popover
              content={settingsContent}
              title="Configuración IA"
              trigger="click"
              placement="topRight"
            >
              <Tooltip title="Configurar IA">
                  <Button 
                    size="small" 
                    icon={<SettingOutlined />}
                    type="text"
                    className="mw-ai-panel__tool"
                  />
              </Tooltip>
            </Popover>
          </Space>
        </div>

        <div>
            <Button
              type="primary"
              icon={loading ? <LoadingOutlined /> : <ThunderboltOutlined />}
              loading={loading}
              onClick={generateAIResponse}
              disabled={isTyping}
              size="large"
              block
              className="mw-ai-panel__primary"
            >
                {loading 
                  ? 'Generando respuesta...' 
                  : isTyping 
                    ? 'Escribiendo...'
                    : 'Generar respuesta con IA'
                }
            </Button>
        </div>

          <Paragraph 
            style={{ 
              fontSize: '12px', 
              margin: 0, 
              textAlign: 'center',
              color: 'rgba(71, 85, 105, 0.7)',
              fontWeight: 400,
              lineHeight: 1.4
            }}
          >
            La IA analizará el mensaje y el contexto para sugerir una respuesta apropiada con tono{' '}
            <strong style={{ color: 'rgba(51, 65, 85, 0.9)', fontWeight: 600 }}>
              {tone}
            </strong>
            . Siempre revisa la respuesta antes de enviarla.
          </Paragraph>
      </Space>
    </Card>
  );
};

export default AIReplyAssistant;
