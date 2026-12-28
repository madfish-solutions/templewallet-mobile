import { DEFAULT_IN_APP_REVIEW_CONFIG } from './in-app-review-config';
import { InAppReviewConfig } from './in-app-review.types';

let config = DEFAULT_IN_APP_REVIEW_CONFIG;
let ready = false;
let fetchError: unknown;

const listeners = new Set<() => void>();

export const getInAppReviewConfig = () => config;

export const inAppReviewConfigFetchError = () => fetchError;

export const setInAppReviewConfigFetchError = (error: unknown) => {
  fetchError = error;
};

export const isInAppReviewConfigReady = () => ready;

export const setInAppReviewConfig = (next: InAppReviewConfig, isReady: boolean) => {
  config = next;
  ready = isReady;
  listeners.forEach(listener => listener());
};

export const subscribeInAppReviewConfig = (listener: () => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};
