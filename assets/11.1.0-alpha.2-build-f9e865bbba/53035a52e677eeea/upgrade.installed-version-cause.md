Finding: the upgrade command resolves to 10.6.0, not 11.1.0-alpha.2.

- Command: npx --yes --allow-remote=all https://pkg.pr.new/storybook@f9e865bbbaeadec2b9424fd816043e2c9bda7de6 upgrade --yes
- The npx-run CLI is storybook 11.1.0-alpha.2 (checked in the npx cache package.json).
- Its help text reads "Upgrade your Storybook packages to v10.6.0".
- upgrade.log reads "Upgrading from 10.6.0 to 10.6.0" and rewrites the Storybook packages to exact 10.6.0 pins (for example "@storybook/react-vite": "10.6.0").
- Installed version after the upgrade: 10.6.0.
- Suspected cause: the upgrade target of the alpha CLI is the hardcoded 10.6.0 release rather than its own version. Not confirmed from source.
- Workaround tried: point the Storybook-owned packages the upgrade bumped at the pkg.pr.new address of the target build (see unblock.md).
