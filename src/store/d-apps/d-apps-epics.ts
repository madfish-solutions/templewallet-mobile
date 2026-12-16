import { BeaconErrorType, BeaconMessageType, getSenderId } from '@ecadlabs/beacon-sdk';
import { Epic, combineEpics } from 'redux-observable';
import { defer, EMPTY, forkJoin, from, merge, Observable, of } from 'rxjs';
import {
  catchError,
  concatMap,
  defaultIfEmpty,
  ignoreElements,
  map,
  switchMap,
  timeout,
  toArray,
  withLatestFrom
} from 'rxjs/operators';
import { Action } from 'ts-action';
import { ofType, toPayload } from 'ts-action-operators';

import { templeWalletApi } from 'src/api.service';
import { BeaconHandler } from 'src/beacon/beacon-handler';
import { DAppConnectionProtocol } from 'src/enums/dapp-connection-protocol.enum';
import { Account } from 'src/interfaces/account.interfaces';
import { CustomDAppsInfo } from 'src/interfaces/custom-dapps-info.interface';
import { DAppConnection } from 'src/interfaces/dapp-connection.interface';
import { showErrorToast, showSuccessToast } from 'src/toast/toast.utils';
import { EvmChainSpecs } from 'src/types/networks';
import { sendErrorAnalyticsEvent } from 'src/utils/analytics/analytics.util';
import { withUserAnalyticsCredentials } from 'src/utils/error-analytics-data.utils';
import { WcHandler } from 'src/walletconnect/wc-handler';
import { cleanupDuplicateWcSessions, disconnectSessionsQuietly } from 'src/walletconnect/wc-session-dedupe.utils';

import { emptyAction } from '../root-state.actions';
import type { AnyActionEpic } from '../types';
import { deleteAccountActions } from '../wallet/wallet-actions';

import {
  getOrphanedWcSessions,
  mapBeaconPermissionToConnection,
  mapWcSessionToConnection,
  sortConnectionsByNewest,
  splitOrphanedBeaconPermissions
} from './connection.utils';
import {
  loadTokensApyActions,
  abortRequestAction,
  loadDAppsListActions,
  loadConnectionsActions,
  removeConnectionAction,
  removeConnectionsAction
} from './d-apps-actions';
import { fetchUBTCApr$, fetchUUSDCApr$ } from './utils';

const REMOVE_CONNECTION_TIMEOUT_MS = 5000;

const loadConnectionsEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadConnectionsActions.submit),
    withLatestFrom(state$),
    switchMap(([, state]) => {
      const previousConnections = state.dApps.connections.data;
      const previousBeaconConnections = previousConnections.filter(
        connection => connection.protocol === DAppConnectionProtocol.Beacon
      );
      const previousWcConnections = previousConnections.filter(
        connection => connection.protocol === DAppConnectionProtocol.WalletConnect
      );

      return forkJoin({
        beacon: from(BeaconHandler.getPermissions()).pipe(
          map(permissions => ({ success: true as const, permissions })),
          catchError((err: Error) => of({ success: false as const, error: err.message }))
        ),
        wc: from(cleanupDuplicateWcSessions()).pipe(
          map(sessions => ({ success: true as const, sessions })),
          catchError((err: Error) => of({ success: false as const, error: err.message }))
        )
      }).pipe(
        concatMap(({ beacon, wc }) => {
          const errors: string[] = [];
          const beaconConnections: DAppConnection[] = beacon.success
            ? beacon.permissions.map(mapBeaconPermissionToConnection)
            : previousBeaconConnections;
          const wcConnections = wc.success
            ? wc.sessions.map(session => mapWcSessionToConnection(session, state.settings.evmChainsSpecs))
            : previousWcConnections;

          if (!beacon.success) {
            errors.push(beacon.error);
          }
          if (!wc.success) {
            errors.push(wc.error);
          }

          const actions = [];

          if (beacon.success || wc.success) {
            actions.push(
              loadConnectionsActions.success(sortConnectionsByNewest(beaconConnections.concat(wcConnections)))
            );
          }

          if (errors.length > 0) {
            actions.push(loadConnectionsActions.fail(errors.join('; ')));
          }

          return actions;
        })
      );
    })
  );

// SDK's removePeer drops permissions by accountIdentifier alone, wiping other dapps on the same account
// clearing this dapp's own permissions first leaves it nothing to match
const removeBeaconDappPermissions$ = (senderId: string) =>
  from(BeaconHandler.getPermissions()).pipe(
    switchMap(permissions =>
      from(permissions.filter(permission => permission.senderId === senderId)).pipe(
        concatMap(permission => BeaconHandler.removePermission(permission.accountIdentifier, permission.senderId)),
        toArray()
      )
    )
  );

const removeBeaconPeer$ = (senderId: string): Observable<unknown> =>
  from(BeaconHandler.getPeers()).pipe(
    switchMap(peers =>
      forkJoin(
        peers.map(peer =>
          from(getSenderId(peer.publicKey)).pipe(
            switchMap(peerSenderId =>
              senderId === peerSenderId
                ? from(
                    BeaconHandler.removePeer({
                      ...peer,
                      type: 'p2p-pairing-response',
                      senderId: peerSenderId
                    })
                    // the relay notice inside removePeer may hang offline; permissions are already removed before it is sent
                  ).pipe(
                    timeout(REMOVE_CONNECTION_TIMEOUT_MS),
                    catchError(() => of(null))
                  )
                : of(null)
            )
          )
        )
      ).pipe(defaultIfEmpty(null))
    )
  );

const removeConnection$ = (connection: DAppConnection): Observable<unknown> =>
  connection.protocol === DAppConnectionProtocol.Beacon
    ? removeBeaconDappPermissions$(connection.senderId).pipe(switchMap(() => removeBeaconPeer$(connection.senderId)))
    : from(WcHandler.disconnectSession(connection.topic));

const removeOrphanedBeaconConnections$ = (accounts: Account[]) =>
  from(BeaconHandler.getPermissions()).pipe(
    map(permissions => splitOrphanedBeaconPermissions(permissions, accounts)),
    switchMap(({ orphanedPermissions, orphanedSenderIds }) =>
      from(orphanedPermissions).pipe(
        concatMap(({ accountIdentifier, senderId }) => BeaconHandler.removePermission(accountIdentifier, senderId)),
        toArray(),
        switchMap(() => from(orphanedSenderIds)),
        concatMap(removeBeaconPeer$),
        toArray()
      )
    )
  );

const removeOrphanedWcSessions$ = (accounts: Account[], evmChainsSpecs: EvmChainSpecs[]) =>
  defer(() =>
    disconnectSessionsQuietly(
      getOrphanedWcSessions(Object.values(WcHandler.getActiveSessions()), accounts, evmChainsSpecs)
    )
  ).pipe(timeout(REMOVE_CONNECTION_TIMEOUT_MS));

const removeConnectionEpic: Epic = (action$: Observable<Action>) =>
  action$.pipe(
    ofType(removeConnectionAction),
    toPayload(),
    concatMap(connections =>
      from(connections).pipe(
        concatMap(connection => removeConnection$(connection)),
        toArray(),
        map(() => {
          showSuccessToast({ description: 'Connection successfully removed!' });

          return loadConnectionsActions.submit();
        }),
        catchError(err => {
          showErrorToast({ description: err.message });

          return EMPTY;
        })
      )
    )
  );

const removeConnectionsEpic: Epic = (action$: Observable<Action>) =>
  action$.pipe(
    ofType(removeConnectionsAction),
    toPayload(),
    concatMap(connections =>
      from(connections).pipe(
        concatMap(connection =>
          removeConnection$(connection).pipe(
            map(() => true),
            catchError(() => of(false))
          )
        ),
        toArray(),
        map(results => {
          if (results.every(Boolean)) {
            showSuccessToast({ description: 'All connections successfully removed!' });
          } else {
            showErrorToast({ description: 'Some connections could not be removed' });
          }

          return loadConnectionsActions.submit();
        })
      )
    )
  );

// Also runs on every connections load, so a cleanup that failed for a deleted account is retried
const removeOrphanedConnectionsEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(deleteAccountActions.success, loadConnectionsActions.submit),
    concatMap(() => {
      const { wallet, settings } = state$.value;

      if (wallet.accounts.length === 0) {
        return EMPTY;
      }

      return merge(
        removeOrphanedBeaconConnections$(wallet.accounts).pipe(catchError(() => EMPTY)),
        removeOrphanedWcSessions$(wallet.accounts, settings.evmChainsSpecs).pipe(catchError(() => EMPTY))
      ).pipe(ignoreElements());
    })
  );

const abortRequestEpic: Epic = (action$: Observable<Action>) =>
  action$.pipe(
    ofType(abortRequestAction),
    toPayload(),
    switchMap(id =>
      from(
        BeaconHandler.respond({
          id,
          type: BeaconMessageType.Error,
          errorType: BeaconErrorType.ABORTED_ERROR
        })
      ).pipe(
        map(() => {
          showSuccessToast({ description: 'Request aborted!' });

          return emptyAction;
        }),
        catchError(err => {
          showErrorToast({ description: err.message });

          return EMPTY;
        })
      )
    )
  );

const loadDAppsListEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadDAppsListActions.submit),
    withUserAnalyticsCredentials(state$),
    switchMap(([, { isAnalyticsEnabled, userId, ABTestingCategory }]) =>
      from(templeWalletApi.get<CustomDAppsInfo>('/dapps', { params: { platform: 'mobile' } })).pipe(
        map(({ data }) => loadDAppsListActions.success(data.dApps)),
        catchError(err => {
          if (isAnalyticsEnabled) {
            sendErrorAnalyticsEvent('LoadDAppsListEpicError', err, [], { userId, ABTestingCategory });
          }

          return of(loadDAppsListActions.fail(err.message));
        })
      )
    )
  );

const loadTokensApyEpic: AnyActionEpic = (action$, state$) =>
  action$.pipe(
    ofType(loadTokensApyActions.submit),
    withUserAnalyticsCredentials(state$),
    switchMap(([, { isAnalyticsEnabled, userId, ABTestingCategory }]) =>
      forkJoin([fetchUBTCApr$(), fetchUUSDCApr$()]).pipe(
        map(responses => loadTokensApyActions.success(Object.assign({}, ...responses))),
        catchError(err => {
          if (isAnalyticsEnabled) {
            sendErrorAnalyticsEvent('LoadTokensApyEpicError', err, [], { userId, ABTestingCategory });
          }

          return EMPTY;
        })
      )
    )
  );

export const dAppsEpics = combineEpics(
  loadConnectionsEpic,
  removeConnectionEpic,
  removeConnectionsEpic,
  removeOrphanedConnectionsEpic,
  abortRequestEpic,
  loadDAppsListEpic,
  loadTokensApyEpic
);
