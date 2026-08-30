import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import DOMPurify from 'dompurify';
import { Button, Input, Modal, Popover, Select, Tooltip } from 'antd';
import {
  BoldOutlined,
  ClearOutlined,
  FontSizeOutlined,
  ItalicOutlined,
  LinkOutlined,
  OrderedListOutlined,
  SendOutlined,
  SmileOutlined,
  StrikethroughOutlined,
  UnderlineOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import './messaging-editor.css';

interface MessagingEditorProps {
  value?: string;
  onChange?: (value: string) => void;
  onSend?: (content: string) => void | boolean | Promise<void | boolean>;
  onKeyPress?: (event: React.KeyboardEvent) => void;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  minHeight?: number;
  maxHeight?: number;
  sending?: boolean;
  hideSendButton?: boolean;
  allowSendWhenEmpty?: boolean;
  attachmentAction?: ReactNode;
  voiceAction?: ReactNode;
  recordingActive?: boolean;
}

type FormatCommand =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strikeThrough'
  | 'insertUnorderedList'
  | 'insertOrderedList';

const EMPTY_FORMATS: Record<FormatCommand, boolean> = {
  bold: false,
  italic: false,
  underline: false,
  strikeThrough: false,
  insertUnorderedList: false,
  insertOrderedList: false,
};

const FONT_SIZES = [
  { label: 'Pequeño', value: '2' },
  { label: 'Normal', value: '3' },
  { label: 'Grande', value: '4' },
  { label: 'Muy grande', value: '5' },
];

const EMOJI_CATEGORIES: Array<{ name: string; emojis: string[] }> = [
  {
    name: 'Más usados',
    emojis: [
      '👍',
      '❤️',
      '😊',
      '👏',
      '🎉',
      '✅',
      '🙏',
      '😂',
      '🤔',
      '😍',
      '💪',
      '📚',
      '📝',
      '🏫',
      '⭐',
      '🔥',
    ],
  },
  {
    name: 'Caras y emociones',
    emojis: [
      '😀',
      '😃',
      '😄',
      '😁',
      '😆',
      '😅',
      '🤣',
      '😂',
      '🙂',
      '🙃',
      '😉',
      '😊',
      '😇',
      '🥰',
      '😍',
      '🤩',
      '😘',
      '😋',
      '😜',
      '🤪',
      '🤗',
      '🤭',
      '🤫',
      '🤔',
      '🤨',
      '😐',
      '😑',
      '😶',
      '😏',
      '😒',
      '🙄',
      '😬',
      '😌',
      '😔',
      '😪',
      '😴',
      '😷',
      '🤒',
      '🤕',
      '🤢',
      '🥵',
      '🥶',
      '🥴',
      '😵',
      '🤯',
      '🥳',
      '😎',
      '🤓',
      '🧐',
      '😕',
      '🙁',
      '😮',
      '😲',
      '😳',
      '🥺',
      '😨',
      '😰',
      '😢',
      '😭',
      '😱',
      '😖',
      '😞',
      '😩',
      '😤',
      '😡',
    ],
  },
  {
    name: 'Gestos y personas',
    emojis: [
      '👍',
      '👎',
      '👌',
      '🤌',
      '✌️',
      '🤞',
      '🤟',
      '🤘',
      '🤙',
      '👈',
      '👉',
      '👆',
      '👇',
      '☝️',
      '✋',
      '🤚',
      '🖐️',
      '🖖',
      '👋',
      '🤝',
      '🙏',
      '✍️',
      '💪',
      '👏',
      '🙌',
      '👐',
      '🤲',
      '🫶',
      '👀',
      '🧠',
      '👶',
      '🧒',
      '👨',
      '👩',
      '🧓',
      '👮',
      '🕵️',
      '👷',
      '👸',
      '🧑‍🏫',
      '👨‍🏫',
      '👩‍🏫',
      '🧑‍🎓',
      '👨‍🎓',
      '👩‍🎓',
      '🧑‍💻',
    ],
  },
  {
    name: 'Símbolos y objetos',
    emojis: [
      '❤️',
      '🧡',
      '💛',
      '💚',
      '💙',
      '💜',
      '🖤',
      '🤍',
      '💔',
      '💕',
      '💖',
      '💯',
      '💥',
      '💫',
      '💬',
      '⭐',
      '✨',
      '⚡',
      '🔥',
      '🎉',
      '🎊',
      '✅',
      '❌',
      '❓',
      '❗',
      '✔️',
      '☑️',
      '🔔',
      '⏰',
      '🔒',
      '🔑',
      '📌',
      '📎',
      '✏️',
      '📝',
      '📅',
      '📊',
      '📈',
      '📉',
      '📚',
      '📖',
      '✉️',
      '📦',
      '🎁',
    ],
  },
];

export const isMeaningfulMessageHtml = (html: string): boolean => {
  if (!html) return false;
  const plainText = html
    .replace(/<br\s*\/?>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;|&#160;|&ZeroWidthSpace;/gi, ' ')
    .replace(/[\s\u200B\u200C\u200D\uFEFF]/g, '');
  return plainText.length > 0;
};

const MESSAGE_HTML_TAGS = [
  'p',
  'br',
  'div',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'ul',
  'ol',
  'li',
  'a',
  'font',
];

const MESSAGE_HTML_ATTRIBUTES = ['href', 'target', 'rel', 'size'];

export const sanitizeMessageHtml = (html: string): string => {
  const sanitized = DOMPurify.sanitize(html || '', {
    ALLOWED_TAGS: MESSAGE_HTML_TAGS,
    ALLOWED_ATTR: MESSAGE_HTML_ATTRIBUTES,
    FORBID_TAGS: [
      'img',
      'video',
      'audio',
      'iframe',
      'object',
      'embed',
      'svg',
      'math',
      'style',
      'script',
    ],
    FORBID_ATTR: ['style', 'color'],
    ALLOW_DATA_ATTR: false,
  });

  // Some lightweight DOM implementations preserve an empty forbidden media
  // element after stripping its attributes. Remove those inert remnants too so
  // pasted tracking pixels never become part of a message.
  return sanitized.replace(
    /<(img|video|audio|iframe|object|embed|svg|math|style|script)\b[^>]*>(?:[\s\S]*?<\/\1\s*>)?/gi,
    ''
  );
};

const MessagingEditor: React.FC<MessagingEditorProps> = ({
  value = '',
  onChange,
  onSend,
  onKeyPress,
  placeholder = 'Escribe tu mensaje…',
  ariaLabel = 'Mensaje',
  disabled = false,
  className = '',
  minHeight = 60,
  maxHeight = 200,
  sending = false,
  hideSendButton = false,
  allowSendWhenEmpty = false,
  attachmentAction,
  voiceAction,
  recordingActive = false,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const fieldId = useId().replace(/:/g, '');
  const selectionRef = useRef<Range | null>(null);
  const isSubmittingRef = useRef(false);
  const [isFocused, setIsFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formatPanelOpen, setFormatPanelOpen] = useState(false);
  const [internalValue, setInternalValue] = useState(() =>
    sanitizeMessageHtml(value)
  );
  const [activeFormats, setActiveFormats] = useState(EMPTY_FORMATS);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');

  const interactionDisabled = disabled || sending || submitting;
  const empty = !isMeaningfulMessageHtml(internalValue);
  const canSend =
    Boolean(onSend) && !interactionDisabled && (!empty || allowSendWhenEmpty);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const safeValue = sanitizeMessageHtml(value);
    if (safeValue === editor.innerHTML) return;
    editor.innerHTML = safeValue;
    setInternalValue(safeValue);
  }, [value]);

  const refreshActiveFormats = useCallback(() => {
    if (
      typeof document === 'undefined' ||
      typeof document.queryCommandState !== 'function'
    )
      return;
    const next = { ...EMPTY_FORMATS };
    (Object.keys(next) as FormatCommand[]).forEach(command => {
      try {
        next[command] = document.queryCommandState(command);
      } catch {
        next[command] = false;
      }
    });
    setActiveFormats(next);
  }, []);

  const saveSelection = useCallback(() => {
    if (typeof window === 'undefined') return;
    const currentSelection = window.getSelection();
    if (
      !currentSelection ||
      currentSelection.rangeCount === 0 ||
      !editorRef.current
    )
      return;
    const range = currentSelection.getRangeAt(0);
    if (editorRef.current.contains(range.commonAncestorContainer)) {
      selectionRef.current = range.cloneRange();
    }
    refreshActiveFormats();
  }, [refreshActiveFormats]);

  const restoreSelection = useCallback(() => {
    if (!selectionRef.current || typeof window === 'undefined') return;
    const currentSelection = window.getSelection();
    currentSelection?.removeAllRanges();
    currentSelection?.addRange(selectionRef.current);
  }, []);

  const updateContent = useCallback(() => {
    if (!editorRef.current) return;
    const content = editorRef.current.innerHTML;
    setInternalValue(content);
    onChange?.(content);
  }, [onChange]);

  const focusEditor = useCallback(() => {
    editorRef.current?.focus();
  }, []);

  const execCommand = useCallback(
    (command: string, commandValue?: string) => {
      if (
        interactionDisabled ||
        typeof document === 'undefined' ||
        typeof document.execCommand !== 'function'
      )
        return;
      restoreSelection();
      document.execCommand(command, false, commandValue);
      updateContent();
      refreshActiveFormats();
      focusEditor();
    },
    [
      focusEditor,
      interactionDisabled,
      refreshActiveFormats,
      restoreSelection,
      updateContent,
    ]
  );

  const clearEditor = useCallback(() => {
    if (editorRef.current) editorRef.current.innerHTML = '';
    setInternalValue('');
    onChange?.('');
  }, [onChange]);

  const handleSend = useCallback(async () => {
    if (!canSend || !onSend || isSubmittingRef.current) return;
    const sanitizedContent = sanitizeMessageHtml(
      editorRef.current?.innerHTML.trim() ?? ''
    );
    const content = isMeaningfulMessageHtml(sanitizedContent)
      ? sanitizedContent
      : '';
    isSubmittingRef.current = true;
    setSubmitting(true);
    try {
      try {
        const result = await onSend(content);
        if (result !== false) {
          clearEditor();
          setFormatPanelOpen(false);
        }
      } catch (submitError) {
        console.error('Error submitting message:', submitError);
      }
    } finally {
      isSubmittingRef.current = false;
      setSubmitting(false);
    }
  }, [canSend, clearEditor, onSend]);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    const isComposing = event.nativeEvent.isComposing || event.keyCode === 229;
    if (
      !isComposing &&
      event.key === 'Enter' &&
      (event.ctrlKey || event.metaKey) &&
      !hideSendButton
    ) {
      event.preventDefault();
      void handleSend();
    }
    onKeyPress?.(event);
  };

  const handleFocus = () => {
    setIsFocused(true);
    saveSelection();
  };

  const handleBlur = () => {
    setIsFocused(false);
    updateContent();
  };

  const insertEmoji = (emoji: string) => {
    execCommand('insertText', emoji);
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    if (interactionDisabled || typeof document.execCommand !== 'function')
      return;
    event.preventDefault();
    const clipboardHtml = event.clipboardData.getData('text/html');
    const clipboardText = event.clipboardData.getData('text/plain');
    if (clipboardHtml) {
      document.execCommand(
        'insertHTML',
        false,
        sanitizeMessageHtml(clipboardHtml)
      );
    } else {
      document.execCommand('insertText', false, clipboardText);
    }
    updateContent();
  };

  const openLinkModal = () => {
    saveSelection();
    const selectedText =
      typeof window === 'undefined'
        ? ''
        : (window.getSelection()?.toString() || '').trim();
    setLinkText(selectedText);
    setLinkUrl('');
    setLinkModalOpen(true);
  };

  const confirmLink = () => {
    let normalizedUrl = linkUrl.trim();
    if (!normalizedUrl) return;
    if (
      !/^https?:\/\//i.test(normalizedUrl) &&
      !/^mailto:/i.test(normalizedUrl)
    ) {
      normalizedUrl = `https://${normalizedUrl}`;
    }

    restoreSelection();
    const currentSelection =
      typeof window === 'undefined' ? null : window.getSelection();
    if (currentSelection?.toString().trim()) {
      document.execCommand('createLink', false, normalizedUrl);
    } else {
      const anchor = document.createElement('a');
      anchor.href = normalizedUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = linkText.trim() || normalizedUrl;
      document.execCommand('insertHTML', false, `${anchor.outerHTML}&nbsp;`);
    }
    updateContent();
    setLinkModalOpen(false);
    setLinkUrl('');
    setLinkText('');
    focusEditor();
  };

  const clearFormatting = () => {
    execCommand('removeFormat');
    execCommand('unlink');
  };

  const toolbarButton = (
    command: FormatCommand,
    label: string,
    icon: ReactNode
  ) => (
    <Tooltip title={label} key={command}>
      <Button
        type={activeFormats[command] ? 'primary' : 'text'}
        icon={icon}
        className='messaging-editor__tool'
        aria-label={label}
        aria-pressed={activeFormats[command]}
        disabled={interactionDisabled}
        onMouseDown={event => {
          event.preventDefault();
          saveSelection();
        }}
        onClick={() => execCommand(command)}
      />
    </Tooltip>
  );

  const emojiPicker = (
    <div
      className='messaging-editor__emoji-picker'
      aria-label='Selector de emojis'
    >
      {EMOJI_CATEGORIES.map(category => (
        <section
          key={category.name}
          className='messaging-editor__emoji-section'
        >
          <div className='messaging-editor__emoji-title'>{category.name}</div>
          <div className='messaging-editor__emoji-grid'>
            {category.emojis.map((emoji, index) => (
              <button
                key={`${category.name}-${emoji}-${index}`}
                type='button'
                className='messaging-editor__emoji'
                aria-label={`Insertar ${emoji}`}
                onMouseDown={event => event.preventDefault()}
                onClick={() => insertEmoji(emoji)}
              >
                {emoji}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );

  return (
    <div
      className={`messaging-editor${isFocused ? ' messaging-editor--focused' : ''}${recordingActive ? ' messaging-editor--recording' : ''} ${className}`.trim()}
    >
      {formatPanelOpen && !recordingActive && (
        <div
          id={`${fieldId}-format-panel`}
          className='messaging-editor__format-panel'
          role='toolbar'
          aria-label='Formato del mensaje'
        >
          <div
            className='messaging-editor__format-group'
            aria-label='Estilo del texto'
          >
            {toolbarButton('bold', 'Negrita (Ctrl+B)', <BoldOutlined />)}
            {toolbarButton('italic', 'Cursiva (Ctrl+I)', <ItalicOutlined />)}
            {toolbarButton(
              'underline',
              'Subrayado (Ctrl+U)',
              <UnderlineOutlined />
            )}
            {toolbarButton(
              'strikeThrough',
              'Tachado',
              <StrikethroughOutlined />
            )}
          </div>
          <div
            className='messaging-editor__format-separator'
            aria-hidden='true'
          />
          <div className='messaging-editor__format-group' aria-label='Listas'>
            {toolbarButton(
              'insertUnorderedList',
              'Lista con viñetas',
              <UnorderedListOutlined />
            )}
            {toolbarButton(
              'insertOrderedList',
              'Lista numerada',
              <OrderedListOutlined />
            )}
          </div>
          <div
            className='messaging-editor__format-separator'
            aria-hidden='true'
          />
          <div
            className='messaging-editor__format-group'
            aria-label='Opciones adicionales'
          >
            <Tooltip title='Tamaño del texto'>
              <Select
                className='messaging-editor__font-size'
                aria-label='Tamaño del texto'
                defaultValue='3'
                options={FONT_SIZES}
                disabled={interactionDisabled}
                onMouseDown={saveSelection}
                onSelect={size => execCommand('fontSize', size)}
              />
            </Tooltip>
            <Tooltip title='Insertar enlace'>
              <Button
                type='text'
                icon={<LinkOutlined />}
                className='messaging-editor__tool'
                aria-label='Insertar enlace'
                disabled={interactionDisabled}
                onMouseDown={event => {
                  event.preventDefault();
                  saveSelection();
                }}
                onClick={openLinkModal}
              />
            </Tooltip>
            <Tooltip title='Quitar formato'>
              <Button
                type='text'
                icon={<ClearOutlined />}
                className='messaging-editor__tool'
                aria-label='Quitar formato'
                disabled={interactionDisabled}
                onMouseDown={event => {
                  event.preventDefault();
                  saveSelection();
                }}
                onClick={clearFormatting}
              />
            </Tooltip>
          </div>
        </div>
      )}

      <div className='messaging-editor__body' hidden={recordingActive}>
        <div
          ref={editorRef}
          contentEditable={!interactionDisabled}
          suppressContentEditableWarning
          role='textbox'
          aria-label={ariaLabel}
          aria-multiline='true'
          aria-disabled={interactionDisabled}
          aria-busy={submitting || sending}
          data-placeholder={placeholder}
          className='messaging-editor__input'
          style={{ minHeight, maxHeight }}
          onInput={updateContent}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          onKeyUp={() => {
            updateContent();
            saveSelection();
          }}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onMouseUp={saveSelection}
          onTouchEnd={saveSelection}
        />
      </div>

      <div className='messaging-editor__action-bar'>
        <div
          className='messaging-editor__non-recording-actions'
          aria-hidden={recordingActive || undefined}
        >
          <Tooltip
            title={formatPanelOpen ? 'Ocultar formatos' : 'Mostrar formatos'}
          >
            <Button
              type={formatPanelOpen ? 'primary' : 'text'}
              icon={<FontSizeOutlined />}
              className='messaging-editor__action'
              aria-label={
                formatPanelOpen ? 'Ocultar formatos' : 'Mostrar formatos'
              }
              aria-expanded={formatPanelOpen}
              aria-controls={`${fieldId}-format-panel`}
              disabled={interactionDisabled}
              onClick={() => {
                saveSelection();
                setFormatPanelOpen(open => !open);
              }}
            />
          </Tooltip>
          <Popover
            content={emojiPicker}
            title='Emojis'
            trigger='click'
            placement='topLeft'
          >
            <Tooltip title='Insertar emoji'>
              <Button
                type='text'
                icon={<SmileOutlined />}
                className='messaging-editor__action'
                aria-label='Insertar emoji'
                disabled={interactionDisabled}
                onMouseDown={saveSelection}
              />
            </Tooltip>
          </Popover>
        </div>

        {attachmentAction && (
          <div
            className='messaging-editor__attachment-action'
            hidden={recordingActive}
          >
            {attachmentAction}
          </div>
        )}

        {voiceAction && (
          <div className='messaging-editor__voice-action'>{voiceAction}</div>
        )}

        {!recordingActive && !hideSendButton && (
          <span className='messaging-editor__shortcut' aria-hidden='true'>
            Ctrl + Enter para enviar
          </span>
        )}

        {!recordingActive && !hideSendButton && (
          <Tooltip title='Enviar mensaje (Ctrl/Cmd + Enter)'>
            <Button
              type='primary'
              shape='circle'
              icon={<SendOutlined />}
              className='messaging-editor__send'
              aria-label='Enviar mensaje'
              loading={sending}
              disabled={!canSend}
              onClick={handleSend}
            />
          </Tooltip>
        )}
      </div>

      <Modal
        title='Insertar enlace'
        open={linkModalOpen}
        onOk={confirmLink}
        onCancel={() => setLinkModalOpen(false)}
        okText='Insertar'
        cancelText='Cancelar'
        okButtonProps={{ disabled: !linkUrl.trim() }}
        zIndex={2200}
        destroyOnClose
        width={440}
      >
        <div className='messaging-editor__link-fields'>
          <label htmlFor={`${fieldId}-link-url`}>Dirección (URL)</label>
          <Input
            id={`${fieldId}-link-url`}
            autoFocus
            inputMode='url'
            placeholder='https://ejemplo.com'
            value={linkUrl}
            onChange={event => setLinkUrl(event.target.value)}
            onPressEnter={confirmLink}
          />
          <label htmlFor={`${fieldId}-link-text`}>
            Texto a mostrar (opcional)
          </label>
          <Input
            id={`${fieldId}-link-text`}
            placeholder='Texto del enlace'
            value={linkText}
            onChange={event => setLinkText(event.target.value)}
            onPressEnter={confirmLink}
          />
        </div>
      </Modal>
    </div>
  );
};

export default MessagingEditor;
