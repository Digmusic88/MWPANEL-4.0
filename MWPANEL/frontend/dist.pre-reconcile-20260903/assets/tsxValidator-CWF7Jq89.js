const c=[{pattern:/setTimeout\s*\(/gi,message:"setTimeout() no está permitido por razones de seguridad",severity:"error"},{pattern:/setInterval\s*\(/gi,message:"setInterval() no está permitido por razones de seguridad",severity:"error"},{pattern:/window\./gi,message:"Acceso directo a window no está permitido",severity:"error"},{pattern:/document\./gi,message:"Acceso directo a document no está permitido",severity:"error"},{pattern:/eval\s*\(/gi,message:"eval() está prohibido por razones de seguridad",severity:"error"},{pattern:/Function\s*\(/gi,message:"Constructor Function() está prohibido",severity:"error"},{pattern:/import\s+.*from\s+['"`]lucide-react['"`]/gi,message:"Import de lucide-react no permitido, usa @ant-design/icons",severity:"error"},{pattern:/dangerouslySetInnerHTML/gi,message:"dangerouslySetInnerHTML no está permitido",severity:"error"},{pattern:/onClick\s*=/gi,message:"Uso de onClick detectado - asegúrate de que sea seguro",severity:"warning"}];function u(t){const e=[],n=[];let r=t;if(!t.trim())return e.push("El archivo TSX está vacío"),{isValid:!1,errors:e,warnings:n};!t.includes("import React")&&!t.includes("import * as React")&&(e.push("Falta import de React - se agregará automáticamente"),r=`import React from 'react';
`+r),!t.includes("export default")&&!t.includes("export const")&&!t.includes("export function")&&e.push("El componente debe tener una exportación por defecto");for(const o of c){const a=t.match(o.pattern);if(a){const i=`${o.message} (encontrado ${a.length} vez/veces)`;o.severity==="error"?e.push(i):n.push(i)}}const s=d(t);return e.push(...s),e.length===0&&(r=p(r)),{isValid:e.length===0,errors:e,warnings:n,sanitizedCode:e.length===0?r:void 0}}function d(t){const e=[];return t.includes("<")&&t.includes(">")&&!t.includes("React.FC")&&!t.includes("React.Component")&&e.push("Componente JSX debe usar React.FC o extender React.Component"),t.includes("props")&&!t.includes("interface")&&!t.includes("type ")&&e.push("Se recomienda definir interfaces TypeScript para las props"),e}function p(t){let e=t;return e.includes("// Educational Component")||(e=`// Educational Component - Safe TSX for MW Panel
${e}`),e.includes("// @ts-strict")||(e=`// @ts-strict
${e}`),`
// Safety wrapper for educational TSX components
const SafeComponent: React.FC<any> = (props) => {
  try {
    return (
${l(e,6)}
    );
  } catch (error) {
    console.error('Error in educational component:', error);
    return <div className="error-boundary">Error al renderizar componente educativo</div>;
  }
};

export default SafeComponent;
`}function l(t,e){const n=" ".repeat(e);return t.split(`
`).map(r=>r.trim()?n+r:r).join(`
`)}function m(t){let e=t;return e=e.replace(/window\./g,"// window access removed //"),e=e.replace(/document\./g,"// document access removed //"),e=e.replace(/setTimeout\s*\(/g,"// setTimeout removed //"),e=e.replace(/setInterval\s*\(/g,"// setInterval removed //"),e=e.replace(/eval\s*\(/g,"// eval removed //"),e=e.replace(/import\s+.*from\s+['"`]lucide-react['"`]/g,"import { QuestionCircleOutlined } from '@ant-design/icons'; // Replaced lucide-react"),e}function g(){return`import React from 'react';
import { Card } from 'antd';

// Educational Component Template
// Safe TSX component for learning purposes

interface EducationalComponentProps {
  title?: string;
  children?: React.ReactNode;
  className?: string;
}

const EducationalComponent: React.FC<EducationalComponentProps> = ({ 
  title = "Componente Educativo",
  children,
  className 
}) => {
  return (
    <Card 
      title={title}
      className={className}
      style={{ margin: '16px', borderRadius: '8px' }}
    >
      {children || (
        <div style={{ textAlign: 'center', padding: '20px' }}>
          <h3>¡Componente TSX Seguro!</h3>
          <p>Este es un componente educativo seguro y válido.</p>
        </div>
      )}
    </Card>
  );
};

export default EducationalComponent;
`}function f(t){const e=[],n=[".tsx",".ts",".jsx"];n.some(o=>t.name.toLowerCase().endsWith(o))||e.push(`Extensión de archivo no válida. Use: ${n.join(", ")}`);const s=2*1024*1024;return t.size>s&&e.push(`Archivo demasiado grande. Máximo permitido: ${s/(1024*1024)}MB`),/^[a-zA-Z0-9._-]+$/.test(t.name)||e.push("Nombre de archivo contiene caracteres no permitidos. Use solo letras, números, puntos y guiones"),{isValid:e.length===0,errors:e,warnings:[]}}export{g as createSafeTsxTemplate,m as sanitizeTsxCode,u as validateTsxCode,f as validateTsxFile};
