import { memo } from 'react';

import { MultichainDisplayedToken } from 'src/hooks/evm/use-multichain-displayed-tokens.hook';
import { useTokenApyInfo } from 'src/hooks/use-token-apy.hook';
import { formatApyPercent } from 'src/utils/apy.util';
import { APY_LINK_SELECTORS } from 'src/utils/constants/apy';
import { getDelegateText } from 'src/utils/get-delegate-text.util';
import { isDefined } from 'src/utils/is-defined';
import { useOpenUrl } from 'src/utils/linking';

import { FlamePill } from './flame-pill';
import { useTokenApyPillStyles } from './token-apy-pill.styles';

interface Props {
  token: MultichainDisplayedToken;
}

export const TokenApyPill = memo<Props>(({ token }) => {
  const styles = useTokenApyPillStyles();
  const openUrlWithPreference = useOpenUrl();

  const { rate = 0, link } = useTokenApyInfo(token.slug);

  if (!isDefined(link) || rate === 0) {
    return null;
  }

  return (
    <FlamePill
      label={`${formatApyPercent(rate)}% ${getDelegateText(token)}`}
      onPress={() => openUrlWithPreference(link)}
      style={styles.container}
      textStyle={styles.text}
      testID={`${APY_LINK_SELECTORS[link]}/${token.name}`}
    />
  );
});
