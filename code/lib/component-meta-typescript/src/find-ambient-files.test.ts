import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { dirname, join } from 'pathe';
import ts from 'typescript';

import { findAmbientFiles } from './find-ambient-files.ts';

const projectDir = fileURLToPath(new URL('./__testfixtures__/ambient-project', import.meta.url));
const file = (name: string) => join(projectDir, name);

function parseProject(): ts.ParsedCommandLine {
  const tsconfig = file('tsconfig.json');
  const { config } = ts.readConfigFile(tsconfig, ts.sys.readFile);
  return ts.parseJsonConfigFileContent(config, ts.sys, dirname(tsconfig));
}

/** The props of `Button` as the checker of the given program sees them. */
function buttonProps(program: ts.Program): string[] {
  const checker = program.getTypeChecker();
  const button = program.getSourceFile(file('Button.ts'))!;
  const symbol = checker.getExportsOfModule(checker.getSymbolAtLocation(button)!)[0];
  const [signature] = checker.getTypeOfSymbol(symbol).getCallSignatures();
  const propsType = checker.getTypeOfSymbol(signature.parameters[0]);
  return checker
    .getPropertiesOfType(propsType)
    .map((prop) => `${prop.name}: ${checker.typeToString(checker.getTypeOfSymbol(prop))}`);
}

describe('findAmbientFiles', () => {
  it('lists the augmentations, global scripts and UMD globals, in program order', () => {
    const commandLine = parseProject();
    const ambientFiles = findAmbientFiles(ts, commandLine, projectDir);

    expect([...(ambientFiles ?? [])].sort()).toEqual(
      [file('chart.d.ts'), file('theme.ts'), file('types/size.d.ts'), file('window.ts')].sort()
    );
    const program = ts.createProgram(commandLine.fileNames, commandLine.options);
    expect(ambientFiles).toEqual(
      program
        .getSourceFiles()
        .map((sourceFile) => sourceFile.fileName)
        .filter((fileName) => ambientFiles?.includes(fileName))
    );
  });

  it('gives a requested file the types the whole program gives it', () => {
    const commandLine = parseProject();
    const ambientFiles = findAmbientFiles(ts, commandLine, projectDir)!;

    const whole = ts.createProgram(commandLine.fileNames, commandLine.options);
    const onDemand = ts.createProgram([...ambientFiles, file('Button.ts')], commandLine.options);
    const alone = ts.createProgram([file('Button.ts')], commandLine.options);

    expect(buttonProps(whole)).toEqual([
      'label: string',
      'variant: "primary" | "secondary" | undefined',
      'size: Size | undefined',
      'chart: Options | undefined',
    ]);
    expect(buttonProps(onDemand)).toEqual(buttonProps(whole));
    expect(onDemand.getSourceFile(file('plain.ts'))).toBeUndefined();
    // Without the ambient files, the augmentation and the global types are lost.
    expect(buttonProps(alone)).not.toEqual(buttonProps(whole));
  });

  it('keeps the whole program when the walk could load other files than the program', () => {
    const commandLine = parseProject();
    const nodeNext = {
      ...commandLine,
      options: {
        ...commandLine.options,
        module: ts.ModuleKind.NodeNext,
        moduleResolution: ts.ModuleResolutionKind.NodeNext,
      },
    };
    const withReferences = { ...commandLine, projectReferences: [{ path: file('other') }] };

    expect(findAmbientFiles(ts, nodeNext, projectDir)).toBeUndefined();
    expect(findAmbientFiles(ts, withReferences, projectDir)).toBeUndefined();
    expect(
      findAmbientFiles(
        ts,
        { ...commandLine, options: { ...commandLine.options, noResolve: true } },
        projectDir
      )
    ).toBeUndefined();
  });
});
