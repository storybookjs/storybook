import {
  extractFrameworkPackageName,
  frameworkPackages,
  frameworkToRenderer,
  getFrameworkName,
} from 'storybook/internal/common';
import { type Options, type SecurityConfig, SupportedBuilder } from 'storybook/internal/types';

export const buildFrameworkGlobalsFromOptions = async (options: Options) => {
  const globals: Record<string, any> = {};

  const { builder: builderConfig, channelOptions } = await options.presets.apply('core');
  if (options.configType === 'DEVELOPMENT') {
    // Manager only needs the token and the channel path.
    globals.CHANNEL_OPTIONS = {
      wsToken: channelOptions?.wsToken,
      ...(channelOptions?.wsPath ? { wsPath: channelOptions.wsPath } : {}),
    };
  }
  if (
    options.configType === 'DEVELOPMENT' &&
    options.features?.experimental_federation &&
    (await options.presets.apply('projects'))?.length
  ) {
    globals.STORYBOOK_OVERRIDE_NAMES = Object.keys(
      (await options.presets.apply('overrides')) ?? {}
    );
    globals.STORYBOOK_PROJECTS_URL = './__federation/projects.json';
    globals.STORYBOOK_SHARED_GLOBALS = (await options.presets.apply('sharedGlobals')) ?? [];
  }
  if (options.workspaceOnly) {
    globals.STORYBOOK_WORKSPACE_ONLY = true;
  } else {
    const builderName = typeof builderConfig === 'string' ? builderConfig : builderConfig?.name;
    const builder = Object.values(SupportedBuilder).find((builder) =>
      builderName?.includes(builder)
    );

    const frameworkName = await getFrameworkName(options);
    const frameworkPackageName = extractFrameworkPackageName(frameworkName);
    const framework = frameworkPackages[frameworkPackageName];

    globals.STORYBOOK_BUILDER = builder;
    globals.STORYBOOK_FRAMEWORK = framework;
    globals.STORYBOOK_RENDERER = frameworkToRenderer[framework];
  }
  globals.STORYBOOK_NETWORK_ADDRESS = options.host ? options.networkAddress : undefined;

  const security = await options.presets.apply<SecurityConfig | undefined>('security');
  if (security?.insecureIframeMessaging) {
    globals.INSECURE_IFRAME_MESSAGING = true;
  }

  return globals;
};
