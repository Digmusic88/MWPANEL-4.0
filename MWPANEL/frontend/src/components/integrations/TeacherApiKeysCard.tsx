import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Empty,
  Form,
  Input,
  List,
  Modal,
  Popconfirm,
  Space,
  Spin,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ApiOutlined,
  CopyOutlined,
  DeleteOutlined,
  KeyOutlined,
  PlusOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import personalApiKeysService from '@services/personalApiKeysService';
import { ApiKeySummary, CreateApiKeyResponse } from '@/types/personalApiKey';
import { SectionCard } from '@/components/ui';

const { Paragraph, Text, Title } = Typography;

const formatDate = (value: string | null): string => {
  if (!value) return 'Nunca';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
};

const getErrorMessage = (error: any, fallback: string): string =>
  error?.response?.data?.message || fallback;

const TeacherApiKeysCard: React.FC = () => {
  const [form] = Form.useForm<{ name: string }>();
  const [apiKeys, setApiKeys] = useState<ApiKeySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [createdCredential, setCreatedCredential] =
    useState<CreateApiKeyResponse | null>(null);

  const loadApiKeys = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(null);
      setApiKeys(await personalApiKeysService.list());
    } catch (error: any) {
      setLoadError(
        getErrorMessage(error, 'No se pudieron cargar las claves API')
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadApiKeys();
  }, [loadApiKeys]);

  const openCreateModal = () => {
    form.setFieldsValue({ name: 'Hermes' });
    setCreateModalOpen(true);
  };

  const closeCreateModal = () => {
    if (creating) return;
    setCreateModalOpen(false);
    form.resetFields();
  };

  const handleCreate = async ({ name }: { name: string }) => {
    try {
      setCreating(true);
      const result = await personalApiKeysService.create(name.trim());
      setApiKeys(current => [
        result.key,
        ...current.filter(item => item.id !== result.key.id),
      ]);
      setCreateModalOpen(false);
      form.resetFields();
      setCreatedCredential(result);
      message.success('Clave API generada');
    } catch (error: any) {
      message.error(getErrorMessage(error, 'No se pudo generar la clave API'));
    } finally {
      setCreating(false);
    }
  };

  const closeCredentialModal = () => {
    // El valor completo de la clave solo existe en este estado efímero.
    setCreatedCredential(null);
  };

  const copyCreatedApiKey = async () => {
    if (!createdCredential?.apiKey) return;

    try {
      await navigator.clipboard.writeText(createdCredential.apiKey);
      message.success('Clave copiada al portapapeles');
    } catch {
      message.error(
        'No se pudo copiar la clave. Selecciónala y cópiala manualmente.'
      );
    }
  };

  const handleRevoke = async (apiKey: ApiKeySummary) => {
    try {
      setRevokingId(apiKey.id);
      await personalApiKeysService.revoke(apiKey.id);
      setApiKeys(current =>
        current.map(item =>
          item.id === apiKey.id
            ? { ...item, revokedAt: new Date().toISOString() }
            : item
        )
      );
      message.success(`Clave “${apiKey.name}” revocada`);
    } catch (error: any) {
      message.error(getErrorMessage(error, 'No se pudo revocar la clave API'));
    } finally {
      setRevokingId(null);
    }
  };

  const renderApiKey = (apiKey: ApiKeySummary) => {
    const isRevoked = Boolean(apiKey.revokedAt);
    const isExpired = Boolean(
      apiKey.expiresAt && new Date(apiKey.expiresAt) <= new Date()
    );
    const isActive = !isRevoked && !isExpired;

    return (
      <List.Item
        key={apiKey.id}
        data-testid={`api-key-row-${apiKey.id}`}
        actions={[
          <Popconfirm
            key='revoke'
            title='¿Revocar esta clave API?'
            description='Hermes dejará de poder usarla de forma inmediata.'
            okText='Revocar'
            cancelText='Cancelar'
            okButtonProps={{ danger: true }}
            disabled={!isActive}
            onConfirm={() => handleRevoke(apiKey)}
          >
            <Button
              danger
              type='text'
              icon={<DeleteOutlined />}
              disabled={!isActive}
              loading={revokingId === apiKey.id}
              aria-label={`Revocar clave ${apiKey.name}`}
            >
              Revocar
            </Button>
          </Popconfirm>,
        ]}
      >
        <List.Item.Meta
          avatar={
            <KeyOutlined
              style={{ fontSize: 24, color: isActive ? '#1677ff' : '#8c8c8c' }}
            />
          }
          title={
            <Space wrap>
              <Text strong>{apiKey.name}</Text>
              <Tag
                color={isActive ? 'green' : isRevoked ? 'default' : 'orange'}
              >
                {isActive ? 'Activa' : isRevoked ? 'Revocada' : 'Caducada'}
              </Tag>
              <Text code>{apiKey.prefix}••••••••</Text>
            </Space>
          }
          description={
            <Space direction='vertical' size={4} style={{ width: '100%' }}>
              <Text type='secondary'>
                Creada: {formatDate(apiKey.createdAt)} · Último uso:{' '}
                {formatDate(apiKey.lastUsedAt)}
              </Text>
              {apiKey.expiresAt && (
                <Text type='secondary'>
                  Caduca: {formatDate(apiKey.expiresAt)}
                </Text>
              )}
              {apiKey.revokedAt && (
                <Text type='secondary'>
                  Revocada: {formatDate(apiKey.revokedAt)}
                </Text>
              )}
              <Space size={[4, 4]} wrap>
                {(apiKey.scopes || []).map(scope => (
                  <Tag key={scope}>{scope}</Tag>
                ))}
              </Space>
            </Space>
          }
        />
      </List.Item>
    );
  };

  return (
    <>
      <SectionCard
        title='Hermes y acceso API'
        icon={<ApiOutlined />}
        extra={
          <Button
            type='primary'
            icon={<PlusOutlined />}
            onClick={openCreateModal}
            aria-label='Generar clave'
          >
            Generar clave
          </Button>
        }
      >
        <Alert
          type='info'
          showIcon
          message='Una sola clave para MW Panel y Secretaría'
          description='Conecta Hermes con acceso de solo lectura a tus datos de profesor. La misma clave sirve en ambas plataformas y continuará dando acceso a las nuevas secciones de lectura que se incorporen en el futuro.'
          style={{ marginBottom: 20 }}
        />

        <Paragraph type='secondary'>
          Crea una clave distinta para cada dispositivo. Así podrás revocar una
          conexión sin afectar a las demás.
        </Paragraph>

        {loading ? (
          <div
            style={{ display: 'flex', justifyContent: 'center', padding: 32 }}
          >
            <Spin />
          </div>
        ) : loadError ? (
          <Alert
            type='error'
            showIcon
            message={loadError}
            action={
              <Button
                size='small'
                icon={<ReloadOutlined />}
                onClick={() => void loadApiKeys()}
              >
                Reintentar
              </Button>
            }
          />
        ) : (
          <List
            data-testid='api-key-list'
            itemLayout='horizontal'
            dataSource={apiKeys}
            renderItem={renderApiKey}
            locale={{
              emptyText: (
                <Empty description='Todavía no has generado ninguna clave API'>
                  <Button
                    type='primary'
                    icon={<PlusOutlined />}
                    onClick={openCreateModal}
                  >
                    Generar mi primera clave
                  </Button>
                </Empty>
              ),
            }}
          />
        )}
      </SectionCard>

      <Modal
        title='Generar una clave API'
        open={createModalOpen}
        onCancel={closeCreateModal}
        onOk={() => form.submit()}
        okText='Generar clave'
        cancelText='Cancelar'
        confirmLoading={creating}
        maskClosable={!creating}
      >
        <Alert
          type='warning'
          showIcon
          message='La clave completa solo se mostrará una vez'
          description='Guárdala en Hermes antes de cerrar la siguiente ventana.'
          style={{ marginBottom: 16 }}
        />
        <Form form={form} layout='vertical' onFinish={handleCreate}>
          <Form.Item
            name='name'
            label='Nombre de la conexión'
            rules={[
              {
                required: true,
                whitespace: true,
                message: 'Escribe un nombre para identificar la conexión',
              },
              {
                max: 80,
                message: 'El nombre no puede superar los 80 caracteres',
              },
            ]}
          >
            <Input
              autoFocus
              maxLength={80}
              placeholder='Por ejemplo: Hermes del portátil'
              prefix={<KeyOutlined />}
            />
          </Form.Item>
        </Form>
      </Modal>

      {createdCredential && (
        <Modal
          title='Clave API generada'
          open
          onCancel={closeCredentialModal}
          closable={false}
          maskClosable={false}
          keyboard={false}
          footer={[
            <Button key='done' type='primary' onClick={closeCredentialModal}>
              Ya la he guardado
            </Button>,
          ]}
        >
          <Alert
            type='success'
            showIcon
            message='Copia esta clave ahora'
            description='Por seguridad no podrás volver a verla. Si la pierdes, revócala y genera una nueva.'
            style={{ marginBottom: 16 }}
          />
          <Title level={5}>{createdCredential.key.name}</Title>
          <Input.Password
            value={createdCredential.apiKey}
            readOnly
            visibilityToggle
            aria-label='Clave API recién generada'
          />
          <Button
            block
            icon={<CopyOutlined />}
            onClick={copyCreatedApiKey}
            style={{ marginTop: 12 }}
          >
            Copiar clave
          </Button>
        </Modal>
      )}
    </>
  );
};

export default TeacherApiKeysCard;
