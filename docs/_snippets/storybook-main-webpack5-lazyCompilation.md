```js filename=".storybook/main.mjs" renderer="common" language="js"
export default {
  core: {
    builder: {
      name: 'webpack5',
      options: {
        lazyCompilation: true,
      },
    },
  },
};
```
