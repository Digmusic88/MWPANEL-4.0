/**
 * @archivo: GroupChatsPage.tsx
 * @modulo: Communications - Group Chats
 * @funcion: Pagina principal para gestionar grupos de chat estilo WhatsApp
 * @creado_por: Sistema de Grupos MW Panel 2.0
 * @fecha: 2025-12-15
 * @actualizado: 2026-02-10 - Rediseno movil tipo WhatsApp
 */

import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
} from 'react';
import DOMPurify from 'dompurify';
import { useLocation } from 'react-router-dom';
import {
  Button,
  Typography,
  Spin,
  Empty,
  Avatar,
  List,
  Space,
  Input,
  Badge,
  Tooltip,
  message,
  Modal,
  Dropdown,
} from 'antd';
import {
  TeamOutlined,
  PlusOutlined,
  UserOutlined,
  ArrowLeftOutlined,
  ClockCircleOutlined,
  SearchOutlined,
  SettingOutlined,
  PaperClipOutlined,
  FileOutlined,
  DeleteOutlined,
  FilePdfOutlined,
  FileImageOutlined,
  FileWordOutlined,
  FileExcelOutlined,
  PlayCircleOutlined,
  SoundOutlined,
  DownloadOutlined,
  MessageOutlined,
  EyeOutlined,
  EditOutlined,
  MoreOutlined,
  EyeInvisibleOutlined,
} from '@ant-design/icons';
import { format, isToday, isYesterday } from 'date-fns';
import { es } from 'date-fns/locale';

import { useAuthStore } from '../../store/authStore';
import { useResponsive } from '../../hooks/useResponsive';
import { useGroupChats } from '../../hooks/useGroupChats';
import CreateGroupChatModal from '../../components/communications/CreateGroupChatModal';
import { GroupMembersPanel } from '../../components/communications/GroupMembersPanel';
import MessagingEditor, {
  isMeaningfulMessageHtml,
  sanitizeMessageHtml,
} from '../../components/communications/MessagingEditor';
import VoiceNotePlayer from '../../components/communications/VoiceNotePlayer';
import ImageWithAuth from '../../components/communications/ImageWithAuth';
import VideoWithAuth from '../../components/communications/VideoWithAuth';
import MediaGalleryModal from '../../components/communications/MediaGalleryModal';
import type { GalleryMediaItem } from '../../components/communications/MediaGalleryModal';
import LinkPreviewCard, {
  extractUrls,
} from '../../components/communications/LinkPreviewCard';
import YouTubePlayerModal from '../../components/communications/YouTubePlayerModal';
import VoiceRecorderButton from '../../components/communications/VoiceRecorderButton';
import apiClient from '../../services/apiClient';
import type {
  GroupChatSummary,
  GroupChatMessage,
} from '../../services/communications.service';
import '../../styles/chat-experience.css';

const { Title, Text } = Typography;

const GroupChatsPage: React.FC = () => {
  const location = useLocation();
  const { user } = useAuthStore();
  const { isMobile, width: viewportWidth } = useResponsive();
  const useSinglePane = viewportWidth < 1200;

  const {
    groups,
    currentGroup,
    messages,
    availableUsers,
    loading,
    loadingMessages,
    loadingMoreMessages,
    hasMoreMessages,
    error,
    fetchGroups,
    selectGroup,
    clearSelectedGroup,
    updateGroup,
    sendMessage,
    fetchAvailableUsers,
    addMembers,
    removeMember,
    leaveGroup,
    promoteMember,
    demoteMember,
    editMessage,
    deleteMessage,
    markGroupAsUnread,
    loadMoreMessages,
  } = useGroupChats();

  const [searchTerm, setSearchTerm] = useState('');
  const [messageContent, setMessageContent] = useState('');
  const [sending, setSending] = useState(false);
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [membersDrawerVisible, setMembersDrawerVisible] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [voiceRecorderActive, setVoiceRecorderActive] = useState(false);
  const [historyAnnouncement, setHistoryAnnouncement] = useState('');
  const [historyLayoutVersion, setHistoryLayoutVersion] = useState(0);
  const messagesListRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pendingHistoryScrollRef = useRef<{
    groupId: string;
    scrollHeight: number;
    scrollTop: number;
  } | null>(null);
  const activeGroupIdRef = useRef<string | null>(null);
  const suppressNextAutoScrollRef = useRef(false);
  const chatHeaderRef = useRef<HTMLDivElement>(null);
  const groupButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const returnFocusGroupRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const groupDraftsRef = useRef<
    Record<string, { content: string; files: File[] }>
  >({});
  const handledGroupLinkRef = useRef<string | null>(null);

  const [editingMessage, setEditingMessage] = useState<GroupChatMessage | null>(
    null
  );
  const [editMessageContent, setEditMessageContent] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [showSeenByModal, setShowSeenByModal] = useState(false);
  const [seenByList, setSeenByList] = useState<any[]>([]);

  // Media gallery modal state (images + videos)
  const [galleryVisible, setGalleryVisible] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);

  // YouTube player modal state
  const [youtubeVisible, setYoutubeVisible] = useState(false);
  const [youtubeVideoId, setYoutubeVideoId] = useState('');
  const [youtubeTitle, setYoutubeTitle] = useState('');

  useEffect(() => {
    fetchGroups();
    // Solo admin/profesor pueden crear grupos y ver usuarios disponibles.
    // Las familias/alumnos no deben llamar a este endpoint (devolvía 403).
    if (user?.role === 'admin' || user?.role === 'teacher') {
      fetchAvailableUsers();
    }
  }, [fetchGroups, fetchAvailableUsers, user?.role]);

  const rememberCurrentGroupDraft = useCallback(() => {
    if (!currentGroup) return;
    groupDraftsRef.current[currentGroup.id] = {
      content: messageContent,
      files: selectedFiles,
    };
  }, [currentGroup, messageContent, selectedFiles]);

  const openGroup = useCallback(
    async (groupId: string) => {
      if (voiceRecorderActive || sending) {
        message.warning(
          voiceRecorderActive
            ? 'Finaliza o cancela la nota de voz antes de cambiar de grupo'
            : 'Espera a que termine el envío antes de cambiar de grupo'
        );
        return;
      }
      returnFocusGroupRef.current = groupId;
      rememberCurrentGroupDraft();
      const savedDraft = groupDraftsRef.current[groupId];
      setMessageContent(savedDraft?.content || '');
      setSelectedFiles(savedDraft?.files || []);
      await selectGroup(groupId);
    },
    [rememberCurrentGroupDraft, selectGroup, sending, voiceRecorderActive]
  );

  const returnToGroupList = useCallback(() => {
    if (voiceRecorderActive || sending) {
      message.warning(
        voiceRecorderActive
          ? 'Finaliza o cancela la nota de voz antes de volver'
          : 'Espera a que termine el envío antes de volver'
      );
      return;
    }
    rememberCurrentGroupDraft();
    setMessageContent('');
    setSelectedFiles([]);
    clearSelectedGroup();
  }, [
    clearSelectedGroup,
    rememberCurrentGroupDraft,
    sending,
    voiceRecorderActive,
  ]);

  useEffect(() => {
    const linkedGroupId = new URLSearchParams(location.search).get('groupId');
    if (!linkedGroupId || handledGroupLinkRef.current === linkedGroupId) return;
    if (voiceRecorderActive || sending) return;
    handledGroupLinkRef.current = linkedGroupId;
    void openGroup(linkedGroupId);
  }, [location.search, openGroup, sending, voiceRecorderActive]);

  useEffect(() => {
    if (!useSinglePane) return;
    const frame = requestAnimationFrame(() => {
      if (currentGroup) {
        chatHeaderRef.current?.focus();
      } else if (returnFocusGroupRef.current) {
        groupButtonRefs.current.get(returnFocusGroupRef.current)?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [currentGroup?.id, useSinglePane]);

  useLayoutEffect(() => {
    const pendingScroll = pendingHistoryScrollRef.current;
    if (!pendingScroll) return;

    if (!currentGroup || pendingScroll.groupId !== currentGroup.id) {
      pendingHistoryScrollRef.current = null;
      return;
    }

    const messageList = messagesListRef.current;
    if (!messageList) return;

    const addedHeight = messageList.scrollHeight - pendingScroll.scrollHeight;
    messageList.scrollTop = pendingScroll.scrollTop + Math.max(0, addedHeight);
    pendingHistoryScrollRef.current = null;
    suppressNextAutoScrollRef.current = true;
  }, [currentGroup?.id, historyLayoutVersion]);

  useEffect(() => {
    if (suppressNextAutoScrollRef.current) {
      suppressNextAutoScrollRef.current = false;
      return;
    }
    if (pendingHistoryScrollRef.current) return;

    const reduceMotion = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    messagesEndRef.current?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  }, [historyLayoutVersion, messages]);

  useEffect(() => {
    activeGroupIdRef.current = currentGroup?.id || null;
    setHistoryAnnouncement('');
    pendingHistoryScrollRef.current = null;
  }, [currentGroup?.id]);

  const handleLoadEarlierMessages = useCallback(async () => {
    if (!currentGroup || loadingMoreMessages) return;

    setHistoryAnnouncement('');
    const messageList = messagesListRef.current;
    if (messageList) {
      pendingHistoryScrollRef.current = {
        groupId: currentGroup.id,
        scrollHeight: messageList.scrollHeight,
        scrollTop: messageList.scrollTop,
      };
    }

    const requestedGroupId = currentGroup.id;
    const loadedCount = await loadMoreMessages(requestedGroupId);
    if (activeGroupIdRef.current !== requestedGroupId) return;
    if (loadedCount < 0) {
      pendingHistoryScrollRef.current = null;
      setHistoryAnnouncement('No se pudieron cargar los mensajes anteriores');
      return;
    }
    if (loadedCount === 0) {
      pendingHistoryScrollRef.current = null;
      setHistoryAnnouncement('No hay más mensajes anteriores para mostrar');
      return;
    }

    setHistoryLayoutVersion(version => version + 1);
    setHistoryAnnouncement(
      `Se han cargado ${loadedCount} mensaje${loadedCount === 1 ? '' : 's'} anterior${loadedCount === 1 ? '' : 'es'}`
    );
  }, [currentGroup, loadMoreMessages, loadingMoreMessages]);

  const canCreateGroup = user?.role === 'admin' || user?.role === 'teacher';

  const formatMessageTime = (dateString: string) => {
    const date = new Date(dateString);
    if (isToday(date)) {
      return format(date, 'HH:mm', { locale: es });
    } else if (isYesterday(date)) {
      return `Ayer ${format(date, 'HH:mm', { locale: es })}`;
    } else {
      return format(date, 'dd/MM/yyyy HH:mm', { locale: es });
    }
  };

  const filteredGroups = groups.filter(group =>
    group.title.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const allowedFileTypes = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'image/svg+xml',
    'audio/mpeg',
    'audio/wav',
    'audio/ogg',
    'audio/webm',
    'audio/mp4',
    'audio/x-m4a',
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'application/zip',
    'application/x-rar-compressed',
    'application/x-7z-compressed',
  ];

  const getFileIcon = (mimeType: string) => {
    if (mimeType.startsWith('image/'))
      return <FileImageOutlined style={{ color: '#52c41a' }} />;
    if (mimeType === 'application/pdf')
      return <FilePdfOutlined style={{ color: '#ff4d4f' }} />;
    if (mimeType.includes('word'))
      return <FileWordOutlined style={{ color: '#1890ff' }} />;
    if (mimeType.includes('excel') || mimeType.includes('spreadsheet'))
      return <FileExcelOutlined style={{ color: '#52c41a' }} />;
    if (mimeType.startsWith('video/'))
      return <PlayCircleOutlined style={{ color: '#6D9F83' }} />;
    if (mimeType.startsWith('audio/'))
      return <SoundOutlined style={{ color: '#fa8c16' }} />;
    return <FileOutlined style={{ color: '#8c8c8c' }} />;
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const downloadAttachment = async (attachmentId: string, filename: string) => {
    try {
      const response = await apiClient.get(
        `/communications/attachments/${attachmentId}/download`,
        {
          responseType: 'blob',
        }
      );
      const objectUrl = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(objectUrl);
    } catch (error) {
      console.error('Error downloading group attachment:', error);
      message.error('No se pudo descargar el archivo');
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const validFiles = files.filter(file => {
      if (!allowedFileTypes.includes(file.type)) {
        message.error(`Tipo de archivo no permitido: ${file.name}`);
        return false;
      }
      if (file.size > 50 * 1024 * 1024) {
        message.error(`Archivo muy grande (max 50MB): ${file.name}`);
        return false;
      }
      return true;
    });

    if (selectedFiles.length + validFiles.length > 10) {
      message.warning('Maximo 10 archivos por mensaje');
      return;
    }

    setSelectedFiles(prev => [...prev, ...validFiles]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
  };

  const isMessageEmpty = (content: string) => {
    return !isMeaningfulMessageHtml(content);
  };

  const handleSendMessage = async (): Promise<boolean> => {
    if (
      (isMessageEmpty(messageContent) && selectedFiles.length === 0) ||
      !currentGroup ||
      sending
    )
      return false;

    const safeContent = sanitizeMessageHtml(messageContent);
    setSending(true);
    try {
      const sentMessage = await sendMessage(
        currentGroup.id,
        safeContent,
        selectedFiles.length > 0 ? selectedFiles : undefined
      );
      if (!sentMessage) return false;
      setMessageContent('');
      setSelectedFiles([]);
      delete groupDraftsRef.current[currentGroup.id];
      return true;
    } catch (error) {
      console.error('Error sending message:', error);
      return false;
    } finally {
      setSending(false);
    }
  };

  const handleSendVoice = async (
    file: File,
    _duration: number
  ): Promise<boolean> => {
    if (!currentGroup || sending) return false;
    setSending(true);
    try {
      const sentMessage = await sendMessage(currentGroup.id, '', [file]);
      return Boolean(sentMessage);
    } catch (err) {
      console.error('Error sending voice note:', err);
      return false;
    } finally {
      setSending(false);
    }
  };

  const canUseVoice = user?.role === 'teacher' || user?.role === 'admin';

  const canSeeSeenBy = user?.role === 'admin' || user?.role === 'teacher';

  const canEditMessage = (msg: GroupChatMessage) => {
    if (msg.sender.id !== user?.id) return false;
    const createdAt = new Date(msg.createdAt);
    const hoursElapsed = (Date.now() - createdAt.getTime()) / (1000 * 60 * 60);
    return hoursElapsed <= 24;
  };

  const canDeleteMessage = (msg: GroupChatMessage) => {
    const isOwner = msg.sender.id === user?.id;
    const isPlatformAdmin = user?.role === 'admin';
    if (isPlatformAdmin) return true;
    const isGroupAdmin =
      currentGroup?.participants?.some(p => p.id === user?.id && p.isAdmin) ||
      currentGroup?.createdById === user?.id;
    if (isGroupAdmin) return true;
    if (isOwner) {
      const createdAt = new Date(msg.createdAt);
      const hoursElapsed =
        (Date.now() - createdAt.getTime()) / (1000 * 60 * 60);
      return hoursElapsed <= 1;
    }
    return false;
  };

  const formatSeenByDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const hoursAgo = (now.getTime() - date.getTime()) / (1000 * 60 * 60);
    if (hoursAgo < 24) {
      return format(date, 'HH:mm', { locale: es });
    } else if (isYesterday(date)) {
      return `Ayer ${format(date, 'HH:mm', { locale: es })}`;
    } else {
      return format(date, "d MMM yyyy 'a las' HH:mm", { locale: es });
    }
  };

  const handleStartEdit = (msg: GroupChatMessage) => {
    setEditingMessage(msg);
    setEditMessageContent(msg.content);
  };

  const handleSaveEdit = async () => {
    if (!editingMessage || !currentGroup) return;
    if (!isMeaningfulMessageHtml(editMessageContent)) {
      message.error('El mensaje no puede estar vacio');
      return;
    }
    setSavingEdit(true);
    const success = await editMessage(
      currentGroup.id,
      editingMessage.id,
      sanitizeMessageHtml(editMessageContent)
    );
    setSavingEdit(false);
    if (success) {
      setEditingMessage(null);
      setEditMessageContent('');
    }
  };

  const handleDeleteMessage = async (msg: GroupChatMessage) => {
    if (!currentGroup) return;
    await deleteMessage(currentGroup.id, msg.id);
  };

  const handleSeenByClick = (seenBy: any[]) => {
    setSeenByList(seenBy);
    setShowSeenByModal(true);
  };

  // Collect all image and video attachments for gallery
  const allGalleryMedia: GalleryMediaItem[] = React.useMemo(() => {
    const media: GalleryMediaItem[] = [];
    messages.forEach(msg => {
      const senderName =
        `${msg.sender.firstName} ${msg.sender.lastName}`.trim();
      msg.attachments?.forEach(att => {
        if (att.mimeType?.startsWith('image/')) {
          media.push({
            id: att.id,
            filename: att.originalName || att.filename,
            sender: senderName,
            date: formatMessageTime(msg.createdAt),
            type: 'image',
          });
        } else if (att.mimeType?.startsWith('video/')) {
          media.push({
            id: att.id,
            filename: att.originalName || att.filename,
            sender: senderName,
            date: formatMessageTime(msg.createdAt),
            type: 'video',
          });
        }
      });
    });
    return media;
  }, [messages]);

  const openGallery = (attachmentId: string) => {
    const idx = allGalleryMedia.findIndex(item => item.id === attachmentId);
    setGalleryIndex(idx >= 0 ? idx : 0);
    setGalleryVisible(true);
  };

  const openYoutube = (videoId: string, title: string) => {
    setYoutubeVideoId(videoId);
    setYoutubeTitle(title);
    setYoutubeVisible(true);
  };

  // ==========================================
  // RENDER: Mensaje individual
  // ==========================================
  const renderMessage = (msg: GroupChatMessage) => {
    const isOwnMessage = msg.sender.id === user?.id;
    const senderName = `${msg.sender.firstName} ${msg.sender.lastName}`.trim();
    const showEditDelete = canEditMessage(msg) || canDeleteMessage(msg);

    const messageMenuItems = [];
    if (canEditMessage(msg)) {
      messageMenuItems.push({
        key: 'edit',
        label: 'Editar mensaje',
        icon: <EditOutlined />,
        onClick: () => handleStartEdit(msg),
      });
    }
    if (canDeleteMessage(msg)) {
      messageMenuItems.push({
        key: 'delete',
        label: 'Eliminar mensaje',
        icon: <DeleteOutlined />,
        danger: true,
        onClick: () => {
          Modal.confirm({
            title: 'Eliminar mensaje?',
            content:
              'Este mensaje sera eliminado para todos los participantes del grupo. Esta accion no se puede deshacer.',
            okText: 'Eliminar',
            cancelText: 'Cancelar',
            okType: 'danger',
            onOk: () => handleDeleteMessage(msg),
          });
        },
      });
    }

    return (
      <div
        key={msg.id}
        className={`chat-message-row flex mb-3 ${isOwnMessage ? 'justify-end' : 'justify-start'} group`}
      >
        <div
          className={`chat-message-cluster flex items-start ${isMobile ? 'max-w-[85%]' : 'max-w-[70%]'} ${isOwnMessage ? 'flex-row-reverse' : 'flex-row'}`}
        >
          {!isMobile && (
            <div className={`flex-shrink-0 ${isOwnMessage ? 'ml-2' : 'mr-2'}`}>
              <Avatar size='small' icon={<UserOutlined />} />
            </div>
          )}

          {showEditDelete && messageMenuItems.length > 0 && (
            <Dropdown
              menu={{ items: messageMenuItems }}
              trigger={['click']}
              placement='bottomRight'
            >
              <Button
                type='default'
                size='small'
                icon={<MoreOutlined style={{ fontSize: '14px' }} />}
                className='chat-message-menu flex-shrink-0 mr-1'
                style={{
                  backgroundColor: '#EDF6F1',
                  borderColor: '#579172',
                  color: '#579172',
                  padding: 0,
                  height: '44px',
                  minWidth: '44px',
                  borderRadius: '10px',
                }}
                aria-label='Opciones del mensaje'
              />
            </Dropdown>
          )}

          <div
            className={`chat-message-bubble ${isMobile ? 'px-3 py-2' : 'px-4 py-2'} rounded-2xl relative ${
              isOwnMessage
                ? 'text-white rounded-br-sm'
                : 'bg-white text-gray-800 rounded-bl-sm shadow-sm'
            }`}
            style={isOwnMessage ? { backgroundColor: '#3f7559' } : {}}
          >
            {!isOwnMessage && (
              <div
                className='text-xs font-semibold mb-1'
                style={{ color: '#3f7559' }}
              >
                {senderName}
              </div>
            )}

            {msg.content && (
              <div
                className={`text-sm ${isMobile ? 'text-[13px]' : ''} message-content${isOwnMessage ? ' message-content-own' : ''}`}
                dangerouslySetInnerHTML={{
                  __html: DOMPurify.sanitize(sanitizeMessageHtml(msg.content)),
                }}
              />
            )}

            {/* Link Previews */}
            {msg.content &&
              (() => {
                const urls = extractUrls(msg.content);
                return urls.length > 0 ? (
                  <div>
                    {urls.map(url => (
                      <LinkPreviewCard
                        key={url}
                        url={url}
                        onYouTubeClick={openYoutube}
                      />
                    ))}
                  </div>
                ) : null;
              })()}

            {msg.isEdited && (
              <div
                className='text-xs italic mt-1'
                style={{
                  color: isOwnMessage ? 'rgba(255,255,255,0.84)' : '#66736b',
                }}
              >
                (editado)
              </div>
            )}

            {msg.attachments && msg.attachments.length > 0 && (
              <div
                className={`mt-2 space-y-1 ${msg.content ? 'border-t pt-2' : ''}`}
                style={{
                  borderColor: isOwnMessage
                    ? 'rgba(255,255,255,0.2)'
                    : 'rgba(0,0,0,0.08)',
                }}
              >
                {msg.attachments.map(att => {
                  const isImage = att.mimeType?.startsWith('image/');
                  const isAudio = att.mimeType?.startsWith('audio/');
                  const isVideo = att.mimeType?.startsWith('video/');
                  if (isAudio) {
                    return (
                      <div key={att.id} style={{ padding: '6px 4px 2px' }}>
                        <VoiceNotePlayer
                          src={`/api/communications/attachments/${att.id}/stream`}
                          isOwn={isOwnMessage}
                        />
                      </div>
                    );
                  }
                  if (isImage) {
                    return (
                      <div key={att.id} style={{ marginTop: 4 }}>
                        <button
                          type='button'
                          className='chat-media-open'
                          onClick={() => openGallery(att.id)}
                          aria-label={`Abrir imagen ${att.originalName || att.filename}`}
                        >
                          <ImageWithAuth
                            attachmentId={att.id}
                            alt={att.originalName || att.filename}
                            style={{
                              maxWidth: '100%',
                              maxHeight: '300px',
                              borderRadius: '8px',
                              display: 'block',
                            }}
                          />
                        </button>
                      </div>
                    );
                  }
                  if (isVideo) {
                    return (
                      <div key={att.id} style={{ marginTop: 4 }}>
                        <button
                          type='button'
                          className='chat-media-open'
                          onClick={() => openGallery(att.id)}
                          aria-label={`Reproducir vídeo ${att.originalName || att.filename}`}
                        >
                          <VideoWithAuth attachmentId={att.id} />
                        </button>
                      </div>
                    );
                  }
                  return (
                    <button
                      key={att.id}
                      type='button'
                      onClick={() => {
                        void downloadAttachment(
                          att.id,
                          att.originalName || att.filename
                        );
                      }}
                      className='chat-attachment-download flex items-center gap-2 p-2 rounded-md transition-colors'
                      style={
                        isOwnMessage
                          ? {
                              backgroundColor: 'rgba(0,0,0,0.15)',
                              color: 'white',
                            }
                          : { backgroundColor: '#f3f4f6', color: '#1f2937' }
                      }
                    >
                      {getFileIcon(att.mimeType)}
                      <div className='flex-1 min-w-0'>
                        <div
                          className={`text-xs font-medium truncate ${isOwnMessage ? 'text-white' : 'text-gray-800'}`}
                        >
                          {att.originalName}
                        </div>
                        <div
                          className='text-xs'
                          style={{
                            color: isOwnMessage
                              ? 'rgba(255,255,255,0.84)'
                              : '#5f6b64',
                          }}
                        >
                          {formatFileSize(att.size)}
                        </div>
                      </div>
                      <DownloadOutlined
                        className={
                          isOwnMessage ? 'text-white' : 'text-gray-600'
                        }
                      />
                    </button>
                  );
                })}
              </div>
            )}

            <div
              className='flex items-center justify-end mt-1 gap-2 text-xs'
              style={{
                color: isOwnMessage ? 'rgba(255,255,255,0.84)' : '#66736b',
              }}
            >
              {canSeeSeenBy && msg.seenBy && msg.seenBy.length > 0 && (
                <Tooltip
                  title={
                    !isMobile ? (
                      <div style={{ whiteSpace: 'pre-line' }}>
                        {msg.seenBy
                          .map(
                            seen =>
                              `${seen.firstName} ${seen.lastName} - ${formatSeenByDate(seen.readAt)}`
                          )
                          .join('\n')}
                      </div>
                    ) : undefined
                  }
                >
                  <button
                    type='button'
                    className='chat-seen-button'
                    style={{
                      color: isOwnMessage ? 'rgba(255,255,255,0.9)' : '#1d4ed8',
                    }}
                    onClick={() => handleSeenByClick(msg.seenBy || [])}
                    aria-label={`Visto por ${msg.seenBy.length} personas. Ver detalle`}
                  >
                    <EyeOutlined aria-hidden='true' />
                    <span>
                      {isMobile
                        ? msg.seenBy.length
                        : `Visto por ${msg.seenBy.length}`}
                    </span>
                  </button>
                </Tooltip>
              )}
              <span className='flex items-center'>
                <ClockCircleOutlined className='mr-1' />
                {formatMessageTime(msg.createdAt)}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ==========================================
  // RENDER: Lista de grupos (sidebar / pantalla completa en movil)
  // ==========================================
  const renderGroupList = () => (
    <div className='chat-conversation-list flex flex-col h-full'>
      {/* Header */}
      <div className='flex-shrink-0 p-4 border-b bg-white'>
        <div className='flex items-center justify-between mb-3'>
          <Title level={4} className='mb-0 flex items-center'>
            <TeamOutlined className='mr-2 text-green-700' />
            Grupos
          </Title>
          {canCreateGroup && (
            <Button
              type='primary'
              icon={<PlusOutlined />}
              onClick={() => setCreateModalVisible(true)}
              size={isMobile ? 'middle' : 'small'}
              className='group-chat-create-button'
              aria-label='Crear un nuevo grupo'
              style={{ backgroundColor: '#3f7559', borderColor: '#3f7559' }}
            >
              Nuevo
            </Button>
          )}
        </div>
        <Input
          className='chat-group-search'
          placeholder='Buscar grupos...'
          prefix={<SearchOutlined style={{ color: '#6b7280' }} />}
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
          allowClear
          aria-label='Buscar grupos'
        />
      </div>

      {/* Lista */}
      <div className='flex-1 overflow-y-auto bg-white'>
        {loading ? (
          <div className='flex justify-center items-center py-8'>
            <Spin />
          </div>
        ) : error && groups.length === 0 ? (
          <div
            className='flex flex-col items-center justify-center gap-3 p-6 text-center'
            role='alert'
          >
            <Text type='danger'>{error}</Text>
            <Button
              onClick={() => {
                void fetchGroups();
              }}
            >
              Reintentar
            </Button>
          </div>
        ) : filteredGroups.length === 0 ? (
          <div className='p-4'>
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                searchTerm
                  ? 'No se encontraron grupos'
                  : canCreateGroup
                    ? 'No tienes grupos. ¡Crea el primero!'
                    : 'No perteneces a ningún grupo'
              }
            />
          </div>
        ) : (
          <List
            dataSource={filteredGroups}
            renderItem={renderGroupItem}
            split={false}
          />
        )}
      </div>

      {/* Stats */}
      <div className='flex-shrink-0 border-t p-3 bg-gray-50'>
        <Space size='large' className='w-full justify-center'>
          <div className='text-center'>
            <div className='text-lg font-medium text-green-700'>
              {groups.length}
            </div>
            <div className='text-xs text-gray-500'>Grupos</div>
          </div>
          <div className='text-center'>
            <div className='text-lg font-medium text-red-500'>
              {groups.reduce((acc, g) => acc + g.unreadCount, 0)}
            </div>
            <div className='text-xs text-gray-500'>No leídos</div>
          </div>
        </Space>
      </div>
    </div>
  );

  // ==========================================
  // RENDER: Item de grupo en la lista
  // ==========================================
  const renderGroupItem = (group: GroupChatSummary) => {
    const isSelected = !useSinglePane && currentGroup?.id === group.id;

    const groupContextMenuItems = [
      {
        key: 'mark-unread',
        label: 'Marcar como no leído',
        icon: <EyeInvisibleOutlined />,
        onClick: (e: any) => {
          e.domEvent?.stopPropagation();
          markGroupAsUnread(group.id);
        },
      },
    ];

    return (
      <List.Item
        key={group.id}
        className={`transition-all duration-150 px-4 py-3 ${
          isSelected
            ? 'bg-green-50 border-l-4 border-green-600'
            : 'hover:bg-gray-50 border-l-4 border-transparent'
        }`}
        style={{
          backgroundColor:
            group.unreadCount > 0 && !isSelected ? '#f1f8f4' : undefined,
        }}
      >
        <div className='flex items-center w-full'>
          <button
            type='button'
            className='group-chat-list-open'
            ref={element => {
              if (element) groupButtonRefs.current.set(group.id, element);
              else groupButtonRefs.current.delete(group.id);
            }}
            onClick={() => {
              void openGroup(group.id);
            }}
            aria-current={isSelected ? 'true' : undefined}
            aria-label={`Abrir grupo ${group.title}${group.unreadCount > 0 ? `, ${group.unreadCount} sin leer` : ''}`}
          >
            <div className='relative mr-3 flex-shrink-0'>
              <Avatar
                size={isMobile ? 50 : 48}
                icon={<TeamOutlined />}
                style={{ backgroundColor: '#3f7559' }}
              />
              {group.unreadCount > 0 && (
                <Badge
                  count={group.unreadCount}
                  size='small'
                  className='absolute -top-1 -right-1'
                />
              )}
            </div>

            <div className='flex-1 min-w-0'>
              <div className='flex items-center justify-between mb-0.5'>
                <Text
                  strong
                  className='truncate'
                  style={{
                    fontSize: isMobile ? '15px' : '14px',
                    fontWeight: group.unreadCount > 0 ? 600 : 400,
                    maxWidth: '60%',
                    display: 'block',
                  }}
                >
                  {group.title}
                </Text>
                {group.lastMessageAt && (
                  <Text type='secondary' className='text-xs flex-shrink-0 ml-2'>
                    {formatMessageTime(group.lastMessageAt)}
                  </Text>
                )}
              </div>

              {group.lastMessage && (
                <Text
                  type='secondary'
                  className={`text-sm truncate block ${
                    group.unreadCount > 0 ? 'font-medium text-gray-700' : ''
                  }`}
                  style={{ fontSize: isMobile ? '13px' : '12px' }}
                >
                  {`${group.lastMessage.sender.firstName} ${group.lastMessage.sender.lastName}`.trim()}
                  :{' '}
                  {group.lastMessage.content
                    .replace(/<[^>]*>/g, '')
                    .slice(0, 40)}
                </Text>
              )}
            </div>
          </button>

          <Dropdown
            menu={{ items: groupContextMenuItems }}
            trigger={['click']}
            placement='bottomRight'
          >
            <Button
              type='text'
              size='small'
              icon={<MoreOutlined />}
              className='group-chat-more-button flex-shrink-0 ml-1'
              style={{ color: '#8c8c8c' }}
              onClick={e => e.stopPropagation()}
              onKeyDown={e => e.stopPropagation()}
              aria-label={`Opciones de ${group.title}`}
            />
          </Dropdown>
        </div>
      </List.Item>
    );
  };

  // ==========================================
  // RENDER: Vista previa de archivos adjuntos
  // ==========================================
  const renderFilePreview = () => {
    if (selectedFiles.length === 0) return null;

    return (
      <div
        className='chat-attachment-tray'
        aria-label='Archivos preparados para enviar'
      >
        <div className='chat-attachment-tray__header'>
          <Text type='secondary' className='text-xs'>
            <PaperClipOutlined className='mr-1' />
            {selectedFiles.length} archivo{selectedFiles.length > 1 ? 's' : ''}
          </Text>
          <Button
            type='text'
            size='small'
            danger
            onClick={() => setSelectedFiles([])}
            aria-label='Quitar todos los archivos'
          >
            Quitar todos
          </Button>
        </div>
        <div className='chat-attachment-tray__items'>
          {selectedFiles.map((file, index) => (
            <div
              key={`${file.name}-${file.lastModified}-${index}`}
              className='chat-attachment-chip'
            >
              {getFileIcon(file.type)}
              <span className='chat-attachment-chip__name' title={file.name}>
                {file.name}
              </span>
              <span className='chat-attachment-chip__size'>
                {formatFileSize(file.size)}
              </span>
              <Button
                type='text'
                size='small'
                icon={<DeleteOutlined />}
                onClick={() => removeFile(index)}
                className='chat-attachment-chip__remove'
                aria-label={`Quitar ${file.name}`}
              />
            </div>
          ))}
        </div>
      </div>
    );
  };

  // ==========================================
  // RENDER: Barra de entrada de mensaje
  // ==========================================
  const renderMessageInput = () => (
    <div className='chat-composer-zone'>
      {!voiceRecorderActive && renderFilePreview()}
      <div className='chat-composer-zone__inner'>
        <input
          type='file'
          ref={fileInputRef}
          onChange={handleFileSelect}
          multiple
          accept={allowedFileTypes.join(',')}
          style={{ display: 'none' }}
        />
        <MessagingEditor
          value={messageContent}
          onChange={setMessageContent}
          onSend={handleSendMessage}
          placeholder='Escribe un mensaje al grupo…'
          ariaLabel={`Mensaje para ${currentGroup?.title || 'el grupo'}`}
          minHeight={isMobile ? 48 : 52}
          maxHeight={isMobile ? 160 : 220}
          sending={sending}
          disabled={loadingMessages}
          allowSendWhenEmpty={selectedFiles.length > 0}
          recordingActive={voiceRecorderActive}
          attachmentAction={
            <Tooltip title={`Adjuntar archivos (${selectedFiles.length}/10)`}>
              <Button
                type='text'
                icon={<PaperClipOutlined />}
                onClick={() => fileInputRef.current?.click()}
                disabled={
                  selectedFiles.length >= 10 || sending || loadingMessages
                }
                aria-label={`Adjuntar archivos. ${selectedFiles.length} de 10 seleccionados`}
              />
            </Tooltip>
          }
          voiceAction={
            canUseVoice ? (
              <VoiceRecorderButton
                onSend={(file, duration) => handleSendVoice(file, duration)}
                onStateChange={setVoiceRecorderActive}
                disabled={sending || loadingMessages}
              />
            ) : undefined
          }
        />
      </div>
    </div>
  );

  // ==========================================
  // RENDER: Chat header
  // ==========================================
  const renderChatHeader = () => {
    if (!currentGroup) return null;

    return (
      <div
        ref={chatHeaderRef}
        tabIndex={-1}
        className='chat-thread-header flex-shrink-0 flex items-center px-3 py-2.5 border-b bg-white'
        style={{ minHeight: isMobile ? '56px' : '64px' }}
      >
        {useSinglePane && (
          <Button
            type='text'
            icon={<ArrowLeftOutlined style={{ fontSize: '18px' }} />}
            onClick={returnToGroupList}
            className='mr-1'
            style={{ minWidth: '36px', minHeight: '36px' }}
            aria-label='Volver a la lista de grupos'
          />
        )}
        <Avatar
          icon={<TeamOutlined />}
          size={isMobile ? 36 : 40}
          style={{ backgroundColor: '#3f7559' }}
          className='mr-2 flex-shrink-0'
        />
        <div className='flex-1 min-w-0'>
          <Title
            level={5}
            className='mb-0 truncate'
            style={{ fontSize: isMobile ? '15px' : '16px', lineHeight: '1.3' }}
          >
            {currentGroup.title}
          </Title>
          <Text type='secondary' style={{ fontSize: '12px' }}>
            {currentGroup.participants?.length || 0} participante
            {currentGroup.participants?.length !== 1 ? 's' : ''}
          </Text>
        </div>
        <Button
          type='text'
          icon={
            <SettingOutlined style={{ fontSize: '18px', color: '#579172' }} />
          }
          onClick={() => setMembersDrawerVisible(true)}
          disabled={voiceRecorderActive || sending}
          style={{ minWidth: '40px', minHeight: '40px' }}
          aria-label={`Ver participantes y ajustes de ${currentGroup.title}`}
        />
      </div>
    );
  };

  // ==========================================
  // RENDER: Area de mensajes
  // ==========================================
  const renderMessagesArea = () => (
    <div
      ref={messagesListRef}
      className='chat-message-list flex-1 overflow-y-auto p-3'
      role='log'
      aria-live='off'
      aria-busy={loadingMessages || loadingMoreMessages}
      aria-label={`Mensajes de ${currentGroup?.title || 'grupo'}`}
      style={{
        backgroundColor: '#f0f2f5',
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23e0e0e0' fill-opacity='0.15'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")",
      }}
    >
      <div className='chat-sr-only' aria-live='polite' aria-atomic='true'>
        {!loadingMessages && messages.length > 0
          ? `Último mensaje de ${messages[messages.length - 1].sender.firstName}: ${
              sanitizeMessageHtml(messages[messages.length - 1].content || '')
                .replace(/<[^>]*>/g, ' ')
                .trim() || 'archivo adjunto'
            }`
          : ''}
      </div>
      <div className='chat-sr-only' aria-live='polite' aria-atomic='true'>
        {historyAnnouncement}
      </div>
      {loadingMessages ? (
        <div className='flex justify-center items-center h-full'>
          <Spin size='large' />
        </div>
      ) : error && messages.length === 0 ? (
        <div
          className='flex flex-col items-center justify-center gap-3 h-full px-6 text-center'
          role='alert'
        >
          <div className='bg-white bg-opacity-90 rounded-xl px-6 py-4'>
            <Text type='danger'>{error}</Text>
            <div className='mt-3'>
              <Button
                onClick={() =>
                  currentGroup && void selectGroup(currentGroup.id)
                }
              >
                Reintentar
              </Button>
            </div>
          </div>
        </div>
      ) : messages.length === 0 ? (
        <div className='flex flex-col items-center justify-center h-full'>
          <div className='bg-white bg-opacity-80 rounded-xl px-6 py-4 text-center'>
            <MessageOutlined style={{ fontSize: 32, color: '#bfbfbf' }} />
            <div className='mt-2 text-gray-500 text-sm'>
              No hay mensajes aún. ¡Sé el primero en escribir!
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className='chat-history-control'>
            {hasMoreMessages ? (
              <Button
                type='default'
                icon={<ClockCircleOutlined />}
                loading={loadingMoreMessages}
                disabled={loadingMoreMessages}
                onClick={() => {
                  void handleLoadEarlierMessages();
                }}
                aria-label='Cargar mensajes anteriores'
              >
                Cargar mensajes anteriores
              </Button>
            ) : (
              <span className='chat-history-control__start'>
                Inicio de la conversación
              </span>
            )}
          </div>
          {messages.map(renderMessage)}
          <div ref={messagesEndRef} />
        </>
      )}
    </div>
  );

  // ==========================================
  // RENDER: Chat completo (header + mensajes + input)
  // ==========================================
  const renderChat = () => {
    if (!currentGroup) {
      return (
        <div className='flex flex-col items-center justify-center h-full bg-gray-50'>
          <TeamOutlined style={{ fontSize: 64, color: '#d9d9d9' }} />
          <Title level={4} type='secondary' className='mt-4'>
            Selecciona un grupo
          </Title>
          <Text type='secondary'>
            Elige un grupo de la lista para ver los mensajes
          </Text>
        </div>
      );
    }

    return (
      <div className='chat-thread flex flex-col h-full overflow-hidden'>
        {renderChatHeader()}
        {renderMessagesArea()}
        {renderMessageInput()}
      </div>
    );
  };

  // ==========================================
  // LAYOUT PRINCIPAL
  // ==========================================

  // MOVIL: Pantalla completa alternando lista <-> chat (tipo WhatsApp)
  if (useSinglePane) {
    return (
      <div
        className={`chat-page-shell group-chat-page group-chat-page--single${isMobile ? ' group-chat-page--mobile' : ''}`}
      >
        {/* Mostrar lista de grupos O el chat, nunca ambos */}
        {!currentGroup ? renderGroupList() : renderChat()}

        {/* Modales */}
        <CreateGroupChatModal
          visible={createModalVisible}
          onClose={() => setCreateModalVisible(false)}
          onGroupCreated={groupId => {
            void openGroup(groupId);
          }}
        />

        <GroupMembersPanel
          visible={membersDrawerVisible}
          onClose={() => setMembersDrawerVisible(false)}
          group={currentGroup}
          availableUsers={availableUsers}
          onAddMembers={async userIds => {
            if (!currentGroup) return false;
            return addMembers(currentGroup.id, userIds);
          }}
          onRemoveMember={async userId => {
            if (!currentGroup) return false;
            return removeMember(currentGroup.id, userId);
          }}
          onLeaveGroup={async () => {
            if (!currentGroup) return false;
            return leaveGroup(currentGroup.id);
          }}
          onUpdateGroup={async data => {
            if (!currentGroup) return null;
            return updateGroup(currentGroup.id, data);
          }}
          onPromoteMember={async userId => {
            if (!currentGroup) return false;
            return promoteMember(currentGroup.id, userId);
          }}
          onDemoteMember={async userId => {
            if (!currentGroup) return false;
            return demoteMember(currentGroup.id, userId);
          }}
        />

        <Modal
          title='Editar mensaje'
          open={!!editingMessage}
          onCancel={() => {
            setEditingMessage(null);
            setEditMessageContent('');
          }}
          onOk={handleSaveEdit}
          okText='Guardar'
          cancelText='Cancelar'
          confirmLoading={savingEdit}
          okButtonProps={{
            disabled: !isMeaningfulMessageHtml(editMessageContent),
            style: useSinglePane ? { minHeight: 44 } : undefined,
          }}
          cancelButtonProps={{
            style: useSinglePane ? { minHeight: 44 } : undefined,
          }}
          width={isMobile ? '95%' : 600}
        >
          {editingMessage && (
            <div className='space-y-3'>
              <div className='p-2 bg-gray-50 rounded-lg'>
                <Text type='secondary' className='text-xs'>
                  Mensaje original de {editingMessage.sender.firstName}{' '}
                  {editingMessage.sender.lastName}
                </Text>
              </div>
              <MessagingEditor
                value={editMessageContent}
                onChange={setEditMessageContent}
                placeholder='Edita tu mensaje…'
                ariaLabel='Contenido del mensaje editado'
                minHeight={112}
                maxHeight={240}
                disabled={savingEdit}
                hideSendButton
              />
              <Text type='secondary' className='text-xs block'>
                Solo puedes editar tus mensajes dentro de las primeras 24 horas
              </Text>
            </div>
          )}
        </Modal>

        <Modal
          title='Visto por'
          open={showSeenByModal}
          onCancel={() => setShowSeenByModal(false)}
          footer={null}
          width={isMobile ? '90%' : undefined}
        >
          <List
            itemLayout='horizontal'
            dataSource={seenByList}
            renderItem={item => (
              <List.Item>
                <List.Item.Meta
                  avatar={<Avatar icon={<UserOutlined />} />}
                  title={`${item.firstName} ${item.lastName}`}
                  description={`Visto a las ${formatSeenByDate(item.readAt)}`}
                />
              </List.Item>
            )}
          />
        </Modal>

        {/* Media Gallery Modal (images + videos) */}
        <MediaGalleryModal
          visible={galleryVisible}
          media={allGalleryMedia}
          initialIndex={galleryIndex}
          onClose={() => setGalleryVisible(false)}
        />

        {/* YouTube Player Modal */}
        <YouTubePlayerModal
          visible={youtubeVisible}
          videoId={youtubeVideoId}
          title={youtubeTitle}
          onClose={() => setYoutubeVisible(false)}
        />
      </div>
    );
  }

  // DESKTOP: Layout de dos columnas
  return (
    <div className='chat-page-shell group-chat-page group-chat-page--desktop'>
      <div className='group-chat-layout'>
        {/* Panel izquierdo: Lista de grupos */}
        <div className='group-chat-layout__sidebar'>{renderGroupList()}</div>

        {/* Panel derecho: Chat */}
        <div className='group-chat-layout__thread'>{renderChat()}</div>
      </div>

      {/* Modales */}
      <CreateGroupChatModal
        visible={createModalVisible}
        onClose={() => setCreateModalVisible(false)}
        onGroupCreated={groupId => {
          void openGroup(groupId);
        }}
      />

      <GroupMembersPanel
        visible={membersDrawerVisible}
        onClose={() => setMembersDrawerVisible(false)}
        group={currentGroup}
        availableUsers={availableUsers}
        onAddMembers={async userIds => {
          if (!currentGroup) return false;
          return addMembers(currentGroup.id, userIds);
        }}
        onRemoveMember={async userId => {
          if (!currentGroup) return false;
          return removeMember(currentGroup.id, userId);
        }}
        onLeaveGroup={async () => {
          if (!currentGroup) return false;
          return leaveGroup(currentGroup.id);
        }}
        onUpdateGroup={async data => {
          if (!currentGroup) return null;
          return updateGroup(currentGroup.id, data);
        }}
        onPromoteMember={async userId => {
          if (!currentGroup) return false;
          return promoteMember(currentGroup.id, userId);
        }}
        onDemoteMember={async userId => {
          if (!currentGroup) return false;
          return demoteMember(currentGroup.id, userId);
        }}
      />

      <Modal
        title='Editar mensaje'
        open={!!editingMessage}
        onCancel={() => {
          setEditingMessage(null);
          setEditMessageContent('');
        }}
        onOk={handleSaveEdit}
        okText='Guardar'
        cancelText='Cancelar'
        confirmLoading={savingEdit}
        okButtonProps={{
          disabled: !isMeaningfulMessageHtml(editMessageContent),
          style: useSinglePane ? { minHeight: 44 } : undefined,
        }}
        cancelButtonProps={{
          style: useSinglePane ? { minHeight: 44 } : undefined,
        }}
        width={600}
      >
        {editingMessage && (
          <div className='space-y-4'>
            <div className='p-3 bg-gray-50 rounded-lg'>
              <Text type='secondary' className='text-xs'>
                Mensaje original de {editingMessage.sender.firstName}{' '}
                {editingMessage.sender.lastName}
              </Text>
            </div>
            <MessagingEditor
              value={editMessageContent}
              onChange={setEditMessageContent}
              placeholder='Edita tu mensaje…'
              ariaLabel='Contenido del mensaje editado'
              minHeight={128}
              maxHeight={280}
              disabled={savingEdit}
              hideSendButton
            />
            <Text type='secondary' className='text-xs block'>
              Solo puedes editar tus mensajes dentro de las primeras 24 horas
            </Text>
          </div>
        )}
      </Modal>

      <Modal
        title='Visto por'
        open={showSeenByModal}
        onCancel={() => setShowSeenByModal(false)}
        footer={null}
      >
        <List
          itemLayout='horizontal'
          dataSource={seenByList}
          renderItem={item => (
            <List.Item>
              <List.Item.Meta
                avatar={<Avatar icon={<UserOutlined />} />}
                title={`${item.firstName} ${item.lastName}`}
                description={`Visto a las ${formatSeenByDate(item.readAt)}`}
              />
            </List.Item>
          )}
        />
      </Modal>

      {/* Media Gallery Modal (images + videos) */}
      <MediaGalleryModal
        visible={galleryVisible}
        media={allGalleryMedia}
        initialIndex={galleryIndex}
        onClose={() => setGalleryVisible(false)}
      />

      {/* YouTube Player Modal */}
      <YouTubePlayerModal
        visible={youtubeVisible}
        videoId={youtubeVideoId}
        title={youtubeTitle}
        onClose={() => setYoutubeVisible(false)}
      />
    </div>
  );
};

export default GroupChatsPage;
