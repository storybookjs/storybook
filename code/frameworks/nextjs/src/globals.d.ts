declare module 'next/dist/compiled';
declare module 'next/dist/compiled/babel/plugin-transform-modules-commonjs';
declare module 'next/dist/compiled/babel/plugin-syntax-jsx';
declare module 'next/dist/compiled/loader-utils3/index.js';

// Removed in Next.js 16; the preset only loads `config/preview` on Next.js 15.
declare module 'next/config' {
  export function setConfig(configValue: unknown): void;
}
