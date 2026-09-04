import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function testTSXCompilation() {
  // Read the SimpleCounter component
  const componentPath = path.join(__dirname, 'src/components/SimpleCounter.tsx');
  const componentContent = fs.readFileSync(componentPath, 'utf8');

  console.log('=== SIMPLE COUNTER TSX CONTENT ===');
  console.log(componentContent);

  // Attempt to use the TypeScript compiler API
  try {
    const ts = await import('typescript');
  
  const compilerOptions = {
    target: ts.ScriptTarget.ES2020,
    module: ts.ModuleKind.ESNext,
    jsx: ts.JsxEmit.ReactJSX,
    strict: false,
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
    moduleResolution: ts.ModuleResolutionKind.Bundler
  };

  // Compile the TypeScript
  const result = ts.transpileModule(componentContent, {
    compilerOptions
  });

  console.log('\n=== COMPILED JAVASCRIPT ===');
  console.log(result.outputText);
  
  if (result.diagnostics && result.diagnostics.length > 0) {
    console.log('\n=== COMPILATION DIAGNOSTICS ===');
    result.diagnostics.forEach(diagnostic => {
      console.log(`Error ${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\\n')}`);
    });
  }

} catch (error) {
  console.log('\n=== ERROR DURING COMPILATION ===');
  console.log('Could not load TypeScript compiler:', error.message);
  
  // Try a simple regex transformation to show what the component would look like
  console.log('\n=== MANUAL JSX TRANSFORMATION (approximate) ===');
    const jsTransform = componentContent
      .replace(/import { useState } from 'react';/, "const { useState } = require('react');")
      .replace(/<div>/g, 'React.createElement("div", null, ')
      .replace(/<\/div>/g, ')')
      .replace(/<h1>([^<]+)<\/h1>/g, 'React.createElement("h1", null, "$1")')
      .replace(/<button onClick={([^}]+)}>([^<]+)<\/button>/g, 'React.createElement("button", { onClick: $1 }, "$2")');
    
    console.log(jsTransform);
  }

  // Test useState specifically
  console.log('\n=== USESTATE ANALYSIS ===');
  const hasUseState = componentContent.includes('useState');
  const hasSetCount = componentContent.includes('setCount');
  const hasCountState = componentContent.includes('[count, setCount]');

  console.log('- Component imports useState:', hasUseState);
  console.log('- Component uses setCount function:', hasSetCount);
  console.log('- Component has proper useState destructuring:', hasCountState);

  console.log('\n=== TEST COMPLETE ===');
}

testTSXCompilation().catch(console.error);