let sessionHasError = false;
let isFirstWalletSession: boolean | null = null;
let reviewAttemptedThisSession = false;
let reviewCheckInFlight = false;
let reviewCheckQueued = false;

const errorListeners = new Set<() => void>();

export const hasSessionError = () => sessionHasError;

export const markSessionError = () => {
  if (sessionHasError) {
    return;
  }

  sessionHasError = true;
  errorListeners.forEach(listener => listener());
};

export const subscribeSessionError = (listener: () => void) => {
  errorListeners.add(listener);

  return () => {
    errorListeners.delete(listener);
  };
};

export const noteWalletOpen = (openCountBeforeIncrement: number) => {
  if (isFirstWalletSession === null) {
    isFirstWalletSession = openCountBeforeIncrement === 0;
  }
};

/** Treat an unnoted process as the first session so a prompt cannot fire before Wallet records the open. */
export const getIsFirstWalletSession = () => isFirstWalletSession !== false;

export const hasReviewBeenAttemptedThisSession = () => reviewAttemptedThisSession;

export const markReviewAttempted = () => {
  reviewAttemptedThisSession = true;
};

export const beginReviewCheck = () => {
  if (reviewAttemptedThisSession) {
    return false;
  }

  if (reviewCheckInFlight) {
    reviewCheckQueued = true;

    return false;
  }

  reviewCheckInFlight = true;

  return true;
};

/** Returns true when a check arrived while one was already running and should be repeated. */
export const finishReviewCheck = () => {
  reviewCheckInFlight = false;

  if (reviewCheckQueued && !reviewAttemptedThisSession) {
    reviewCheckQueued = false;

    return true;
  }

  reviewCheckQueued = false;

  return false;
};
