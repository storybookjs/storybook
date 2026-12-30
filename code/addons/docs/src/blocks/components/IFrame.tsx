import React, { Component } from 'react';

interface IFrameProps {
  id: string;
  key?: string;
  title: string;
  src: string;
  allowFullScreen: boolean;
  scale: number;
  style?: any;
}

const ZOOM_STYLE_PROPERTIES = ['width', 'height', 'transform', 'transform-origin'] as const;

type ZoomStyleProperty = (typeof ZOOM_STYLE_PROPERTIES)[number];

type SavedStyleProperty = {
  value: string;
  priority: string;
};

type SavedBodyStyle = {
  body: HTMLBodyElement;
  properties: Record<ZoomStyleProperty, SavedStyleProperty>;
};

export class IFrame extends Component<IFrameProps> {
  iframe: HTMLIFrameElement | null = null;

  private originalBodyStyle: SavedBodyStyle | null = null;

  setIframeRef = (iframe: HTMLIFrameElement | null) => {
    this.iframe = iframe;
  };

  applyScale(scale = this.props.scale) {
    const body = this.iframe?.contentDocument?.body as HTMLBodyElement | null;
    if (!body) {
      return;
    }

    // A navigation replaces the iframe document. Never restore styles captured
    // from the previous document onto the newly loaded story.
    if (this.originalBodyStyle?.body !== body) {
      this.originalBodyStyle = null;
    }

    if (scale === 1) {
      // Restore author-defined inline styles after zoom, including !important
      // priorities. Never leave a scale(1) transform behind: it changes the
      // containing block for fixed-position descendants.
      if (this.originalBodyStyle) {
        for (const property of ZOOM_STYLE_PROPERTIES) {
          const { value, priority } = this.originalBodyStyle.properties[property];
          if (value) {
            body.style.setProperty(property, value, priority);
          } else {
            body.style.removeProperty(property);
          }
        }
        this.originalBodyStyle = null;
      }
      return;
    }

    if (!this.originalBodyStyle) {
      this.originalBodyStyle = {
        body,
        properties: Object.fromEntries(
          ZOOM_STYLE_PROPERTIES.map((property) => [
            property,
            {
              value: body.style.getPropertyValue(property),
              priority: body.style.getPropertyPriority(property),
            },
          ])
        ) as Record<ZoomStyleProperty, SavedStyleProperty>,
      };
    }

    body.style.setProperty('width', `${scale * 100}%`);
    body.style.setProperty('height', `${scale * 100}%`);
    body.style.setProperty('transform', `scale(${1 / scale})`);
    body.style.setProperty('transform-origin', 'top left');
  }

  onLoad = (event: React.SyntheticEvent<HTMLIFrameElement>) => {
    this.iframe = event.currentTarget;
    this.applyScale();
  };

  shouldComponentUpdate(nextProps: IFrameProps) {
    const { scale } = nextProps;
    const shouldUpdate =
      nextProps.id !== this.props.id ||
      nextProps.title !== this.props.title ||
      nextProps.src !== this.props.src ||
      nextProps.allowFullScreen !== this.props.allowFullScreen;

    // oxlint-disable-next-line react-classic/destructuring-assignment
    if (scale !== this.props.scale) {
      this.applyScale(scale);
    }

    return shouldUpdate;
  }

  render() {
    const { id, title, src, allowFullScreen, scale, ...rest } = this.props;
    return (
      <iframe
        id={id}
        ref={this.setIframeRef}
        title={title}
        src={src}
        {...(allowFullScreen ? { allow: 'fullscreen' } : {})}
        loading="lazy"
        onLoad={this.onLoad}
        {...rest}
      />
    );
  }
}
