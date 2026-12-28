import { ModalsEnum } from 'src/navigator/enums/modals.enum';
import { useNavigateToModal } from 'src/navigator/hooks/use-navigation.hook';

import { TokenScreenSelectors } from '../token-screen.selectors';

import { useCardReadyPillStyles } from './card-ready-pill.styles';
import { FlamePill } from './flame-pill';

export const CardReadyPill = () => {
  const styles = useCardReadyPillStyles();
  const navigateToModal = useNavigateToModal();

  return (
    <FlamePill
      label="Card-Ready"
      onPress={() => navigateToModal(ModalsEnum.KoloCard)}
      textStyle={styles.text}
      testID={TokenScreenSelectors.cardReadyPill}
    />
  );
};
