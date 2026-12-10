import { isDefined } from './is-defined';

// RN's AbortController ignores abort reasons.
const abortWithReason = (controller: AbortController, reason: unknown) => {
  if (!('reason' in controller.signal)) {
    Object.defineProperty(controller.signal, 'reason', { value: reason });
  }
  controller.abort(reason);
};

// RN's AbortSignal does not reference its controller, so a combined signal in use keeps it alive here.
const combinedControllers = new WeakMap<AbortSignal, AbortController>();
const combinedBySource = new WeakMap<AbortSignal, Set<WeakRef<AbortController>>>();

const getCombined = (source: AbortSignal) => {
  const known = combinedBySource.get(source);

  if (isDefined(known)) {
    return known;
  }

  const combined = new Set<WeakRef<AbortController>>();
  combinedBySource.set(source, combined);
  source.addEventListener('abort', () => {
    combined.forEach(controllerRef => {
      const controller = controllerRef.deref();

      if (isDefined(controller)) {
        abortWithReason(controller, source.reason);
      }
    });
    combined.clear();
  });

  return combined;
};

export const polyfillAbortSignal = (): void => {
  if (typeof AbortSignal === 'undefined') {
    return;
  }

  // p-queue calls throwIfAborted(), which RN's AbortSignal does not provide.
  if (typeof AbortSignal.prototype.throwIfAborted !== 'function') {
    AbortSignal.prototype.throwIfAborted = function (this: AbortSignal): void {
      if (this.aborted) {
        throw isDefined(this.reason) ? this.reason : new Error('Aborted');
      }
    };
  }

  // Beacon combines a long-lived signal with a new one on every relay request; weak references let finished ones go.
  if (typeof AbortSignal.any !== 'function') {
    AbortSignal.any = (signals: AbortSignal[]): AbortSignal => {
      const controller = new AbortController();
      const abortedSignal = signals.find(signal => signal.aborted);

      if (isDefined(abortedSignal)) {
        abortWithReason(controller, abortedSignal.reason);

        return controller.signal;
      }

      combinedControllers.set(controller.signal, controller);
      const controllerRef = new WeakRef(controller);
      signals.forEach(source => {
        const combined = getCombined(source);
        combined.forEach(otherRef => {
          if (!isDefined(otherRef.deref())) {
            combined.delete(otherRef);
          }
        });
        combined.add(controllerRef);
      });

      return controller.signal;
    };
  }
};
