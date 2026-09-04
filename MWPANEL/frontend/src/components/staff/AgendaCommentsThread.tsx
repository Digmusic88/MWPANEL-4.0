import React, { useMemo, useState } from 'react';
import { Avatar, Button, Input, Popconfirm, Skeleton, Space, Tooltip, Typography } from 'antd';
import {
  CaretDownOutlined,
  CaretRightOutlined,
  CommentOutlined,
  DeleteOutlined,
  EditOutlined,
  SaveOutlined,
  SendOutlined,
  UndoOutlined,
  UserOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import type { StaffMeetingAgendaComment, StaffUserRef } from '@/types/staff';
import {
  useAgendaComments,
  useCreateAgendaComment,
  useDeleteAgendaComment,
  useUpdateAgendaComment,
} from '@/hooks/useStaffMeetings';
import { useAuth } from '@/hooks/useAuth';

const { Text, Paragraph } = Typography;
const { TextArea } = Input;

interface AgendaCommentsThreadProps {
  meetingId: string;
  agendaId: string;
}

const getAuthorName = (author?: StaffUserRef | null) => {
  const fullName = `${author?.profile?.firstName || ''} ${author?.profile?.lastName || ''}`.trim();
  if (fullName) return fullName;
  return author?.email?.split('@')[0] || 'Usuario no disponible';
};

const countThread = (comments: StaffMeetingAgendaComment[]): number =>
  comments.reduce((total, comment) => total + 1 + countThread(comment.replies || []), 0);

export const AgendaCommentsThread: React.FC<AgendaCommentsThreadProps> = ({ meetingId, agendaId }) => {
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<StaffMeetingAgendaComment | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const { data: comments = [], isLoading, isError, refetch } = useAgendaComments(meetingId, agendaId);
  const createComment = useCreateAgendaComment();
  const updateComment = useUpdateAgendaComment();
  const deleteComment = useDeleteAgendaComment();
  const { user } = useAuth();
  const totalComments = useMemo(() => countThread(comments), [comments]);

  const publish = async () => {
    const content = draft.trim();
    if (!content || createComment.isPending) return;
    await createComment.mutateAsync({
      meetingId,
      agendaId,
      data: {
        content,
        parentCommentId: replyTo?.id,
      },
    });
    setDraft('');
    setReplyTo(null);
    setExpanded(true);
  };

  const beginReply = (comment: StaffMeetingAgendaComment) => {
    setReplyTo(comment);
    setDraft('');
  };

  const beginEdit = (comment: StaffMeetingAgendaComment) => {
    setEditingId(comment.id);
    setEditDraft(comment.content);
    setReplyTo(null);
    setDraft('');
  };

  const saveEdit = async (commentId: string) => {
    const content = editDraft.trim();
    if (!content || updateComment.isPending) return;
    await updateComment.mutateAsync({
      meetingId,
      agendaId,
      commentId,
      data: { content },
    });
    setEditingId(null);
    setEditDraft('');
  };

  const renderComment = (comment: StaffMeetingAgendaComment, depth = 0): React.ReactNode => {
    const authorName = getAuthorName(comment.author);
    const timestamp = dayjs(comment.createdAt);
    const isDeleted = Boolean(comment.deletedAt);
    const isOwn = Boolean(user?.id && comment.authorId === user.id);
    const canEdit = !isDeleted && (isOwn || user?.role === 'admin');
    const canDelete = !isDeleted && isOwn;
    const wasEdited = !isDeleted && dayjs(comment.updatedAt).diff(timestamp, 'second') > 1;
    return (
      <div
        key={comment.id}
        style={{
          marginLeft: depth ? Math.min(depth, 3) * 28 : 0,
          paddingLeft: depth ? 12 : 0,
          borderLeft: depth ? '2px solid #dbe8e0' : undefined,
          marginTop: depth ? 10 : 0,
        }}
      >
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <Avatar
            size={32}
            src={isDeleted ? undefined : comment.author?.profile?.avatarUrl}
            icon={<UserOutlined />}
            style={{ flex: '0 0 auto', backgroundColor: '#6D9F83' }}
          />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                background: '#f4f7f5',
                border: '1px solid #e1e9e4',
                borderRadius: '4px 14px 14px 14px',
                padding: '8px 11px',
              }}
            >
              <Space size={6} wrap>
                <Text strong style={{ color: '#355947', fontSize: 13 }}>
                  {isDeleted ? 'Comentario eliminado' : authorName}
                </Text>
                <Tooltip title={timestamp.format('DD/MM/YYYY HH:mm:ss')}>
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    {timestamp.format('DD MMM YYYY · HH:mm')}
                  </Text>
                </Tooltip>
                {wasEdited && <Text type="secondary" style={{ fontSize: 11 }}>(editado)</Text>}
              </Space>
              {editingId === comment.id ? (
                <div style={{ marginTop: 7 }}>
                  <TextArea
                    value={editDraft}
                    onChange={event => setEditDraft(event.target.value)}
                    autoSize={{ minRows: 2, maxRows: 5 }}
                    maxLength={2000}
                    showCount
                    autoFocus
                  />
                  <Space size={6} style={{ marginTop: 7 }}>
                    <Button
                      type="primary"
                      size="small"
                      icon={<SaveOutlined />}
                      disabled={!editDraft.trim()}
                      loading={updateComment.isPending}
                      onClick={() => void saveEdit(comment.id)}
                      style={{ background: '#6D9F83' }}
                    >
                      Guardar
                    </Button>
                    <Button
                      size="small"
                      onClick={() => { setEditingId(null); setEditDraft(''); }}
                    >
                      Cancelar
                    </Button>
                  </Space>
                </div>
              ) : (
                <Paragraph
                  type={isDeleted ? 'secondary' : undefined}
                  italic={isDeleted}
                  style={{ margin: '3px 0 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 13 }}
                >
                  {isDeleted ? 'Este comentario ha sido eliminado por su autor.' : comment.content}
                </Paragraph>
              )}
            </div>
            {editingId !== comment.id && (
              <Space size={2} wrap>
                {!isDeleted && (
                  <Button
                    type="text"
                    size="small"
                    icon={<UndoOutlined />}
                    onClick={() => beginReply(comment)}
                    style={{ height: 26, paddingInline: 6, color: '#577a68', fontSize: 12 }}
                  >
                    Responder
                  </Button>
                )}
                {canEdit && (
                  <Button
                    type="text"
                    size="small"
                    icon={<EditOutlined />}
                    onClick={() => beginEdit(comment)}
                    style={{ height: 26, paddingInline: 6, color: '#577a68', fontSize: 12 }}
                  >
                    Editar
                  </Button>
                )}
                {canDelete && (
                  <Popconfirm
                    title="Eliminar comentario"
                    description={comment.replies?.length
                      ? 'Se ocultará tu comentario, pero se conservarán sus respuestas.'
                      : 'Esta acción no se puede deshacer.'}
                    okText="Eliminar"
                    cancelText="Cancelar"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => deleteComment.mutateAsync({ meetingId, agendaId, commentId: comment.id })}
                  >
                    <Button
                      type="text"
                      danger
                      size="small"
                      icon={<DeleteOutlined />}
                      loading={deleteComment.isPending && deleteComment.variables?.commentId === comment.id}
                      style={{ height: 26, paddingInline: 6, fontSize: 12 }}
                    >
                      Eliminar
                    </Button>
                  </Popconfirm>
                )}
              </Space>
            )}
          </div>
        </div>
        {(comment.replies || []).map(reply => renderComment(reply, depth + 1))}
      </div>
    );
  };

  return (
    <div style={{ borderTop: '1px solid #edf0ee', marginTop: 8, paddingTop: 5 }}>
      <Button
        type="text"
        size="small"
        block
        onClick={() => setExpanded(value => !value)}
        icon={expanded ? <CaretDownOutlined /> : <CaretRightOutlined />}
        style={{
          display: 'flex',
          justifyContent: 'flex-start',
          color: '#47735C',
          fontWeight: 600,
          paddingInline: 4,
        }}
      >
        <CommentOutlined />
        {isLoading
          ? 'Comentarios'
          : `${totalComments} ${totalComments === 1 ? 'comentario' : 'comentarios'}`}
      </Button>

      {expanded && (
        <div style={{ padding: '8px 2px 2px' }}>
          {isLoading ? (
            <Skeleton active avatar paragraph={{ rows: 2 }} />
          ) : isError ? (
            <Button type="link" onClick={() => refetch()} style={{ paddingInline: 0 }}>
              No se pudieron cargar. Reintentar
            </Button>
          ) : comments.length ? (
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              {comments.map(comment => renderComment(comment))}
            </Space>
          ) : (
            <Text type="secondary" style={{ display: 'block', marginBottom: 10, fontSize: 12 }}>
              Aún no hay comentarios. Abre la conversación sobre este punto.
            </Text>
          )}

          <div style={{ marginTop: 12 }}>
            {replyTo && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  background: '#edf5f0',
                  color: '#47735C',
                  borderRadius: '8px 8px 0 0',
                  padding: '6px 10px',
                  fontSize: 12,
                }}
              >
                <span>Respondiendo a <strong>{getAuthorName(replyTo.author)}</strong></span>
                <Button
                  type="text"
                  size="small"
                  onClick={() => { setReplyTo(null); setDraft(''); }}
                  style={{ height: 22, paddingInline: 4 }}
                >
                  Cancelar
                </Button>
              </div>
            )}
            <TextArea
              value={draft}
              onChange={event => setDraft(event.target.value)}
              placeholder={replyTo ? 'Escribe tu respuesta…' : 'Escribe un comentario sobre este punto…'}
              autoSize={{ minRows: 2, maxRows: 5 }}
              maxLength={2000}
              showCount
              onKeyDown={event => {
                if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                  event.preventDefault();
                  void publish();
                }
              }}
              style={{ borderRadius: replyTo ? '0 0 8px 8px' : 8 }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
              <Text type="secondary" style={{ fontSize: 11 }}>Ctrl/⌘ + Intro para publicar</Text>
              <Button
                type="primary"
                size="small"
                icon={<SendOutlined />}
                disabled={!draft.trim()}
                loading={createComment.isPending}
                onClick={() => void publish()}
                style={{ background: '#6D9F83' }}
              >
                {replyTo ? 'Responder' : 'Publicar'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
