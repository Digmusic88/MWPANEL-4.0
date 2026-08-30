import React, { useEffect, useRef, useState } from 'react';
import { Card, Button, Space, message, Spin } from 'antd';
import { EditOutlined, DownloadOutlined, ExpandOutlined } from '@ant-design/icons';
// @ts-ignore - Mind Elixir no tiene tipos oficiales
import MindElixir from 'mind-elixir';
import 'mind-elixir/style.css';
import { MindMapData } from './MindMapEditor';

interface MindMapViewerProps {
  mindMapData: MindMapData;
  title: string;
  readonly?: boolean;
  onEdit?: () => void;
  height?: number;
  showControls?: boolean;
}

const MindMapViewer: React.FC<MindMapViewerProps> = ({
  mindMapData,
  title,
  readonly = false,
  onEdit,
  height = 400,
  showControls = true
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mindRef = useRef<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Inicializar visualizador de Mind Elixir con retraso para asegurar DOM
  useEffect(() => {
    if (!mindMapData?.nodeData) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    // Función de inicialización con reintentos
    const initViewer = (attempt = 1, maxAttempts = 10) => {
      if (cancelled) return;
      if (containerRef.current && mindMapData?.nodeData) {
        setIsLoading(true);
        try {
          const options = {
            el: containerRef.current,
            direction: MindElixir.LEFT,
            draggable: !readonly,
            contextMenu: !readonly,
            toolBar: !readonly,
            nodeMenu: false,
            keypress: false,
            locale: 'es',
            overflowHidden: false,
            mainLinkStyle: 2,
            mainNodeVerticalGap: 15,
            mainNodeHorizontalGap: 25,
          };
          
          // Limpiar instancia anterior si existe
          if (mindRef.current) {
            try {
              mindRef.current.destroy?.();
            } catch { /* La instancia anterior puede estar ya destruida. */ }
          }

          mindRef.current = new MindElixir(options);
          mindRef.current.init(convertToMindElixirFormat(mindMapData.nodeData));

          // Aplicar tema si está especificado
          if (mindMapData.theme && mindMapData.theme !== 'default') {
            applyTheme(mindMapData.theme);
          }

          // Configurar para solo lectura si es necesario
          if (readonly) {
            // Deshabilitar edición
            mindRef.current.bus.addListener('beforeOperation', () => false);
          }
          if (!cancelled) setIsLoading(false);
        } catch (error) {
          console.error('❌ Error inicializando Mind Map Viewer:', error);
          message.error('Error al cargar el mind map');
          if (!cancelled) setIsLoading(false);
        }
      } else if (attempt < maxAttempts) {
        retryTimer = setTimeout(() => initViewer(attempt + 1, maxAttempts), 50 * attempt);
      } else {
        setIsLoading(false);
        message.error('No se pudo inicializar el visor del mapa mental');
      }
    };

    retryTimer = setTimeout(() => initViewer(), 100);

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (mindRef.current) {
        try {
          mindRef.current.destroy?.();
        } catch { /* La librería puede haber destruido ya la instancia. */ }
        mindRef.current = null;
      }
    };
  }, [mindMapData, readonly]);

  // Función crítica para convertir datos al formato MindElixir
  const convertToMindElixirFormat = (nodeData: any) => {
    // MindElixir espera un formato específico con nodeData como estructura anidada
    return {
      nodeData: {
        id: nodeData.id || 'root',
        topic: nodeData.topic || 'Mind Map',
        root: true,
        children: convertChildren(nodeData.children || [])
      }
    };
  };

  const convertChildren = (children: any[]): any[] => {
    return children.map((child, index) => ({
      id: child.id || `node-${index}`,
      topic: child.topic || `Nodo ${index + 1}`,
      direction: index % 2 === 0 ? MindElixir.RIGHT : MindElixir.LEFT,
      children: child.children ? convertChildren(child.children) : []
    }));
  };

  // Función para aplicar tema
  const applyTheme = (theme: string) => {
    const themeColors: Record<string, string> = {
      default: '#3298db',
      primary: '#1890ff',
      warning: '#fa8c16',
      danger: '#ff4d4f',
      success: '#52c41a',
      info: '#13c2c2',
    };

    const color = themeColors[theme] || '#3298db';
    
    const style = document.createElement('style');
    style.innerHTML = `
      .mind-elixir-node.mind-elixir-node-root > .mind-elixir-node-text {
        background-color: ${color} !important;
      }
      .mind-elixir-link {
        stroke: ${color} !important;
      }
    `;
    
    // Remover estilo anterior si existe
    const oldStyle = document.getElementById(`mindmap-viewer-theme-${theme}`);
    if (oldStyle) {
      oldStyle.remove();
    }
    
    style.id = `mindmap-viewer-theme-${theme}`;
    document.head.appendChild(style);
  };

  // Función para exportar como PNG
  const handleExport = () => {
    if (mindRef.current && mindRef.current.exportPng) {
      mindRef.current.exportPng().then((blob: Blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${title || 'mind-map'}.png`;
        a.click();
        URL.revokeObjectURL(url);
        message.success('Mind Map exportado correctamente');
      }).catch((error: any) => {
        console.error('Error exportando:', error);
        message.error('Error al exportar el mind map');
      });
    }
  };

  // Función para pantalla completa
  const handleFullscreen = () => {
    setIsFullscreen(!isFullscreen);
  };

  if (!mindMapData?.nodeData) {
    return (
      <Card>
        <div className="text-center text-gray-500 py-8">
          <p>No hay datos de mind map para mostrar</p>
        </div>
      </Card>
    );
  }

  return (
    <div className={isFullscreen ? 'fixed inset-0 z-50 bg-white' : ''}>
      <Card
        title={
          <div className="flex justify-between items-center">
            <span>🧠 {title}</span>
            {showControls && (
              <Space size="small">
                {onEdit && !readonly && (
                  <Button
                    icon={<EditOutlined />}
                    onClick={onEdit}
                    size="small"
                    type="primary"
                  >
                    Editar
                  </Button>
                )}
                <Button
                  icon={<DownloadOutlined />}
                  onClick={handleExport}
                  size="small"
                  title="Exportar como PNG"
                />
                <Button
                  icon={<ExpandOutlined />}
                  onClick={handleFullscreen}
                  size="small"
                  title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
                />
              </Space>
            )}
          </div>
        }
        bodyStyle={{ 
          padding: 0, 
          height: isFullscreen ? 'calc(100vh - 60px)' : height 
        }}
      >
        {/* Container siempre renderizado para que ref esté disponible */}
        <div 
          ref={containerRef} 
          style={{ 
            width: '100%', 
            height: '100%',
            minHeight: '400px',
            backgroundColor: '#fafafa',
            border: '1px solid #d9d9d9',
            position: 'relative'
          }} 
        />
        
        {/* Loading overlay */}
        {isLoading && (
          <div 
            className="flex items-center justify-center"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'rgba(255, 255, 255, 0.9)',
              zIndex: 100
            }}
          >
            <Space direction="vertical" align="center">
              <Spin size="large" />
              <p className="text-gray-500">Cargando mind map...</p>
            </Space>
          </div>
        )}
        
        {isFullscreen && (
          <Button
            type="primary"
            onClick={handleFullscreen}
            style={{
              position: 'fixed',
              top: 16,
              right: 16,
              zIndex: 1000
            }}
          >
            Salir de pantalla completa
          </Button>
        )}
      </Card>
    </div>
  );
};

export default MindMapViewer;
