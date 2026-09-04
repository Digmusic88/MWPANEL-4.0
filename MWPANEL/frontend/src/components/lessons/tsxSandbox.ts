import { transform } from 'sucrase';

const IDENTIFIER = '[A-Za-z_$][\\w$]*';

export interface PreparedTsxArtifact {
  code: string;
  componentName: string;
}

/**
 * Convierte un componente React TSX autónomo en JavaScript ejecutable.
 * La ejecución no sucede en la aplicación: el resultado se inyecta después
 * en un iframe sandbox sin origen, red, cookies ni almacenamiento.
 */
export function prepareTsxArtifact(sourceCode: string): PreparedTsxArtifact {
  let source = sourceCode.replace(/^\uFEFF/, '').trim();
  if (!source) throw new Error('El archivo TSX está vacío.');

  // React se proporciona localmente dentro del sandbox. El artefacto no debe
  // cargar paquetes de terceros ni depender de una conexión externa.
  source = source.replace(
    /import\s+[\s\S]*?\s+from\s+['"]react(?:\/jsx-runtime)?['"]\s*;?/g,
    '',
  );
  source = source.replace(/import\s+['"]react['"]\s*;?/g, '');

  const unsupportedImport = source.match(/import\s+[\s\S]*?from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]/);
  if (unsupportedImport) {
    const dependency = unsupportedImport[1] || unsupportedImport[2];
    throw new Error(
      `Este TSX usa la dependencia externa “${dependency}”. Exporta una versión autónoma que solo use React, HTML, SVG y CSS.`,
    );
  }

  let componentName = '';
  const namedDefault = source.match(new RegExp(`export\\s+default\\s+(?:function|class)\\s+(${IDENTIFIER})`));
  if (namedDefault) {
    componentName = namedDefault[1];
    source = source.replace(/export\s+default\s+(?=(?:function|class)\s+)/, '');
  } else {
    const defaultReference = source.match(new RegExp(`export\\s+default\\s+(${IDENTIFIER})\\s*;?`));
    if (defaultReference) {
      componentName = defaultReference[1];
      source = source.replace(defaultReference[0], '');
    } else if (/export\s+default\s+(?:function\s*)?\(/.test(source)) {
      componentName = 'MundoWorldArtifact';
      source = source.replace(/export\s+default\s+/, `const ${componentName} = `);
    }
  }

  if (!componentName) {
    const conventionalComponent = source.match(new RegExp(`(?:function|class|const|let)\\s+(${IDENTIFIER})`));
    if (!conventionalComponent) {
      throw new Error('No se ha encontrado el componente React exportado por defecto.');
    }
    componentName = conventionalComponent[1];
  }

  if (/\bexport\b/.test(source)) {
    throw new Error('El artefacto debe contener un único componente exportado por defecto.');
  }

  const preamble = `
const React = window.React;
const {
  useState, useEffect, useMemo, useCallback, useRef, useReducer,
  useContext, createContext, Fragment, memo, forwardRef
} = React;
`;
  const compiled = transform(`${preamble}\n${source}`, {
    transforms: ['typescript', 'jsx'],
    jsxRuntime: 'classic',
    production: true,
  }).code;

  return {
    code: `${compiled}\nwindow.__MW_ARTIFACT_COMPONENT__ = ${componentName};`,
    componentName,
  };
}

export function escapeInlineScript(value: string): string {
  return value.replace(/<\/(script)/gi, '<\\/$1');
}

