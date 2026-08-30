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
  Alert,
  Input,
  Row,
  Col
} from 'antd';
import {
  ThunderboltOutlined,
  BulbOutlined,
  SettingOutlined,
  LoadingOutlined,
  EditOutlined,
  SendOutlined,
} from '@ant-design/icons';
import '../../styles/ai-assistant.css';
import aiAssistantService, { AIComposeOptions } from '../../services/aiAssistantService';
import { useAuthStore } from '../../store/authStore';

const { Text, Paragraph } = Typography;
const { Option } = Select;
const { TextArea } = Input;

interface User {
  id: string;
  profile: {
    firstName: string;
    lastName: string;
  };
}

interface Student {
  id: string;
  user: {
    profile: {
      firstName: string;
      lastName: string;
    };
  };
}

interface AIMessageComposerProps {
  messageType?: 'announcement' | 'direct' | 'concern' | 'question' | 'request';
  recipientId?: string;
  recipients?: User[];
  students?: Student[];
  onMessageGenerated: (content: string) => void;
  className?: string;
}

const AIMessageComposer: React.FC<AIMessageComposerProps> = ({
  messageType = 'direct',
  recipientId,
  recipients = [],
  students = [],
  onMessageGenerated,
  className = '',
}) => {
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [canUseAI, setCanUseAI] = useState(false);
  const [tone, setTone] = useState<'formal' | 'empático' | 'informativo' | 'neutro'>('empático');
  const [isTyping, setIsTyping] = useState(false);
  const [intention, setIntention] = useState<string>('');
  const [selectedRecipientId, setSelectedRecipientId] = useState<string>(recipientId || '');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');

  useEffect(() => {
    checkAIAvailability();
  }, []);

  useEffect(() => {
    setSelectedRecipientId(recipientId || '');
  }, [recipientId]);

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
    return user?.role === 'teacher' || user?.role === 'admin' || user?.role === 'family';
  };

  const getRecipientName = () => {
    if (!selectedRecipientId) return '';
    const recipient = recipients.find(r => r.id === selectedRecipientId);
    return recipient 
      ? `${recipient.profile.firstName} ${recipient.profile.lastName}`
      : '';
  };

  const getRelatedStudentName = () => {
    if (!selectedStudentId) return undefined;
    const student = students.find(s => s.id === selectedStudentId);
    return student 
      ? `${student.user.profile.firstName} ${student.user.profile.lastName}`
      : undefined;
  };

  const generateAIMessage = async () => {
    if (!canUseAI || !aiEnabled || !isUserAuthorized()) {
      return;
    }

    if (!intention.trim()) {
      antdMessage.error('Por favor, describe qué quieres comunicar');
      return;
    }

    setLoading(true);
    setIsTyping(true);

    try {
      const composeOptions: AIComposeOptions = {
        recipientId: selectedRecipientId || undefined,
        recipientName: getRecipientName() || undefined,
        relatedStudent: getRelatedStudentName(),
        messageType,
        tone,
      };

      const aiResponse = await aiAssistantService.composeMessage(
        intention,
        composeOptions
      );

      await aiAssistantService.deliverResponse(
        aiResponse.content,
        (partialText) => {
          onMessageGenerated(partialText);
        },
        40
      );
      antdMessage.success('Mensaje generado con IA');
      
      // Limpiar la intención después de generar el mensaje
      setIntention('');
    } catch (err) {
      console.error('Error generating AI message:', err);
      antdMessage.error('Error al generar mensaje automático');
    } finally {
      setLoading(false);
      setIsTyping(false);
    }
  };

  const insertQuickTemplate = (template: string) => {
    const templates = aiAssistantService.getQuickTemplates(user?.role || 'teacher');
    let content = templates[template] || template;
    
    // Reemplazar placeholders
    const relatedStudent = getRelatedStudentName();
    if (relatedStudent) {
      content = content.replace('{estudiante}', relatedStudent);
    }

    onMessageGenerated(content);
    antdMessage.success('Plantilla insertada');
  };

  const intentionSuggestions = {
    announcement: [
      'Informar sobre un evento escolar importante',
      'Comunicar cambios en el horario',
      'Anunciar una reunión de padres', 
      'Notificar sobre actividades extracurriculares'
    ],
    direct: [
      'Informar sobre el progreso académico del estudiante',
      'Solicitar reunión para hablar sobre el comportamiento',
      'Comunicar una preocupación específica',
      'Felicitar por los logros del estudiante'
    ],
    concern: [
      'Expresar preocupación sobre el rendimiento académico',
      'Discutir problemas de comportamiento en clase',
      'Solicitar apoyo adicional para el estudiante',
      'Informar sobre dificultades observadas'
    ],
    question: [
      'Preguntar sobre la situación familiar del estudiante',
      'Consultar sobre necesidades especiales',
      'Solicitar información adicional',
      'Preguntar sobre disponibilidad para reunión'
    ],
    request: [
      'Solicitar documentación necesaria',
      'Pedir colaboración en una actividad',
      'Solicitar presencia en evento escolar',
      'Pedir apoyo para refuerzo en casa'
    ]
  };

  const settingsContent = (
    <div style={{ width: 300 }}>
      <div style={{ marginBottom: 16 }}>
        <Text strong>Tono del mensaje:</Text>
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

      <div style={{ marginBottom: 16 }}>
        <Text strong>Destinatario:</Text>
        <Select
          value={selectedRecipientId}
          onChange={setSelectedRecipientId}
          style={{ width: '100%', marginTop: 8 }}
          size="small"
          placeholder="Seleccionar destinatario"
          allowClear
        >
          {recipients.map(recipient => (
            <Option key={recipient.id} value={recipient.id}>
              {recipient.profile.firstName} {recipient.profile.lastName}
            </Option>
          ))}
        </Select>
      </div>

      <div style={{ marginBottom: 16 }}>
        <Text strong>Estudiante relacionado:</Text>
        <Select
          value={selectedStudentId}
          onChange={setSelectedStudentId}
          style={{ width: '100%', marginTop: 8 }}
          size="small"
          placeholder="Opcional"
          allowClear
        >
          {students.map(student => (
            <Option key={student.id} value={student.id}>
              {student.user.profile.firstName} {student.user.profile.lastName}
            </Option>
          ))}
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
    <div style={{ width: 350, maxHeight: 400, overflowY: 'auto' }}>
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
                {template.length > 80 ? `${template.substring(0, 80)}...` : template}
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

  if (!aiEnabled || !canUseAI) {
    return null;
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
              <EditOutlined className="mw-ai-panel__icon" />
              <Text strong style={{ 
                color: 'rgba(51, 65, 85, 0.9)', 
                fontSize: '16px', 
                fontWeight: 600,
                letterSpacing: '-0.01em'
              }}>
                Compositor IA
              </Text>
              {isTyping && <Text type="secondary"><LoadingOutlined /> Componiendo mensaje…</Text>}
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
                title="Configuración de composición"
                trigger="click"
                placement="topRight"
              >
                <Tooltip title="Configurar compositor">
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

          {/* Campo de intención */}
          <div>
            <Text style={{ 
              color: 'rgba(71, 85, 105, 0.8)', 
              fontSize: '13px',
              fontWeight: 500
            }}>
              Describe qué quieres comunicar:
            </Text>
            <TextArea
              value={intention}
              onChange={(e) => setIntention(e.target.value)}
              placeholder="Ej: Quiero informar a los padres sobre el excelente progreso del estudiante en matemáticas..."
              autoSize={{ minRows: 2, maxRows: 4 }}
              className="mw-ai-panel__input"
            />
          </div>

          {/* Sugerencias rápidas */}
          {intentionSuggestions[messageType] && (
            <div>
              <Text style={{ 
                fontSize: '11px',
                color: 'rgba(71, 85, 105, 0.7)',
                fontWeight: 500
              }}>
                Sugerencias:
              </Text>
              <Row gutter={[4, 4]} style={{ marginTop: 4 }}>
                {intentionSuggestions[messageType].slice(0, 3).map((suggestion, index) => (
                  <Col key={index}>
                    <Button
                      size="small"
                      type="text"
                      onClick={() => setIntention(suggestion)}
                      className="mw-ai-panel__suggestion"
                    >
                      {suggestion.length > 30 ? `${suggestion.substring(0, 27)}...` : suggestion}
                    </Button>
                  </Col>
                ))}
              </Row>
            </div>
          )}

          <div>
              <Button
                type="primary"
                icon={loading ? <LoadingOutlined /> : <SendOutlined />}
                loading={loading}
                onClick={generateAIMessage}
                disabled={isTyping || !intention.trim()}
                size="large"
                block
                className="mw-ai-panel__primary"
              >
                  {loading 
                    ? 'Componiendo mensaje...' 
                    : isTyping 
                      ? 'Escribiendo...'
                      : 'Componer mensaje con IA'
                  }
              </Button>
          </div>

            <Paragraph 
              style={{ 
                fontSize: '11px', 
                margin: 0, 
                textAlign: 'center',
                color: 'rgba(71, 85, 105, 0.7)',
                fontWeight: 400,
                lineHeight: 1.4
              }}
            >
              La IA creará un mensaje personalizado con tono{' '}
              <strong style={{ color: 'rgba(51, 65, 85, 0.9)', fontWeight: 600 }}>
                {tone}
              </strong>
              {getRecipientName() && ` para ${getRecipientName()}`}
              {getRelatedStudentName() && ` sobre ${getRelatedStudentName()}`}
              . Revisa antes de enviar.
            </Paragraph>
        </Space>
      </Card>
  );
};

export default AIMessageComposer;
