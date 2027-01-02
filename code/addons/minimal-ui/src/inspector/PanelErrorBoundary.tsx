import type { ErrorInfo, ReactNode } from 'react';
import React, { Component } from 'react';

import { logger } from 'storybook/internal/client-logger';
import { EmptyTabContent } from 'storybook/internal/components';

interface PanelErrorBoundaryProps {
  children: ReactNode;
  panelId: string;
}

export class PanelErrorBoundary extends Component<PanelErrorBoundaryProps, { hasError: boolean }> {
  constructor(props: PanelErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    logger.error(`Error rendering addon panel "${this.props.panelId}"`);
    logger.error(error);
    logger.error(info.componentStack);
  }

  render() {
    return this.state.hasError ? (
      <EmptyTabContent
        title="This addon has errors"
        description="Check your browser logs and addon code to pinpoint what went wrong."
      />
    ) : (
      this.props.children
    );
  }
}
