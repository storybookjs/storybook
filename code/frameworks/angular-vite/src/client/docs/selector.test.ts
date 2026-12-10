// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';

import { codeLanguage } from 'storybook/internal/code-element';

import { codeDialect } from './code-dialect.ts';
import { headOf, matchesSelector, openingOf } from './selector.ts';

const angular = await codeLanguage(codeDialect);
const element = (tag: string) => angular.firstElement(tag)!;

describe('an element that matches a selector', () => {
  it.each([
    ['<sb-tabs />', 'sb-tabs'],
    ['<button sbButton></button>', 'button[sbButton]'],
    ['<a sbButton></a>', 'button[sbButton], a[sbButton]'],
    ['<span sbTooltip="Hi"></span>', '[sbTooltip]'],
    ['<span [sbTooltip]="text"></span>', '[sbTooltip]'],
    ['<span (sbTooltip)="said()"></span>', '[sbTooltip]'],
    ['<input type="checkbox" />', 'input[type=checkbox]'],
    ['<input type="checkbox" />', `input[type="checkbox"]`],
    ['<p class="note big"></p>', 'p.note'],
    ['<button sbButton></button>', 'button[sbButton]:not([disabled])'],
    ['<p id="intro"></p>', 'p#intro'],
    ['<p class="note"></p>', 'p[class]'],
    ['<p class="Note"></p>', 'p.note'],
    ['<input type="Checkbox" />', 'input[type=checkbox]'],
    ['<p class="note"></p>', 'p.Note'],
    ['<input type="checkbox" />', 'input[type=CHECKBOX]'],
    ['<p id="intro"></p>', 'p#Intro'],
    ['<use xlink:href="#a" />', 'use[href]'],
    ['<h2 level="-2"></h2>', 'h2[level=-2]'],
    ['<span -x sbTooltip></span>', '[sbTooltip]'],
  ])('%s matches %s', (tag, selector) => {
    expect(matchesSelector(element(tag), selector)).toBe(true);
  });

  it.each([
    ['<sb-tab />', 'sb-tabs'],
    ['<button></button>', 'button[sbButton]'],
    ['<a sbButton></a>', 'button[sbButton]'],
    ['<input type="radio" />', 'input[type=checkbox]'],
    ['<p class="notes"></p>', 'p.note'],
    ['<button sbButton disabled></button>', 'button[sbButton]:not([disabled])'],
    ['<span #sbTooltip></span>', '[sbTooltip]'],
    ['<span *sbTooltip="on"></span>', '[sbTooltip]'],
    ['<span [class.sbTooltip]="on"></span>', '[sbTooltip]'],
    ['<span>sbTooltip</span>', '[children]'],
    ['<p></p>', 'p[class]'],
    ['<p></p>', '#intro'],
    ['<p i18n></p>', '[i18n]'],
    ['<p class="note big"></p>', 'p[class=note]'],
  ])('%s does not match %s', (tag, selector) => {
    expect(matchesSelector(element(tag), selector)).toBe(false);
  });

  it('is none for the empty selector of a component without docs', () => {
    const button = element('<button hlmBtn>Go</button>');
    expect(matchesSelector(button, '')).toBe(false);
    expect(angular.component(button, [''])).toBeUndefined();
    expect(angular.head(button, '')).toBe('button');
  });

  it('is the first element of the code that draws a component', () => {
    const code = '<div>\n  <button>Back</button>\n  <button sbButton>Save</button>\n</div>';
    expect(angular.firstElement(code, 'button[sbButton]')?.at).toBe(code.indexOf('<button sb'));
  });
});

describe('what a tag opens with to match a selector', () => {
  it.each([
    ['sb-tabs', 'sb-tabs'],
    ['button[sbButton]', 'button sbButton'],
    ['[sbTooltip], a[sbLink]', 'a sbLink'],
    ['input[type=checkbox].big', 'input type="checkbox" class="big"'],
    ['sb-card:not(.flat)', 'sb-card'],
    ['input[type=Checkbox].Big', 'input type="Checkbox" class="Big"'],
    ['[sbTooltip]', undefined],
  ])('%s opens with %s', (selector, opening) => {
    expect(openingOf(selector)).toBe(opening);
  });
});

describe('how a head names an element that matches a selector', () => {
  it.each([
    ['<sb-tabs active="1" />', 'sb-tabs', 'sb-tabs'],
    ['<button hlmBtn variant="outline">Go</button>', 'button[hlmBtn], a[hlmBtn]', 'button[hlmBtn]'],
    ['<a hlmBtn href="/">Go</a>', 'button[hlmBtn], a[hlmBtn]', 'a[hlmBtn]'],
    ['<span hlmTooltip="Hi">Go</span>', '[hlmTooltip]', 'span[hlmTooltip]'],
    [
      '<input type="checkbox" class="big wide" />',
      'input[type=checkbox].big',
      'input[type=checkbox].big',
    ],
    [
      '<input type="checkbox" class="big" />',
      'input[type=Checkbox].Big',
      'input[type=Checkbox].Big',
    ],
    ['<button>Go</button>', 'button[hlmBtn]', undefined],
  ])('%s matched by %s is %s', (tag, selector, head) => {
    expect(headOf(element(tag), selector)).toBe(head);
  });

  it('is the tag where the language has no component for the element', () => {
    expect(angular.head(element('<button hlmBtn>Go</button>'), undefined)).toBe('button');
    expect(angular.head(element('<button hlmBtn>Go</button>'), 'button[hlmBtn]')).toBe(
      'button[hlmBtn]'
    );
  });
});
