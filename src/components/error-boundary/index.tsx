import * as Sentry from '@sentry/react-native';
import React, { Component, PropsWithChildren, ErrorInfo, FC } from 'react';
import { StyleProp, ViewStyle } from 'react-native';

import { globalNavigationRef } from 'src/navigator/global-nav-ref';
import { store } from 'src/store';
import { sendErrorAnalyticsEvent } from 'src/utils/analytics/analytics.util';

import { ErrorBoundaryContent } from './content';
import { BoundaryError, DeadEndBoundaryError } from './errors';

export { DeadEndBoundaryError } from './errors';

type Props = PropsWithChildren<{
  Fallback?: FC<object>;
  style?: StyleProp<ViewStyle>;
  whileMessage?: string;
}>;

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error: error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    Sentry.captureException(error);
    const { settings, abTesting, wallet } = store.getState();
    if (settings?.isAnalyticsEnabled && wallet?.accounts.length > 0) {
      sendErrorAnalyticsEvent(
        'GenericRenderError',
        error,
        [],
        { userId: settings.userId, ABTestingCategory: abTesting.groupName },
        {
          componentStack: errorInfo.componentStack,
          isCrashScreen: !this.props.Fallback,
          isDeadEnd: error instanceof DeadEndBoundaryError,
          screen: globalNavigationRef.current?.getCurrentRoute()?.name
        }
      );
    }
    console.error(error.message, errorInfo.componentStack);
  }

  tryAgainIfNecessary = () => {
    if (this.state.error) {
      this.tryAgain();
    }
  };

  tryAgain = () => {
    const { error } = this.state;
    if (error instanceof BoundaryError) {
      error.beforeTryAgain();
    }
    this.setState({ error: null });
  };

  render() {
    const { style, children, Fallback, whileMessage } = this.props;
    const { error } = this.state;

    if (error) {
      return Fallback ? (
        <Fallback />
      ) : (
        <ErrorBoundaryContent error={error} whileMessage={whileMessage} onTryAgainClick={this.tryAgain} style={style} />
      );
    }

    return children;
  }
}
