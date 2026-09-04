import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from "antd";
import {
  CopyOutlined,
  DeleteOutlined,
  KeyOutlined,
  PlusOutlined,
  ReloadOutlined,
} from "@ant-design/icons";
import { api } from "../api";
import {
  INTEGRATION_API_KEYS_PATH,
  integrationApiKeyStatus,
  parseCreatedIntegrationApiKey,
  parseIntegrationApiKeyList,
} from "../integration-api-keys";
import type {
  CreatedTeacherIntegrationApiKey,
  TeacherIntegrationApiKey,
} from "../integration-api-keys";

const { Paragraph, Text, Title } = Typography;

function formatDate(value: string | null): string {
  if (!value) return "Nunca";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-ES", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function errorMessage(error: any, fallback: string): string {
  const responseMessage = error?.response?.data?.message;
  if (Array.isArray(responseMessage)) return responseMessage.join(". ");
  return typeof responseMessage === "string" ? responseMessage : fallback;
}

export function TeacherIntegrationKeys() {
  const [keys, setKeys] = useState<TeacherIntegrationApiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revealed, setRevealed] =
    useState<CreatedTeacherIntegrationApiKey | null>(null);
  const [form] = Form.useForm<{ name: string }>();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get(INTEGRATION_API_KEYS_PATH);
      setKeys(parseIntegrationApiKeyList(response.data));
    } catch (error) {
      message.error(
        errorMessage(error, "No se pudieron cargar las claves API"),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createKey = async ({ name }: { name: string }) => {
    setCreating(true);
    try {
      const response = await api.post(INTEGRATION_API_KEYS_PATH, {
        name: name.trim(),
      });
      const created = parseCreatedIntegrationApiKey(response.data);
      setKeys((current) => [
        created.key,
        ...current.filter((key) => key.id !== created.key.id),
      ]);
      setCreateOpen(false);
      form.resetFields();
      setRevealed(created);
      message.success("Clave API creada");
    } catch (error) {
      message.error(errorMessage(error, "No se pudo crear la clave API"));
    } finally {
      setCreating(false);
    }
  };

  const revokeKey = async (id: string) => {
    setRevokingId(id);
    try {
      await api.delete(`${INTEGRATION_API_KEYS_PATH}/${id}`);
      setKeys((current) =>
        current.map((key) =>
          key.id === id
            ? { ...key, active: false, revokedAt: new Date().toISOString() }
            : key,
        ),
      );
      message.success("Clave API revocada");
    } catch (error) {
      message.error(errorMessage(error, "No se pudo revocar la clave API"));
    } finally {
      setRevokingId(null);
    }
  };

  const copyRevealedKey = async () => {
    if (!revealed) return;
    try {
      await navigator.clipboard.writeText(revealed.apiKey);
      message.success("Clave copiada");
    } catch {
      message.error(
        "No se pudo copiar automáticamente; selecciónala y cópiala manualmente",
      );
    }
  };

  const closeRevealedKey = () => setRevealed(null);

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto" }}>
      <Space direction="vertical" size={16} style={{ width: "100%" }}>
        <div>
          <Title level={3} style={{ margin: 0 }}>
            Integraciones y API
          </Title>
          <Text type="secondary">Conecta tu panel de profesor con Hermes.</Text>
        </div>

        <Alert
          type="info"
          showIcon
          icon={<KeyOutlined />}
          message="Una clave compartida para MW Panel y Secretaría"
          description="Hermes puede usar esta misma clave para consultar, en modo de solo lectura, tus tareas, eventos y los recursos docentes que se incorporen al panel en el futuro."
        />

        <Card
          title="Claves API de Hermes"
          extra={
            <Space>
              <Button
                icon={<ReloadOutlined />}
                onClick={() => void load()}
                loading={loading}
              >
                Actualizar
              </Button>
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => {
                  form.setFieldsValue({ name: "Hermes" });
                  setCreateOpen(true);
                }}
              >
                Nueva clave
              </Button>
            </Space>
          }
        >
          <Paragraph type="secondary">
            Solo se guarda una huella segura. La clave completa aparecerá una
            única vez al crearla.
          </Paragraph>
          <Table<TeacherIntegrationApiKey>
            rowKey="id"
            loading={loading}
            dataSource={keys}
            pagination={false}
            locale={{
              emptyText: "Todavía no has creado ninguna clave para Hermes",
            }}
            scroll={{ x: 780 }}
            columns={[
              {
                title: "Nombre",
                dataIndex: "name",
                render: (name, key) => (
                  <Space direction="vertical" size={0}>
                    <Text strong>{name}</Text>
                    <Text code>{key.prefix}…</Text>
                  </Space>
                ),
              },
              {
                title: "Estado",
                dataIndex: "active",
                width: 120,
                render: (_, key) => {
                  const status = integrationApiKeyStatus(key);
                  if (status === "active")
                    return <Tag color="green">Activa</Tag>;
                  if (status === "expired")
                    return <Tag color="orange">Caducada</Tag>;
                  return <Tag>Revocada</Tag>;
                },
              },
              {
                title: "Creada",
                dataIndex: "createdAt",
                width: 190,
                render: formatDate,
              },
              {
                title: "Último uso",
                dataIndex: "lastUsedAt",
                width: 190,
                render: formatDate,
              },
              {
                title: "",
                key: "actions",
                width: 110,
                align: "right",
                render: (_, key) =>
                  integrationApiKeyStatus(key) === "active" ? (
                    <Popconfirm
                      title="¿Revocar esta clave?"
                      description="Hermes dejará de poder usarla de inmediato."
                      okText="Revocar"
                      cancelText="Cancelar"
                      okButtonProps={{ danger: true }}
                      onConfirm={() => revokeKey(key.id)}
                    >
                      <Button
                        danger
                        icon={<DeleteOutlined />}
                        loading={revokingId === key.id}
                      >
                        Revocar
                      </Button>
                    </Popconfirm>
                  ) : null,
              },
            ]}
          />
        </Card>
      </Space>

      <Modal
        title="Crear clave API para Hermes"
        open={createOpen}
        okText="Crear clave"
        cancelText="Cancelar"
        confirmLoading={creating}
        onOk={() => form.submit()}
        onCancel={() => {
          if (creating) return;
          setCreateOpen(false);
          form.resetFields();
        }}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={createKey}
          initialValues={{ name: "Hermes" }}
        >
          <Form.Item
            name="name"
            label="Nombre para reconocerla"
            rules={[
              {
                required: true,
                whitespace: true,
                message: "Escribe un nombre para la clave",
              },
              { max: 80, message: "El nombre no puede superar 80 caracteres" },
            ]}
          >
            <Input
              autoFocus
              placeholder="Ej.: Hermes del portátil"
              maxLength={80}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="Guarda tu nueva clave API"
        open={!!revealed}
        footer={[
          <Button
            key="copy"
            type="primary"
            icon={<CopyOutlined />}
            onClick={() => void copyRevealedKey()}
          >
            Copiar clave
          </Button>,
          <Button key="close" onClick={closeRevealedKey}>
            Ya la he guardado
          </Button>,
        ]}
        closable={false}
        maskClosable={false}
        keyboard={false}
      >
        <Alert
          type="warning"
          showIcon
          message="Esta es la única vez que se mostrará completa"
          description="Guárdala ahora en Hermes. Si la pierdes, tendrás que revocarla y crear otra."
          style={{ marginBottom: 16 }}
        />
        <Input.TextArea
          value={revealed?.apiKey || ""}
          readOnly
          autoSize={{ minRows: 3, maxRows: 5 }}
          style={{ fontFamily: "monospace", wordBreak: "break-all" }}
          onFocus={(event) => event.currentTarget.select()}
        />
      </Modal>
    </div>
  );
}
