import React, { FC } from 'react';
import { StatusBar } from 'react-native';

import { useBarStyle } from 'src/hooks/use-bar-style.hook';

export const ScreenStatusBar: FC = () => {
  const { darkContent } = useBarStyle();

  return <StatusBar barStyle={darkContent} animated={true} />;
};
