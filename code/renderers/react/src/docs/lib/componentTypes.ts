import type { ComponentType, MemoExoticComponent } from 'react';

export const isMemo = (component: any): component is MemoExoticComponent<ComponentType<any>> =>
  component.$$typeof === Symbol.for('react.memo');
export const isForwardRef = (component: any) =>
  component.$$typeof === Symbol.for('react.forward_ref');
