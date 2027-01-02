import type { ErrorInfo, ReactNode } from 'react';
import { Component } from 'react';

import { logger } from 'storybook/internal/client-logger';

interface AddonErrorBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
  /** Names the failing part of the addon in the browser console. */
  name: string;
}

export class AddonErrorBoundary extends Component<AddonErrorBoundaryProps, { hasError: boolean }> {
  constructor(props: AddonErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    logger.error(`Error rendering ${this.props.name}`);
    logger.error(error);
    logger.error(info.componentStack);
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}
