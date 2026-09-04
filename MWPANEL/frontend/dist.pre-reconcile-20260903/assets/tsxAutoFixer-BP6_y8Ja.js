const y=[{name:"Replace navigator locale pattern with optional chaining",description:"Reemplaza el patrón completo navigator.languages?.[0] || navigator.language || default con valor seguro",pattern:/navigator\.languages\?\.\[0\]\s*\|\|\s*navigator\.language\s*\|\|\s*['"`][\w-]+['"`]/g,replacement:"'en-US'",critical:!1},{name:"Remove Object Declarations",description:"Elimina declaraciones problemáticas de Object que causan Cannot access Object before initialization",pattern:/^.*\b(const|let|var|interface)\s+Object\b.*$/gm,replacement:"// Removed problematic Object declaration",critical:!0},{name:"Remove Global Type Declarations",description:"Elimina declaraciones de tipos globales problemáticas",pattern:/^.*\b(interface|type)\s+(Boolean|Number|String|Function|Array|Promise)\s*\{.*$/gm,replacement:"// Removed problematic global type declaration",critical:!0},{name:"Remove Declare Global Blocks",description:"Elimina bloques declare global que causan errores de inicialización",pattern:/declare\s+global\s*\{[\s\S]*?\}/gm,replacement:"// Removed declare global block",critical:!0},{name:"Add React Import",description:"Agrega import de React requerido",pattern:/^(?!.*import\s+React)/m,replacement:`import React from 'react';
`,critical:!0},{name:"Replace setTimeout",description:"Reemplaza setTimeout con useEffect y setTimeout simulado",pattern:/setTimeout\s*\([^)]*\)[^;]*;?/g,replacement:"// setTimeout removed for security",critical:!0},{name:"Replace window access",description:"Reemplaza acceso a window con alternativas seguras",pattern:/window\./g,replacement:"/* window access removido - usar props en su lugar */",critical:!0},{name:"Replace navigator access",description:"Reemplaza navigator con valores seguros para sandbox",pattern:/navigator\.languages\?\.\[0\]\s*\|\|\s*navigator\.language\s*\|\|/g,replacement:"",critical:!1},{name:"Replace navigator.language",description:"Reemplaza navigator.language con valor por defecto",pattern:/navigator\.language/g,replacement:"'en-US'",critical:!1},{name:"Replace navigator.languages",description:"Reemplaza navigator.languages con array por defecto",pattern:/navigator\.languages/g,replacement:"['en-US']",critical:!1},{name:"Replace lucide-react imports",description:"Reemplaza lucide-react con @ant-design/icons",pattern:/import\s+.*from\s+['"`]lucide-react['"`]/g,replacement:"import { QuestionCircleOutlined } from '@ant-design/icons'; // Reemplazado lucide-react",critical:!0},{name:"Replace eval calls",description:"Remueve llamadas eval por seguridad",pattern:/eval\s*\([^)]+\)/g,replacement:"/* eval removido por seguridad */",critical:!0},{name:"Replace document access",description:"Reemplaza acceso a document",pattern:/document\./g,replacement:"/* document access removido - usar refs de React */",critical:!0},{name:"Remove console logs",description:"Elimina trazas de depuración del componente generado",pattern:/console\.log\s*\([^;]*\);?/g,replacement:"/* traza de depuración eliminada */",critical:!1},{name:"Replace alert calls",description:"Reemplaza alert con comentario para usar message.info",pattern:/alert\s*\([^)]*\)/g,replacement:"/* alert removido - usar message.info de antd */",critical:!1},{name:"Add TypeScript interfaces",description:"Sugiere agregar interfaces TypeScript",pattern:/(?:const|function)\s+\w+.*\bprops\b/g,replacement:n=>`// TODO: Definir interface para props
${n}`,critical:!1},{name:"Fix sandbox exports",description:"Convierte exports ES6 a formato compatible con sandbox",pattern:/^export\s+default\s+(\w+);?\s*$/gm,replacement:(n,e)=>`// Sandbox-compatible exports
if (typeof window !== 'undefined') {
  window.${e} = ${e};
} else if (typeof global !== 'undefined') {
  global.${e} = ${e};
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ${e};
  module.exports.default = ${e};
}

export default ${e};`,critical:!0},{name:"Remove problematic Object declarations",description:"Elimina declaraciones de Object que causan error de inicialización",pattern:/^.*\b(const|let|var|interface)\s+Object\b.*$/gm,replacement:"// Removed problematic Object declaration to prevent initialization error",critical:!0},{name:"Remove problematic global type declarations",description:"Elimina declaraciones de tipos globales problemáticas",pattern:/^.*\b(interface|type)\s+(Boolean|Number|String|Function|Array|Promise)\s*\{.*$/gm,replacement:"// Removed problematic global type declaration",critical:!0},{name:"Remove declare global blocks",description:"Elimina bloques declare global problemáticos",pattern:/declare\s+global\s*\{[\s\S]*?\}/gm,replacement:"// Removed declare global block to prevent initialization errors",critical:!0},{name:"Remove all type definitions and declarations",description:"Elimina TODAS las definiciones de tipos que pueden causar errores",pattern:/^.*\b(type|interface|declare|namespace)\s+.*$/gm,replacement:"// Removed type definition to prevent initialization errors",critical:!0},{name:"Remove problematic const assignments to globals",description:"Elimina asignaciones const a objetos globales",pattern:/^.*const\s+(Object|Array|String|Number|Boolean|Function|Promise)\s*[:=].*$/gm,replacement:"// Removed problematic const assignment to global object",critical:!0},{name:"Complete code sanitization",description:"Sanitización completa del código problemático",pattern:/^.*\b(Object|Array|String|Number|Boolean|Function|Promise)\s*[:=].*$/gm,replacement:"// Removed problematic global assignment",critical:!0},{name:"Fix illegal return statements",description:"Corrige declaraciones return ilegales fuera de funciones",pattern:/^\s*return\s*;\s*$/gm,replacement:"// Fixed: empty return statement",critical:!0},{name:"Clean orphaned return statements",description:"Limpia statements return huérfanos después de limpiezas",pattern:/^\s*return\s*;?\s*$/gm,replacement:"",critical:!0}];function $(n){let e=n;const a=[],s=[];let r=!1;e=C(e);const l=e.split(`
`),c=l.map((t,i)=>t.trim().startsWith("import React")?i:-1).filter(t=>t!==-1);if(c.length===0)e=`import React from 'react';
`+e,a.push("Agrega import de React requerido"),r=!0;else if(c.length>1){let t=c[0];for(let i=0;i<c.length;i++)if(l[c[i]].includes("useState")){t=c[i];break}for(let i=c.length-1;i>=0;i--)c[i]!==t&&l.splice(c[i],1);e=l.join(`
`),a.push("Eliminados imports duplicados de React"),r=!0}for(const t of y.slice(1))if(typeof t.replacement=="string"){const i=e.length;e=e.replace(t.pattern,t.replacement),e.length!==i&&(a.push(t.description),r=!0)}else typeof t.replacement=="function"&&e.match(t.pattern)&&(e=e.replace(t.pattern,t.replacement),a.push(t.description),r=!0);const o=[/^.*\b(const|let|var|interface)\s+Object\b.*$/gm,/^.*\b(const|let|var)\s+(Boolean|Number|String|Function|Array)\b.*$/gm,/^.*interface\s+(Object|Array|Function|String|Number|Boolean|Promise)\s*\{.*$/gm,/^.*type\s+(Object|Array|Function|String|Number|Boolean|Promise)\s*=.*$/gm,/^.*declare\s+(const|let|var|interface|type)\s+(Object|Array|Function|String|Number|Boolean|Promise)\b.*$/gm];for(const t of o)t.test(e)&&(e=e.replace(t,"// Removed problematic declaration to prevent Object initialization error"),a.push("Removed Object/global type declarations"),r=!0);const d=/declare\s+global\s*\{[\s\S]*?\}/gm;d.test(e)&&(e=e.replace(d,"// Removed declare global block to prevent Object initialization error"),a.push("Removed declare global blocks"),r=!0);const g=/const\s+(\w+)\s*=\s*\([^)]*\)\s*=>\s*\{[^}]*\/\/\s*Removed[^}]*\}/gm;g.test(e)&&(e=e.replace(g,(t,i)=>`const ${i} = (locale) => {
  // Simplified function to prevent Object.keys() issues
  return 'en-US'; // Default fallback
}`),a.push("Fixed broken functions caused by Object removal"),r=!0);const f=/const\s+(\w+)\s*=\s*\([^)]*\)\s*=>\s*\{[^}]*\/\/[^}]*Fixed:[^}]*\}/gm;f.test(e)&&(e=e.replace(f,(t,i)=>`const ${i} = (locale) => {
  // Safe function implementation
  if (!locale) return 'en-US';
  if (locale.includes('es')) return 'es-ES';
  return 'en-US';
}`),a.push("Fixed partially broken functions"),r=!0);const x=[{pattern:/^.*Object\s*\.\s*keys\s*\([^)]+\).*$/gm,replacement:"// Removed Object.keys() line to prevent initialization error",description:"Removed lines with Object.keys() calls"},{pattern:/^.*Object\s*\.\s*assign\s*\([^)]+\).*$/gm,replacement:"// Removed Object.assign() line to prevent initialization error",description:"Removed lines with Object.assign() calls"},{pattern:/typeof\s+Object\s*[!=]==?\s*["'][\w]+["']/g,replacement:"true",description:"Replaced typeof Object checks with static true"},{pattern:/Object\s*\.\s*prototype\.[^;]+/g,replacement:"/* Object.prototype reference removed */",description:"Removed Object.prototype references"},{pattern:/Object\s*\.\s*\w+\s*\([^)]*\)/g,replacement:"/* Object method call removed for sandbox compatibility */",description:"Removed Object method calls"},{pattern:/(window|global)\s*\.\s*Object/g,replacement:"/* Global Object access removed */",description:"Removed global Object access"}];for(const{pattern:t,replacement:i,description:p}of x)t.test(e)&&(e=e.replace(t,i),a.push(p),r=!0);const h=[/\/\*\s*setTimeout removido por seguridad\s*\*\/\s*=>/g,/\/\*[^*]*\*\/\s*=>/g,/\/\*[^*]*\*\/\s*\(/g,/\/\/\s*setTimeout removed for security[\s\n]*([^}]+)[\s\n]*\},\s*\d+\);?/gm];for(const t of h)t.test(e)&&(e=e.replace(t,(i,p)=>p?`// Fixed broken setTimeout syntax
${p.trim()};`:"// Removed broken syntax"),a.push("Fixed broken syntax from replacements"),r=!0);const b=/if\s*\([^)]+\)\s*\{\s*\/\/\s*Fixed:\s*[^\n]*\n\s*<[^>]+>/g;if(b.test(e)&&(e=e.replace(b,t=>t.replace(/(<[^>]+>)/,`return (
      $1`)),e=e.replace(/(\);?\s*\n\s*\})/g,`
    );
  }`),a.push("Fixed missing return statements in conditional JSX"),r=!0),e.includes("export default")||e.includes("export ")){let t=null;const i=e.match(/export\s+default\s+(\w+);?\s*$/m);i&&(t=i[1],e=e.replace(/export\s+default\s+(\w+);?\s*$/gm,""));const p=e.match(/export\s+default\s+function\s+(\w+)/);if(p&&(t=p[1],e=e.replace(/export\s+default\s+function\s+(\w+)/g,"function $1")),!t){const u=e.match(/const\s+(\w+)\s*=.*React\.FC|const\s+(\w+)\s*:\s*React\.FC/);u&&(t=u[1]||u[2])}t||(t="SafeComponent"),e=e.replace(/export\s+default\s+.*$/gm,""),e=e.replace(/export\s+{[^}]*};?/g,""),e+=`

// === SANDBOX-ONLY EXPORTS (No ES6 modules) ===
// This ensures compatibility with sandbox environments that don't support 'exports'

try {
  // Make component available globally
  if (typeof window !== 'undefined') {
    window.${t} = ${t};
    window.ReactComponent = ${t}; // Generic alias
  }
  
  if (typeof global !== 'undefined') {
    global.${t} = ${t};
    global.ReactComponent = ${t}; // Generic alias
  }
  
  // CommonJS compatibility (if available)
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ${t};
    module.exports.default = ${t};
  }
  
} catch (e) {
  console.warn('⚠️ Partial export setup for ${t}:', e);
}

// Note: ES6 exports removed to prevent "exports is not defined" errors in sandbox`,a.push("Convertido a exports sandbox-only (sin ES6 modules)"),r=!0}const m=R(e);return s.push(...m),m.length>5||e.includes("Declaration or statement expected")||e.includes("Cannot find name 'currentIndex'")||e.includes("Cannot find name 'mode'")?(e=T(n),a.push("Generado componente completamente seguro"),r=!0,s.length=0):m.length>0&&(e=S(e),a.push("Componente envuelto en wrapper educativo seguro"),r=!0),r&&e&&(e=`// Auto-fixed for sandbox compatibility
${e}`),{wasFixed:r,fixedCode:r?e:void 0,fixesApplied:a,remainingIssues:s,isUsable:s.length===0}}function R(n){const e=[];return n.includes("eval(")&&!n.includes("/* eval removido")&&e.push("eval() calls still present"),n.includes("Function(")&&!n.includes("/* Function removido")&&e.push("Function constructor still present"),n.includes("dangerouslySetInnerHTML")&&e.push("dangerouslySetInnerHTML still present"),e}function S(n){const e=n.match(/(?:export\s+default\s+|const\s+|function\s+)(\w+)/),a=e?e[1]:"EducationalComponent";return`import React from 'react';
import { Card, Alert, Typography } from 'antd';

const { Title, Paragraph } = Typography;

/**
 * Auto-generated Educational Component Wrapper
 * Código original envuelto para seguridad
 */

// Código original (con correcciones de seguridad)
${n}

// Wrapper educativo seguro
const SafeEducationalComponent: React.FC<any> = (props) => {
  return (
    <Card 
      title="Componente Educativo (Auto-corregido)"
      style={{ 
        margin: '16px', 
        borderRadius: '8px',
        border: '2px solid #52c41a'
      }}
    >
      <Alert 
        message="Este componente ha sido auto-corregido para seguridad" 
        description="Se han aplicado correcciones automáticas para hacer el código compatible con MW Panel."
        type="success" 
        showIcon 
        style={{ marginBottom: '16px' }}
      />
      
      <div style={{ 
        padding: '16px',
        border: '1px dashed #d9d9d9',
        borderRadius: '4px',
        backgroundColor: '#fafafa'
      }}>
        <Title level={4}>Componente Original:</Title>
        <Paragraph>
          El código original ha sido envuelto de forma segura. 
          Para una mejor experiencia, considera usar las plantillas TSX proporcionadas.
        </Paragraph>
        
        {/* Render del componente original si es posible */}
        {React.isValidElement(${a}) ? (
          <${a} {...props} />
        ) : (
          <div style={{ textAlign: 'center', padding: '20px' }}>
            <Title level={5}>Componente no renderizable</Title>
            <Paragraph type="secondary">
              El componente original contiene errores que impiden su renderizado.
              Usa las plantillas TSX seguras para mejores resultados.
            </Paragraph>
          </div>
        )}
      </div>
    </Card>
  );
};

export default SafeEducationalComponent;
`}function w(n,e="Componente Seguro"){const a=v(n),s=JSON.stringify(e),r=JSON.stringify(a);return`import React from 'react';
import { Card, Typography, Space, Divider } from 'antd';
import { BookOutlined } from '@ant-design/icons';

const { Title, Paragraph, Text } = Typography;

/**
 * Componente TSX Seguro
 * Generado automáticamente desde código problemático
 */

interface SafeComponentProps {
  title?: string;
  className?: string;
}

const SafeComponent: React.FC<SafeComponentProps> = ({ 
  title = ${s},
  className 
}) => {
  return (
    <Card 
      title={
        <Space>
          <BookOutlined style={{ color: '#52c41a' }} />
          <span>{title}</span>
        </Space>
      }
      className={className}
      style={{ 
        margin: '16px', 
        borderRadius: '8px',
        border: '2px solid #52c41a'
      }}
    >
      <Space direction="vertical" style={{ width: '100%' }} size="middle">
        <div>
          <Title level={4}>✅ Componente Seguro</Title>
          <Paragraph>
            Este componente ha sido creado de forma segura, reemplazando el código 
            original que contenía patrones no permitidos.
          </Paragraph>
        </div>

        <Divider />

        <div style={{ 
          padding: '16px',
          backgroundColor: '#f6ffed',
          borderRadius: '4px',
          border: '1px solid #b7eb8f'
        }}>
          <Text strong style={{ color: '#52c41a' }}>Contenido seguro extraído:</Text>
          <div style={{ marginTop: '8px' }}>
            {${r}}
          </div>
        </div>

        <div style={{ textAlign: 'center', marginTop: '16px' }}>
          <Text type="secondary">
            Para crear componentes más complejos, utiliza las plantillas TSX proporcionadas.
          </Text>
        </div>
      </Space>
    </Card>
  );
};

export default SafeComponent;`}function C(n){const a=n.split(`
`),s=[];let r=!1,l=0;for(let c=0;c<a.length;c++){const o=a[c].trim();if(!o||o.startsWith("//")||o.startsWith("/*")||o.startsWith("*")){s.push(a[c]);continue}if(o.startsWith("import ")||o.startsWith("export ")||o.startsWith("declare ")||o.startsWith("type ")||o.startsWith("interface ")){s.push(a[c]);continue}(o.includes("function ")||o.includes("const ")||o.includes("=> {"))&&(r=!0),l+=(o.match(/{/g)||[]).length,l-=(o.match(/}/g)||[]).length,l===0&&r&&(r=!1),r||o.startsWith("import ")||o.startsWith("export ")||o.startsWith("const ")||o.startsWith("function ")||o.includes("export default")?s.push(a[c]):o.includes("Cannot find name")||o.includes("Declaration or statement expected")||o.includes("Unexpected token")||o.includes("Module not found")||o.match(/^\s*Object\s*\.\s*\w+.*$/)&&!o.includes("const")&&!o.includes("function")||s.push(a[c])}return s.join(`
`)}function T(n){const e=O(n)||"SafeComponent",a=v(n),s=n.includes("flashcard")||n.includes("Flashcard");return`import React, { useState } from 'react';
import { Card, Button, Space, Typography, Divider } from 'antd';
import { BookOutlined, PlayCircleOutlined, InfoCircleOutlined } from '@ant-design/icons';

// NO TYPE DEFINITIONS - They cause "Cannot access 'Object' before initialization" error
// The sandbox environment should work with built-in types

const { Title, Text, Paragraph } = Typography;

interface ${e}Props {
  title?: string;
  className?: string;
}

const ${e}: React.FC<${e}Props> = ({ 
  title = "Componente Educativo Seguro",
  className 
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  
  ${s?`
  const flashcards = [
    { front: "Ejemplo 1", back: "Respuesta 1" },
    { front: "Ejemplo 2", back: "Respuesta 2" },
    { front: "Ejemplo 3", back: "Respuesta 3" }
  ];
  
  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % flashcards.length);
    setFlipped(false);
  };
  
  const handleFlip = () => {
    setFlipped(!flipped);
  };
  `:`
  const handleDemo = () => {
  };
  `}

  return (
    <Card 
      title={
        <Space>
          <BookOutlined style={{ color: '#52c41a' }} />
          <span>{title}</span>
        </Space>
      }
      className={className}
      style={{ 
        margin: '16px', 
        borderRadius: '8px',
        border: '2px solid #52c41a'
      }}
    >
      <Space direction="vertical" style={{ width: '100%' }} size="large">
        <div>
          <Title level={4}>✅ Componente Seguro Generado</Title>
          <Paragraph>
            Este componente ha sido generado automáticamente para reemplazar código problemático.
            Todo el contenido es seguro y compatible con MW Panel.
          </Paragraph>
        </div>

        ${s?`
        <div style={{ 
          padding: '20px',
          backgroundColor: '#f6ffed',
          borderRadius: '8px',
          border: '1px solid #b7eb8f',
          textAlign: 'center'
        }}>
          <div style={{ 
            minHeight: '120px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '18px',
            fontWeight: 'bold'
          }}>
            {flipped ? flashcards[currentIndex].back : flashcards[currentIndex].front}
          </div>
          
          <Space style={{ marginTop: '16px' }}>
            <Button 
              type="default" 
              onClick={handleFlip}
              icon={<InfoCircleOutlined />}
            >
              {flipped ? 'Ver Pregunta' : 'Ver Respuesta'}
            </Button>
            <Button 
              type="primary" 
              onClick={handleNext}
              icon={<PlayCircleOutlined />}
            >
              Siguiente ({currentIndex + 1}/{flashcards.length})
            </Button>
          </Space>
        </div>
        `:`
        <div style={{ 
          padding: '16px',
          backgroundColor: '#f6ffed',
          borderRadius: '4px',
          border: '1px solid #b7eb8f'
        }}>
          <Text strong style={{ color: '#52c41a' }}>Contenido original procesado:</Text>
          <div style={{ marginTop: '8px' }}>
            ${a}
          </div>
          
          <div style={{ marginTop: '16px', textAlign: 'center' }}>
            <Button 
              type="primary"
              onClick={handleDemo}
              icon={<PlayCircleOutlined />}
            >
              Demostración Interactiva
            </Button>
          </div>
        </div>
        `}

        <Divider />

        <div style={{ textAlign: 'center' }}>
          <Text type="secondary">
            <InfoCircleOutlined style={{ marginRight: '4px' }} />
            Componente generado automáticamente por MW Panel Auto-Fixer
          </Text>
        </div>
      </Space>
    </Card>
  );
};

// Sandbox-compatible exports for ${e} - NO ES6 EXPORTS
try {
  if (typeof window !== 'undefined') {
    window.${e} = ${e};
    window.ReactComponent = ${e}; // Generic alias
  }
  if (typeof global !== 'undefined') {
    global.${e} = ${e};
    global.ReactComponent = ${e}; // Generic alias
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ${e};
    module.exports.default = ${e};
  }
} catch (e) {
  console.warn('⚠️ Export setup failed for ${e}:', e);
}

// NO ES6 EXPORTS - They cause "exports is not defined" error in sandbox
// The component is available via global.${e} or window.${e}`}function O(n){const e=n.match(/(?:const|function)\s+(\w+)/);return e?e[1]:null}function v(n){let e=n;e=e.replace(/import\s+.*?from\s+.*?;/g,""),e=e.replace(/export\s+.*?;/g,""),e=e.replace(/function\s+\w+\s*\([^)]*\)\s*\{[^}]*\}/g,""),e=e.replace(/const\s+\w+\s*=\s*\([^)]*\)\s*=>\s*\{[^}]*\}/g,"");const a=e.match(/['"`]([^'"`]*)['"`]/g);return a?a.map(s=>s.slice(1,-1)).filter(s=>s.length>2).join(" | "):"Contenido original no disponible - usar plantillas seguras"}function j(n){const e=[],a=[{pattern:/eval\s*\(/g,message:"eval() calls detected"},{pattern:/Function\s*\(/g,message:"Function constructor detected"},{pattern:/setTimeout\s*\(/g,message:"setTimeout calls detected"},{pattern:/window\./g,message:"window object access detected"},{pattern:/document\./g,message:"document object access detected"},{pattern:/dangerouslySetInnerHTML/g,message:"dangerouslySetInnerHTML detected"}];for(const{pattern:s,message:r}of a)s.test(n)&&!n.includes("/* ")&&!n.includes("//")&&e.push(r);return{isValid:e.length===0,issues:e}}export{$ as autoFixTsxCode,w as createSafeTsxFromContent,j as validateFixedCode};
