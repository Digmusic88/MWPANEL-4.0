import React, { useState } from 'react';
import { Modal, message } from 'antd';
import { CheckCircleOutlined, SendOutlined, ClockCircleOutlined } from '@ant-design/icons';
import apiClient from '@services/apiClient';

interface PublishTaskModalProps {
  open: boolean;
  taskId: string | null;
  onClose: () => void;
  onPublished: () => void;
}

const PublishTaskModal: React.FC<PublishTaskModalProps> = ({ open, taskId, onClose, onPublished }) => {
  const [publishing, setPublishing] = useState(false);

  const handlePublishNow = async () => {
    if (!taskId) return;
    setPublishing(true);
    try {
      await apiClient.patch(`/tasks/${taskId}`, { status: 'published' });
      message.success('Tarea publicada');
      onPublished();
      onClose();
    } catch {
      message.error('No se pudo publicar la tarea');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <Modal
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 48, height: 48, background: '#f6ffed', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <CheckCircleOutlined style={{ color: '#52c41a', fontSize: 20 }} />
          </div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 600 }}>¡Tarea creada!</div>
            <div style={{ fontSize: 13, color: '#8c8c8c' }}>¿Qué deseas hacer ahora?</div>
          </div>
        </div>
      }
      open={open}
      onCancel={onClose}
      footer={null}
      width={480}
      centered
      closable={false}
    >
      <div style={{ padding: '16px 0' }}>
        <p style={{ color: '#595959', marginBottom: 24 }}>
          Tu tarea se ha guardado como <strong>borrador</strong>. Puedes publicarla ahora para
          que los estudiantes la reciban inmediatamente, o dejarla para más tarde.
        </p>

        <div style={{ display: 'grid', gap: 12 }}>
          <button
            onClick={handlePublishNow}
            disabled={publishing}
            style={{
              display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left',
              border: '2px solid #b7eb8f', background: '#f6ffed', borderRadius: 8,
              padding: 16, cursor: publishing ? 'wait' : 'pointer',
            }}
          >
            <SendOutlined style={{ color: '#52c41a', fontSize: 20 }} />
            <div>
              <div style={{ fontWeight: 600, color: '#237804' }}>Publicar inmediatamente</div>
              <div style={{ fontSize: 13, color: '#389e0d' }}>Los estudiantes la recibirán ahora mismo</div>
            </div>
          </button>

          <button
            onClick={onClose}
            style={{
              display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left',
              border: '2px solid #91caff', background: '#e6f4ff', borderRadius: 8,
              padding: 16, cursor: 'pointer',
            }}
          >
            <ClockCircleOutlined style={{ color: '#1677ff', fontSize: 20 }} />
            <div>
              <div style={{ fontWeight: 600, color: '#0958d9' }}>Dejar para más tarde</div>
              <div style={{ fontSize: 13, color: '#1677ff' }}>Se mantendrá como borrador hasta que la publiques</div>
            </div>
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default PublishTaskModal;
