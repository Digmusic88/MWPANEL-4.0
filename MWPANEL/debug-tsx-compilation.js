// Debug script to see what TypeScript compilation generates
const typescript = require('typescript');

const simpleComponentCode = `
import React from 'react';

const SimpleComponent = () => {
  return <div>Hello World</div>;
};

export default SimpleComponent;
`;

console.log('🔧 [Debug] Original TSX code:');
console.log('='.repeat(50));
console.log(simpleComponentCode);
console.log('='.repeat(50));

console.log('\n🔄 [Debug] TypeScript compilation with CommonJS:');
const jsCodeCommonJS = typescript.transpile(simpleComponentCode, {
  target: typescript.ScriptTarget.ES2020,
  module: typescript.ModuleKind.CommonJS,
  jsx: typescript.JsxEmit.React,
  esModuleInterop: true,
  removeComments: false
});

console.log('='.repeat(50));
console.log(jsCodeCommonJS);
console.log('='.repeat(50));

console.log('\n🔄 [Debug] TypeScript compilation with None:');
const jsCodeNone = typescript.transpile(simpleComponentCode, {
  target: typescript.ScriptTarget.ES2020,
  module: typescript.ModuleKind.None,
  jsx: typescript.JsxEmit.React,
  esModuleInterop: true,
  removeComments: false
});

console.log('='.repeat(50));
console.log(jsCodeNone);
console.log('='.repeat(50));

console.log('\n🔄 [Debug] TypeScript compilation with ES2015:');
const jsCodeES2015 = typescript.transpile(simpleComponentCode, {
  target: typescript.ScriptTarget.ES2020,
  module: typescript.ModuleKind.ES2015,
  jsx: typescript.JsxEmit.React,
  esModuleInterop: true,
  removeComments: false
});

console.log('='.repeat(50));
console.log(jsCodeES2015);
console.log('='.repeat(50));