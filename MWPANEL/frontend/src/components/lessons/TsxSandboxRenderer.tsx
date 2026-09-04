import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Space, Spin } from 'antd';
import { PrinterOutlined, ReloadOutlined } from '@ant-design/icons';
import reactRuntime from '../../../node_modules/react/umd/react.production.min.js?raw';
import reactDomRuntime from '../../../node_modules/react-dom/umd/react-dom.production.min.js?raw';
import { escapeInlineScript, prepareTsxArtifact } from './tsxSandbox';

interface TsxSandboxRendererProps {
  sourceCode: string;
  componentProps?: Record<string, unknown>;
  customStyles?: string;
  title: string;
}

const safeJson = (value: unknown) => escapeInlineScript(JSON.stringify(value ?? {}));

const TsxSandboxRenderer: React.FC<TsxSandboxRendererProps> = ({
  sourceCode,
  componentProps,
  customStyles,
  title,
}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [revision, setRevision] = useState(0);
  const [ready, setReady] = useState(false);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const token = useMemo(() => crypto.randomUUID(), [sourceCode, revision]);

  const prepared = useMemo(() => {
    try {
      return { artifact: prepareTsxArtifact(sourceCode), error: null };
    } catch (error) {
      return {
        artifact: null,
        error: error instanceof Error ? error.message : 'No se pudo preparar el componente TSX.',
      };
    }
  }, [sourceCode, revision]);

  const srcDoc = useMemo(() => {
    if (!prepared.artifact) return '';
    const artifactCode = escapeInlineScript(prepared.artifact.code);
    const styles = String(customStyles || '').replace(/<\/style/gi, '<\\/style');
    return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src 'none'; connect-src 'none'; font-src data:; object-src 'none'; base-uri 'none'; form-action 'none'" />
  <style>
    :root { color-scheme: light; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #203044; background: #f7faf8; }
    * { box-sizing: border-box; }
    html, body, #mw-artifact-root { min-height: 100%; margin: 0; }
    body { padding: 0; overflow: auto; }
    button, input, select, textarea { font: inherit; }
    button:focus-visible, input:focus-visible, select:focus-visible, [tabindex]:focus-visible { outline: 3px solid #f2aa52; outline-offset: 3px; }
    @media print { body { background: white !important; } .mw-no-print { display: none !important; } }
    ${styles}
  </style>
</head>
<body>
  <div id="mw-artifact-root" aria-label=${JSON.stringify(title)}></div>
  <script>${escapeInlineScript(reactRuntime)}</script>
  <script>${escapeInlineScript(reactDomRuntime)}</script>
  <script>
    (function () {
      const token = ${JSON.stringify(token)};
      const notify = (type, detail) => parent.postMessage({ source: 'mw-tsx-artifact', token, type, detail }, '*');
      try {
        ${artifactCode}
        const Component = window.__MW_ARTIFACT_COMPONENT__;
        if (typeof Component !== 'function' && typeof Component !== 'object') throw new Error('El archivo no exporta un componente React válido.');
        const root = ReactDOM.createRoot(document.getElementById('mw-artifact-root'));
        root.render(React.createElement(Component, ${safeJson(componentProps)}));
        window.addEventListener('message', (event) => {
          if (event.data && event.data.type === 'mw-artifact-print' && event.data.token === token) window.print();
        });
        requestAnimationFrame(() => notify('ready'));
      } catch (error) {
        notify('error', error && error.message ? error.message : String(error));
      }
      window.addEventListener('error', (event) => notify('error', event.message || 'Error de ejecución'));
      window.addEventListener('unhandledrejection', (event) => notify('error', String(event.reason || 'Error asíncrono')));
    })();
  </script>
</body>
</html>`;
  }, [componentProps, customStyles, prepared.artifact, title, token]);

  useEffect(() => {
    setReady(false);
    setRuntimeError(null);
    const receiveMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      if (event.data?.source !== 'mw-tsx-artifact' || event.data?.token !== token) return;
      if (event.data.type === 'ready') setReady(true);
      if (event.data.type === 'error') {
        setRuntimeError(String(event.data.detail || 'El componente ha producido un error.'));
        setReady(true);
      }
    };
    window.addEventListener('message', receiveMessage);
    return () => window.removeEventListener('message', receiveMessage);
  }, [srcDoc, token]);

  if (prepared.error) {
    return <Alert type="error" showIcon message="Este TSX necesita una adaptación" description={prepared.error} />;
  }

  return (
    <div className="lesson-tsx-sandbox">
      <div className="lesson-tsx-sandbox__toolbar mw-no-print">
        <span className="lesson-tsx-sandbox__status" role="status">
          {!ready ? <><Spin size="small" /> Preparando interactivo…</> : 'Interactivo listo'}
        </span>
        <Space>
          <Button size="small" icon={<ReloadOutlined />} onClick={() => setRevision((value) => value + 1)}>Reiniciar</Button>
          <Button
            size="small"
            icon={<PrinterOutlined />}
            onClick={() => iframeRef.current?.contentWindow?.postMessage({ type: 'mw-artifact-print', token }, '*')}
          >
            Imprimir vista
          </Button>
        </Space>
      </div>
      {runtimeError && <Alert type="error" showIcon message="El interactivo no ha podido continuar" description={runtimeError} closable onClose={() => setRuntimeError(null)} />}
      <iframe
        ref={iframeRef}
        key={token}
        className="lesson-tsx-sandbox__frame"
        sandbox="allow-scripts allow-modals"
        referrerPolicy="no-referrer"
        srcDoc={srcDoc}
        title={`Interactivo: ${title}`}
      />
    </div>
  );
};

export default TsxSandboxRenderer;

