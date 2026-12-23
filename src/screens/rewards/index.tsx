import { Image, View } from 'react-native';

import { ScreenContainer } from 'src/components/screen-container/screen-container';
import { ThemesEnum } from 'src/interfaces/theme.enum';
import { ScreensEnum } from 'src/navigator/enums/screens.enum';
import { useThemeSelector } from 'src/store/settings/settings-selectors';
import { useAccountAddressForTezos } from 'src/store/wallet/wallet-selectors';
import { usePageAnalytic } from 'src/utils/analytics/use-analytics.hook';

import { PromoRewardsCard } from './promo-rewards-card';
import { useRewardsStyles } from './styles';
import { TempleBakeryCard } from './temple-bakery-card';

const heroSources = {
  [ThemesEnum.light]: require('./assets/hero-light.png'),
  [ThemesEnum.dark]: require('./assets/hero-dark.png')
};

export const Rewards = () => {
  const styles = useRewardsStyles();
  const theme = useThemeSelector();
  const tezosAddress = useAccountAddressForTezos();

  usePageAnalytic(ScreensEnum.Rewards);

  return (
    <ScreenContainer contentContainerStyle={styles.content}>
      <Image source={heroSources[theme]} style={styles.hero} />
      <View style={styles.cards}>
        <PromoRewardsCard />
        {tezosAddress ? <TempleBakeryCard tezosAddress={tezosAddress} /> : null}
      </View>
    </ScreenContainer>
  );
};
