import { BeaconErrorType, BeaconMessageType, Serializer } from '@ecadlabs/beacon-sdk';
import { useEffect } from 'react';
import { EmitterSubscription, Linking } from 'react-native';

import { isBeaconRequestForMissingAccount } from 'src/utils/beacon.utils';
import { getUrlQueryParams } from 'src/utils/url.utils';

import { ConfirmationTypeEnum } from '../interfaces/confirm-payload/confirmation-type.enum';
import { ModalsEnum } from '../navigator/enums/modals.enum';
import { useNavigateToModal, useNavigation } from '../navigator/hooks/use-navigation.hook';
import { store } from '../store';
import { showErrorToast } from '../toast/toast.utils';
import { isDefined } from '../utils/is-defined';

import { BeaconHandler, isBeaconMessage } from './beacon-handler';

export const beaconDeepLinkHandler = async (
  url: string | null,
  onValidDataCallback: EmptyFn,
  onError: SyncFn<string>
) => {
  try {
    const searchParams = getUrlQueryParams(url ?? '');
    const type = searchParams.get('type');
    const data = searchParams.get('data');

    if (type === 'tzip10' && isDefined(data)) {
      onValidDataCallback();
      const json = await new Serializer().deserialize(data);
      if (isBeaconMessage(json)) {
        await BeaconHandler.addPeer(json).catch(error => {
          onError(error.toString());
        });
      }
    }
  } catch {}
};

export const useBeaconHandler = () => {
  const navigateToModal = useNavigateToModal();
  const { goBack } = useNavigation();

  useEffect(() => {
    const listener = ({ url }: { url: string | null }) =>
      beaconDeepLinkHandler(
        url ?? '',
        () =>
          navigateToModal(ModalsEnum.Confirmation, {
            type: ConfirmationTypeEnum.DAppOperations,
            message: null,
            loading: true
          }),
        errorMessage => {
          goBack();
          showErrorToast({ description: errorMessage });
        }
      );

    let emitter: EmitterSubscription;

    BeaconHandler.init(message => {
      if (isBeaconRequestForMissingAccount(message, store.getState().wallet.accounts)) {
        showErrorToast({ title: 'Request rejected', description: 'The requested account is not in this wallet' });

        void BeaconHandler.respond({
          id: message.id,
          type: BeaconMessageType.Error,
          errorType: BeaconErrorType.NO_PRIVATE_KEY_FOUND_ERROR
        }).catch(error => {
          console.error(error);
        });

        return;
      }

      navigateToModal(ModalsEnum.Confirmation, { type: ConfirmationTypeEnum.DAppOperations, message });
    }).then(() => {
      emitter = Linking.addEventListener('url', listener);
      Linking.getInitialURL().then(url => listener({ url: url ?? null }));
    });

    return () => (isDefined(emitter) ? emitter.remove() : undefined);
  }, []);
};
