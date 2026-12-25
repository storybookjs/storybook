```js filename=".storybook/main.mjs" renderer="common" language="js"
export default {
  previewHead: (head) => (`
    ${head}
    <style>
      #main {
        background-color: yellow;
      }
    </style>
  `);
};
```
