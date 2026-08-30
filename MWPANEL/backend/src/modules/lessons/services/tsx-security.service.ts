import { Injectable, BadRequestException } from '@nestjs/common';
import * as typescript from 'typescript';
import { VM } from 'vm2';

export interface TsxValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  securityIssues: string[];
  dependencies: string[];
  exportedComponent?: string;
}

export interface SandboxConfig {
  allowNetworkRequests?: boolean;
  allowLocalStorage?: boolean;
  maxExecutionTime?: number;
  allowedDomains?: string[];
  memoryLimit?: number;
  allowedModules?: string[];
}

/**
 * Servicio de validación TSX optimizado para Claude Artifacts
 * 
 * Este servicio valida código TSX con un enfoque balanceado entre seguridad
 * y funcionalidad para código legítimo de Claude Artifacts.
 * 
 * Cambios realizados para soportar Claude Artifacts:
 * - Agregado 'lucide-react' a imports permitidos
 * - Relajado bloqueo de setTimeout/setInterval (solo eval-like)
 * - Configuración TypeScript menos restrictiva
 * - Filtrado de errores TypeScript falsos positivos
 * - Definiciones de tipos para React y lucide-react
 */
@Injectable()
export class TsxSecurityService {
  private readonly ALLOWED_IMPORTS = [
    'react',
    'react-dom',
    '@ant-design/icons',
    'antd',
    'framer-motion',
    'recharts',
    '@ant-design/plots',
    'dayjs',
    'lodash',
    'classnames',
    'clsx',
    'lucide-react' // Agregado para soportar Claude Artifacts
  ];

  private readonly FORBIDDEN_PATTERNS = [
    /eval\s*\(/g,
    /Function\s*\(/g,
    // Comentado temporalmente para Claude Artifacts
    // /setTimeout\s*\(\s*["'`]/g, // Solo bloquear setTimeout con strings (eval-like)
    // /setInterval\s*\(\s*["'`]/g, // Solo bloquear setInterval con strings
    /XMLHttpRequest/g,
    /fetch\s*\(/g,
    /document\.cookie/g,
    /localStorage/g,
    /sessionStorage/g,
    /window\.location/g,
    /import\s*\(/g, // Dynamic imports
    /require\s*\(/g,
    /process\./g,
    /global\./g,
    // Comentado para Claude Artifacts
    // /window\./g,
    /document\.write/g,
    /innerHTML\s*=/g,
    /outerHTML\s*=/g,
    /dangerouslySetInnerHTML/g
  ];

  private readonly SUSPICIOUS_PATTERNS = [
    // Comentado temporalmente para Claude Artifacts
    // /onclick\s*=/gi,
    /onerror\s*=/gi,
    /onload\s*=/gi,
    /href\s*=\s*["']javascript:/gi,
    /src\s*=\s*["']data:/gi,
    /<script/gi,
    /<iframe/gi,
    /<object/gi,
    /<embed/gi,
    /<form/gi
  ];

  /**
   * Valida código TSX para seguridad y conformidad
   */
  async validateTsxCode(sourceCode: string, dependencies?: string[]): Promise<TsxValidationResult> {
    const result: TsxValidationResult = {
      isValid: true,
      errors: [],
      warnings: [],
      securityIssues: [],
      dependencies: []
    };

    if (typeof sourceCode !== 'string' || sourceCode.trim().length <= 10) {
      result.errors.push('El código TSX está vacío o es demasiado corto');
      result.isValid = false;
      return result;
    }

    this.checkCodeSize(sourceCode, result);
    this.checkForbiddenPatterns(sourceCode, result);
    this.checkSuspiciousPatterns(sourceCode, result);
    this.validateReactComponent(sourceCode, result);

    const importedModules = Array.from(
      sourceCode.matchAll(/import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g),
      match => match[1],
    );
    this.validateDependencies([...importedModules, ...(dependencies || [])], result);
    await this.validateTypeScript(sourceCode, result);

    result.isValid = result.errors.length === 0 && result.securityIssues.length === 0;
    return result;
  }

  /**
   * Ejecuta código TSX en un sandbox seguro para testing
   */
  async testTsxInSandbox(sourceCode: string, props?: Record<string, any>, config?: SandboxConfig): Promise<{
    success: boolean;
    error?: string;
    output?: any;
    executionTime: number;
  }> {
    const startTime = Date.now();
    // La configuración recibida nunca puede relajar los límites de seguridad.
    const requestedTimeout = Number.isFinite(config?.maxExecutionTime)
      ? Number(config.maxExecutionTime)
      : 5000;
    const timeout = Math.min(Math.max(requestedTimeout, 100), 15_000);

    try {
      const validation = await this.validateTsxCode(sourceCode);
      if (!validation.isValid) {
        return {
          success: false,
          error: validation.errors.join('; ') || 'Código TSX no válido',
          executionTime: Date.now() - startTime,
        };
      }

      const mockReact = this.createMockReact();
      const vm = new VM({
        timeout,
        sandbox: {
          React: mockReact,
          createElement: mockReact.createElement,
          Fragment: mockReact.Fragment,
          jsx: mockReact.createElement,
          jsxs: mockReact.createElement,
          _jsx: mockReact.createElement,
          _jsxs: mockReact.createElement,
          useState: mockReact.useState,
          useEffect: mockReact.useEffect,
          useCallback: mockReact.useCallback,
          useMemo: mockReact.useMemo,
          useRef: mockReact.useRef,
          useContext: mockReact.useContext,
          // Evita que el código del usuario escriba datos o ruido en los logs del servidor.
          console: Object.freeze({ log: () => undefined, error: () => undefined, warn: () => undefined }),
          props: Object.freeze({ ...(props || {}) }),
        },
        wasm: false,
        eval: false,
        fixAsync: false,
        allowAsync: false,
      });
      const jsCode = this.compileToJs(sourceCode);
      const result = vm.run(`(function () { ${jsCode} })()`);

      if (typeof result !== 'object' || result === null) {
        throw new Error('El componente no devolvió un elemento React válido');
      }

      return {
        success: true,
        output: result,
        executionTime: Date.now() - startTime
      };

    } catch (error) {
      return {
        success: false,
        error: error.message,
        executionTime: Date.now() - startTime
      };
    }
  }

  /**
   * Genera configuración de sandbox segura basada en el código
   */
  generateSandboxConfig(sourceCode: string): SandboxConfig {
    const config: SandboxConfig = {
      allowNetworkRequests: false,
      allowLocalStorage: false,
      maxExecutionTime: 5000,
      allowedDomains: [],
      memoryLimit: 64 * 1024 * 1024,
      allowedModules: [...this.ALLOWED_IMPORTS]
    };

    // Analizar código para ajustar configuración
    if (sourceCode.includes('useState') || sourceCode.includes('useEffect')) {
      config.maxExecutionTime = 10000; // Más tiempo para hooks
    }

    if (sourceCode.includes('Chart') || sourceCode.includes('Plot')) {
      config.memoryLimit = 128 * 1024 * 1024; // Más memoria para gráficos
      config.maxExecutionTime = 15000;
    }

    return config;
  }

  // =====================================
  // MÉTODOS PRIVADOS DE VALIDACIÓN
  // =====================================

  private checkForbiddenPatterns(code: string, result: TsxValidationResult): void {
    for (const pattern of this.FORBIDDEN_PATTERNS) {
      const matches = code.match(pattern);
      if (matches) {
        result.securityIssues.push(`Patrón prohibido detectado: ${matches[0]}`);
      }
    }
  }

  private checkSuspiciousPatterns(code: string, result: TsxValidationResult): void {
    for (const pattern of this.SUSPICIOUS_PATTERNS) {
      const matches = code.match(pattern);
      if (matches) {
        result.warnings.push(`Patrón sospechoso detectado: ${matches[0]}`);
      }
    }
  }

  private validateDependencies(dependencies: string[], result: TsxValidationResult): void {
    for (const dep of dependencies) {
      if (!this.ALLOWED_IMPORTS.includes(dep)) {
        result.securityIssues.push(`Dependencia no permitida: ${dep}`);
      }
    }
    result.dependencies = dependencies.filter(dep => this.ALLOWED_IMPORTS.includes(dep));
  }

  private async validateTypeScript(code: string, result: TsxValidationResult): Promise<void> {
    try {
      const compilerOptions: typescript.CompilerOptions = {
        target: typescript.ScriptTarget.ES2020,
        module: typescript.ModuleKind.ESNext,
        jsx: typescript.JsxEmit.React,
        strict: false, // Relajado para Claude Artifacts
        esModuleInterop: true,
        skipLibCheck: true,
        forceConsistentCasingInFileNames: true,
        noEmit: true,
        noLib: true,
        moduleResolution: typescript.ModuleResolutionKind.NodeJs,
        allowSyntheticDefaultImports: true,
        noImplicitAny: false,
      };

      const sourceFile = typescript.createSourceFile(
        'component.tsx',
        code,
        typescript.ScriptTarget.ES2020,
        true,
        typescript.ScriptKind.TSX
      );

      // Crear host TypeScript más completo para resolver tipos
      const host: typescript.CompilerHost = {
        getSourceFile: (fileName) => {
          if (fileName === 'component.tsx') return sourceFile;
          
          // Proporcionar definiciones básicas para módulos comunes
          if (fileName.includes('react/index.d.ts') || fileName === 'react') {
            const reactTypes = `
              declare module 'react' {
                export interface ReactElement<P = any, T extends string | JSXElementConstructor<any> = string | JSXElementConstructor<any>> {
                  type: T;
                  props: P;
                  key: Key | null;
                }
                export type JSXElementConstructor<P> = ((props: P) => ReactElement<any, any> | null) | (new (props: P) => Component<any, any>);
                export type Key = string | number;
                export class Component<P = {}, S = {}> {}
                export function createElement<P>(type: any, props?: P | null, ...children: any[]): ReactElement<P>;
                export const Fragment: any;
                export function useState<S>(initialState: S | (() => S)): [S, (value: S | ((prev: S) => S)) => void];
                export function useEffect(effect: () => void | (() => void), deps?: any[]): void;
                export function useCallback<T extends (...args: any[]) => any>(callback: T, deps: any[]): T;
                export function useMemo<T>(factory: () => T, deps: any[]): T;
                export function useRef<T>(initialValue: T): { current: T };
                export function useContext<T>(context: any): T;
              }
              declare global {
                namespace JSX {
                  interface IntrinsicElements {
                    [elemName: string]: any;
                  }
                  interface Element extends React.ReactElement<any, any> {}
                  interface ElementClass extends React.Component<any> {}
                  interface ElementAttributesProperty { props: {}; }
                  interface ElementChildrenAttribute { children: {}; }
                }
              }
            `;
            return typescript.createSourceFile(fileName, reactTypes, typescript.ScriptTarget.ES2020, true);
          }
          
          if (fileName.includes('lucide-react') || fileName === 'lucide-react') {
            const lucideTypes = `
              declare module 'lucide-react' {
                export interface IconProps {
                  size?: number | string;
                  color?: string;
                  strokeWidth?: number | string;
                  className?: string;
                  style?: any;
                }
                export const Icon: (props: IconProps) => any;
                export const Heart: (props: IconProps) => any;
                export const Star: (props: IconProps) => any;
                export const User: (props: IconProps) => any;
                export const Calendar: (props: IconProps) => any;
                export const Clock: (props: IconProps) => any;
                export const Mail: (props: IconProps) => any;
                export const Phone: (props: IconProps) => any;
                export const MapPin: (props: IconProps) => any;
                export const Settings: (props: IconProps) => any;
                export const Search: (props: IconProps) => any;
                export const Plus: (props: IconProps) => any;
                export const Minus: (props: IconProps) => any;
                export const Edit: (props: IconProps) => any;
                export const Trash: (props: IconProps) => any;
                export const Download: (props: IconProps) => any;
                export const Upload: (props: IconProps) => any;
                export const ArrowLeft: (props: IconProps) => any;
                export const ArrowRight: (props: IconProps) => any;
                export const ArrowUp: (props: IconProps) => any;
                export const ArrowDown: (props: IconProps) => any;
                export const ChevronLeft: (props: IconProps) => any;
                export const ChevronRight: (props: IconProps) => any;
                export const ChevronUp: (props: IconProps) => any;
                export const ChevronDown: (props: IconProps) => any;
                export const X: (props: IconProps) => any;
                export const Check: (props: IconProps) => any;
                export const AlertCircle: (props: IconProps) => any;
                export const Info: (props: IconProps) => any;
                export const HelpCircle: (props: IconProps) => any;
                export const Eye: (props: IconProps) => any;
                export const EyeOff: (props: IconProps) => any;
              }
            `;
            return typescript.createSourceFile(fileName, lucideTypes, typescript.ScriptTarget.ES2020, true);
          }
          
          return undefined;
        },
        writeFile: () => {},
        getCurrentDirectory: () => '',
        getDirectories: () => [],
        fileExists: (fileName) => {
          return fileName === 'component.tsx' || 
                 fileName.includes('react') || 
                 fileName.includes('lucide-react') ||
                 fileName.includes('lib.d.ts');
        },
        readFile: () => '',
        getCanonicalFileName: (fileName) => fileName,
        useCaseSensitiveFileNames: () => true,
        getNewLine: () => '\n',
        getDefaultLibFileName: () => 'lib.es2020.d.ts'
      };

      const program = typescript.createProgram(['component.tsx'], compilerOptions, host);

      const diagnostics = typescript.getPreEmitDiagnostics(program);

      for (const diagnostic of diagnostics) {
        const message = typescript.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
        
        // Filtrar errores que son falsos positivos para Claude Artifacts
        const ignoredErrorPatterns = [
          /Cannot find global type 'Array'/,
          /Cannot find global type 'Object'/,
          /Cannot find global type 'Function'/,
          /Cannot find global type 'String'/,
          /Cannot find global type 'Number'/,
          /Cannot find global type 'Boolean'/,
          /Cannot find global type 'CallableFunction'/,
          /Cannot find global type 'IArguments'/,
          /Cannot find global type 'NewableFunction'/,
          /Cannot find global type 'Promise'/,
          /Cannot find global type 'RegExp'/,
          /Cannot find module 'react'/,
          /Cannot find module 'lucide-react'/,
          /JSX element implicitly has type 'any'/,
          /Parameter '\w+' implicitly has an 'any' type/,
          /Variable '\w+' implicitly has an 'any' type/,
          /Element implicitly has an 'any' type/,
          /File 'lib\.d\.ts' not found/,
          /Cannot find name 'navigator'/,
          /Cannot find name 'Object'/,
          /Cannot find name 'window'/,
          /Cannot find name 'JSON'/,
          /Cannot find name 'console'/,
          /Cannot find name 'alert'/,
          /Cannot find name 'setTimeout'/,
          /Cannot find name 'document'/,
          /An async function or method must return a 'Promise'/,
          /Do you need to change your target library/,
          /Try changing the 'lib' compiler option/,
          /Did you mean to set the 'moduleResolution' option/
        ];
        
        const isIgnoredError = ignoredErrorPatterns.some(pattern => pattern.test(message));
        
        if (diagnostic.category === typescript.DiagnosticCategory.Error && !isIgnoredError) {
          result.errors.push(`Error de TypeScript: ${message}`);
        } else if (diagnostic.category === typescript.DiagnosticCategory.Warning && !isIgnoredError) {
          result.warnings.push(`Advertencia de TypeScript: ${message}`);
        }
      }

    } catch (error) {
      result.errors.push(`Error de compilación TypeScript: ${error.message}`);
    }
  }

  private validateReactComponent(code: string, result: TsxValidationResult): void {
    // Verificar que tiene export default
    if (!code.includes('export default')) {
      result.errors.push('El componente debe tener un export default');
      return;
    }

    // Verificar que es una función o clase React
    const functionComponentPattern = /export\s+default\s+function\s+\w+/;
    const arrowComponentPattern = /export\s+default\s+\(\s*\w*\s*\)\s*=>/;
    const constComponentPattern = /const\s+\w+\s*=\s*\([^)]*\)\s*=>/;
    const classComponentPattern = /export\s+default\s+class\s+\w+\s+extends/;

    const hasValidComponent = functionComponentPattern.test(code) ||
                            arrowComponentPattern.test(code) ||
                            (constComponentPattern.test(code) && code.includes('export default')) ||
                            classComponentPattern.test(code);

    if (!hasValidComponent) {
      result.errors.push('No se detectó un componente React válido');
    }

    // Verificar que retorna JSX
    if (!code.includes('return') && !code.includes('=>')) {
      result.warnings.push('El componente podría no retornar JSX');
    }

    // Extraer nombre del componente exportado
    const exportMatch = code.match(/export\s+default\s+(?:function\s+)?(\w+)/);
    if (exportMatch) {
      result.exportedComponent = exportMatch[1];
    }
  }

  private analyzeImports(code: string, result: TsxValidationResult): void {
    const importPattern = /import\s+(?:{[^}]+}|\w+|.*?)\s+from\s+['"]([^'"]+)['"]/g;
    let match;

    // Modo permisivo para Claude Artifacts
    const isClaudeArtifactLike = code.includes('import React');

    while ((match = importPattern.exec(code)) !== null) {
      const importPath = match[1];
      
      if (importPath.startsWith('./') || importPath.startsWith('../')) {
        result.warnings.push(`Import relativo detectado: ${importPath}`);
      } else if (isClaudeArtifactLike) {
        // Para Claude Artifacts, permitir todos los imports comunes
        const allowedForClaudeArtifacts = [
          'react', 'react-dom', 'lucide-react', '@ant-design/icons', 'antd',
          'framer-motion', 'recharts', '@ant-design/plots', 'dayjs', 'lodash',
          'classnames', 'clsx', 'styled-components', '@emotion/react',
          '@emotion/styled', 'react-router-dom', 'axios'
        ];
        
        if (allowedForClaudeArtifacts.includes(importPath)) {
          result.dependencies.push(importPath);
        } else {
          // Solo warning para imports no reconocidos en Claude Artifacts
          result.warnings.push(`Import no reconocido (Claude Artifacts): ${importPath}`);
        }
      } else if (!this.ALLOWED_IMPORTS.includes(importPath)) {
        result.securityIssues.push(`Import no permitido: ${importPath}`);
      } else {
        result.dependencies.push(importPath);
      }
    }
  }

  private checkCodeSize(code: string, result: TsxValidationResult): void {
    const maxSize = 50 * 1024; // 50KB
    if (code.length > maxSize) {
      result.errors.push(`El código es demasiado grande: ${code.length} bytes (máximo: ${maxSize} bytes)`);
    }

    const lineCount = code.split('\n').length;
    if (lineCount > 500) {
      result.warnings.push(`Muchas líneas de código: ${lineCount} (recomendado: <500)`);
    }
  }

  private compileToJs(tsxCode: string): string {
    let processedCode = tsxCode;
    processedCode = processedCode.replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*/g, '');

    let componentName: string;
    const namedDefault = processedCode.match(/export\s+default\s+(?:function|class)\s+(\w+)/);
    const referencedDefault = processedCode.match(/export\s+default\s+(\w+)\s*;?\s*$/);

    if (namedDefault) {
      componentName = namedDefault[1];
      processedCode = processedCode.replace(/export\s+default\s+(?=(?:function|class)\s+)/, '');
    } else if (referencedDefault) {
      componentName = referencedDefault[1];
      processedCode = processedCode.replace(/export\s+default\s+\w+\s*;?\s*$/, '');
    } else {
      componentName = 'DefaultComponent';
      processedCode = processedCode.replace(/export\s+default\s+/, 'const DefaultComponent = ');
    }

    const wrappedCode = `
      ${processedCode}
      const __Component = ${componentName};
      if (typeof __Component !== 'function') {
        throw new Error('El export default no es un componente ejecutable');
      }
      return __Component(props);
    `;

    return typescript.transpile(wrappedCode, {
      target: typescript.ScriptTarget.ES2020,
      module: typescript.ModuleKind.None,
      jsx: typescript.JsxEmit.React,
      esModuleInterop: false,
      removeComments: true,
      noImplicitUseStrict: true,
    });
  }

  private createMockReact() {
    // State storage for React hooks simulation
    const stateStorage = new Map();
    let stateId = 0;
    
    const mockReact = {
      createElement: (...args) => ({ 
        type: args[0], 
        props: args[1] || {}, 
        children: args.slice(2) 
      }),
      Fragment: 'React.Fragment',
      useState: (initial) => {
        const currentStateId = stateId++;
        if (!stateStorage.has(currentStateId)) {
          stateStorage.set(currentStateId, initial);
        }
        
        const currentValue = stateStorage.get(currentStateId);
        const setter = (newValue) => {
          const actualValue = typeof newValue === 'function' ? newValue(stateStorage.get(currentStateId)) : newValue;
          stateStorage.set(currentStateId, actualValue);
        };
        return [currentValue, setter];
      },
      useEffect: (effect, deps) => {
        if (typeof effect === 'function') {
          try {
            const cleanup = effect();
            if (typeof cleanup === 'function') {
            }
          } catch (error) {
          }
        }
      },
      useCallback: (fn, deps) => {
        return fn;
      },
      useMemo: (fn, deps) => {
        return typeof fn === 'function' ? fn() : fn;
      },
      useRef: (initialValue) => {
        return { current: initialValue };
      },
      useContext: (context) => {
        return {};
      },
      Component: class MockComponent {},
      PureComponent: class MockPureComponent {}
    };
    
    // GEMINI IMPROVEMENT: Bind createElement and add additional React properties
    mockReact.createElement = mockReact.createElement.bind(mockReact);
    
    // Add additional properties that might be expected by compiled code
    (mockReact as any).memo = (component: any) => component;
    (mockReact as any).forwardRef = (fn: any) => fn;
    (mockReact as any).lazy = (fn: any) => fn;
    (mockReact as any).Suspense = 'React.Suspense';
    
    return mockReact;
  }

  /**
   * Auto-fixer para limpiar código TSX problemático antes de la ejecución
   * Versión backend simplificada que elimina las declaraciones que causan "Cannot access 'Object' before initialization"
   */
  private autoFixTsxCode(sourceCode: string): string {
    let fixedCode = sourceCode;
    const appliedFixes: string[] = [];

    // 1. Eliminar declaraciones problemáticas de Object
    const objectDeclarationPattern = /^.*\b(const|let|var|interface)\s+Object\b.*$/gm;
    if (objectDeclarationPattern.test(fixedCode)) {
      fixedCode = fixedCode.replace(objectDeclarationPattern, '// Removed problematic Object declaration');
      appliedFixes.push('Removed Object declarations');
    }

    // 2. Eliminar declaraciones de tipos globales problemáticas
    const globalTypePattern = /^.*\b(interface|type)\s+(Boolean|Number|String|Function|Array|Promise)\s*\{.*$/gm;
    if (globalTypePattern.test(fixedCode)) {
      fixedCode = fixedCode.replace(globalTypePattern, '// Removed problematic global type declaration');
      appliedFixes.push('Removed global type declarations');
    }

    // 3. Eliminar bloques declare global problemáticos
    const declareGlobalPattern = /declare\s+global\s*\{[\s\S]*?\}/gm;
    if (declareGlobalPattern.test(fixedCode)) {
      fixedCode = fixedCode.replace(declareGlobalPattern, '// Removed declare global block');
      appliedFixes.push('Removed declare global blocks');
    }

    // 4. NOTE: TypeScript will handle ES6 to CommonJS conversion automatically
    // No manual export conversion needed since we're using typescript.ModuleKind.CommonJS
    if (fixedCode.includes('export default')) {
      appliedFixes.push('TypeScript will handle export conversion to CommonJS');
    }

    // 5. NOTE: Dangerous pattern removal disabled - TypeScript handles security through compilation
    // Patterns like setTimeout/setInterval removal were corrupting valid compiled JavaScript
    // The sandbox environment already limits these functions appropriately
    appliedFixes.push('Dangerous pattern removal disabled for code integrity');

    if (appliedFixes.length > 0) {
    }

    return fixedCode;
  }
}
