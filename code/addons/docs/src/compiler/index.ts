import { compile as mdxCompile, compileSync as mdxCompileSync } from '@mdx-js/mdx';

import rehypeRaw from 'rehype-raw';

import type { CompileOptions, MdxCompileOptions } from './types.ts';

export type { CompileOptions, MdxCompileOptions };

export const compile = async (input: string, compilerOptions: CompileOptions = {}) => {
  const options = getCompilerOptions(compilerOptions);

  const mdxResult = await mdxCompile(input, options);

  return mdxResult.toString();
};

export const compileSync = (input: string, compilerOptions: CompileOptions = {}) => {
  const options = getCompilerOptions(compilerOptions);

  const mdxResult = mdxCompileSync(input, options);

  return mdxResult.toString();
};

function getCompilerOptions({
  filepath,
  mdxCompileOptions = {},
}: CompileOptions): MdxCompileOptions {
  const isMarkdown = !!filepath && /\.md$/i.test(filepath);
  return {
    providerImportSource: '@mdx-js/react',
    ...mdxCompileOptions,
    ...(isMarkdown && { format: 'md' }),
    rehypePlugins: [
      ...(isMarkdown ? [rehypeRaw] : []),
      ...(mdxCompileOptions?.rehypePlugins ?? []),
    ],
  };
}
