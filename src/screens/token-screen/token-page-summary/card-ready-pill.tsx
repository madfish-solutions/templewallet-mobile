import { useCallback } from 'react';

import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { useNavigateToModal } from 'src/navigator/hooks/use-navigation.hook';

import { TokenScreenSelectors } from '../token-screen.selectors';

import { useCardReadyPillStyles } from './card-ready-pill.styles';
import { FlamePill } from './flame-pill';

export const CardReadyPill = () => {
  const styles = useCardReadyPillStyles();
  const navigateToModal = useNavigateToModal();

  const handlePress = useCallback(() => navigateToModal(ModalsEnum.KoloCard), [navigateToModal]);

  return (
    <FlamePill
      label="Card-Ready"
      onPress={handlePress}
      textStyle={styles.text}
      testID={TokenScreenSelectors.cardReadyPill}
    />
  );
};
