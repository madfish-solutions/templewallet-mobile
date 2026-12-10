import React, { FC, useMemo } from 'react';
import { StyleProp, Text, TextStyle, View } from 'react-native';

import { MultichainTokenIcon, MultichainTokenIconProps } from 'src/components/multichain-token-icon';
import { TokenIcon } from 'src/components/token-icon/token-icon';
import { TruncatedText } from 'src/components/truncated-text';
import { TempleChainKind } from 'src/enums/temple-chain-kind.enum';
import { AssetInterface } from 'src/interfaces/asset.interface';
import { formatSize } from 'src/styles/format-size';
import { emptyToken } from 'src/token/interfaces/token.interface';
import { assetsEqualityFn, isCollectibleAsset } from 'src/utils/asset.utils';
import { getDollarValue } from 'src/utils/balance.utils';
import { conditionalStyle } from 'src/utils/conditional-style';
import { isDefined } from 'src/utils/is-defined';

import { AssetValueText } from '../../asset-value-text/asset-value-text';
import { Divider } from '../../divider/divider';
import { FormattedAmount } from '../../formatted-amount';
import { HideBalance } from '../../hide-balance/hide-balance';
import { Icon } from '../../icon/icon';
import { IconNameEnum } from '../../icon/icon-name.enum';
import { IconV2 } from '../../icon-v2';
import { IconNameV2Enum } from '../../icon-v2/icon-name.enum';

import { useTokenDropdownItemStyles } from './token-dropdown-item.styles';
import { tokenDropdownItemVariantConfigs } from './token-dropdown-item.variants';
import type { TokenDropdownItemVariant } from './token-dropdown-item.variants';

interface TokenDropdownItemProps<IconName extends string> {
  token?: AssetInterface;
  actionIconName?: IconName;
  isShowBalance?: boolean;
  isShowBalanceLoading?: boolean;
  isShowName?: boolean;
  compactSelected?: boolean;
  showTokenNameForValue?: boolean;
  balanceTextStyle?: StyleProp<TextStyle>;
  dollarEquivalentTextStyle?: StyleProp<TextStyle>;
}

interface EssentialIconProps<IconName extends string, Size extends number> {
  name: IconName;
  size?: Size;
}

interface EvmTokenAsset extends AssetInterface {
  assetSlug: string;
  chainId: number;
  chainKind: TempleChainKind.EVM;
}

type EvmTokenCandidate = AssetInterface & { chainId?: unknown };

const isEvmToken = (token: EvmTokenCandidate): token is EvmTokenAsset =>
  token.chainKind === TempleChainKind.EVM && typeof token.assetSlug === 'string' && typeof token.chainId === 'number';

const getTokenIconProps = (token: AssetInterface): MultichainTokenIconProps => {
  if (isEvmToken(token)) {
    return {
      chainKind: TempleChainKind.EVM,
      chainId: token.chainId,
      address: token.assetSlug,
      iconName: token.iconName,
      iconURL: token.thumbnailUri,
      isCollectible: isCollectibleAsset(token)
    };
  }

  if (token.chainKind === TempleChainKind.Tezos) {
    return {
      chainKind: TempleChainKind.Tezos,
      iconName: token.iconName,
      thumbnailUri: token.thumbnailUri,
      isCollectible: isCollectibleAsset(token)
    };
  }

  return { iconName: token.iconName, thumbnailUri: token.thumbnailUri };
};

const TokenDropdownItemHOC = <IconName extends string, Size extends number>(
  IconComponent: FC<EssentialIconProps<IconName, Size>>,
  variant: TokenDropdownItemVariant,
  actionIconSize: Size
): FC<TokenDropdownItemProps<IconName>> => {
  const TokenDropdownItem: FC<TokenDropdownItemProps<IconName>> = ({
    token = emptyToken,
    actionIconName,
    isShowBalance = true,
    isShowBalanceLoading = false,
    isShowName = true,
    compactSelected = false,
    showTokenNameForValue = false,
    balanceTextStyle,
    dollarEquivalentTextStyle
  }) => {
    const styles = useTokenDropdownItemStyles();
    const { isCompact, listIconConfig, selectedIconConfig, showNetworkBadge } =
      tokenDropdownItemVariantConfigs[variant];
    const {
      gap: iconGap,
      size: iconSize,
      visualSize: iconVisualSize
    } = isShowBalance ? listIconConfig : selectedIconConfig;
    const hasActionIcon = isDefined(actionIconName);
    const inlineActionGap = isCompact && isShowBalance ? formatSize(8) : 0;
    const inlineActionWidth = isCompact ? formatSize(actionIconSize) : actionIconSize;
    const tokenNameTextStyle = useMemo(
      () => [styles.name, isCompact && styles.compactName, conditionalStyle(!hasActionIcon, styles.fullWidthName)],
      [hasActionIcon, isCompact, styles]
    );
    const iconContainerStyle = useMemo(
      () => [styles.iconContainer, { width: iconSize, height: iconSize }],
      [iconSize, styles]
    );
    const tokenIconProps = getTokenIconProps(token);
    const selectedActionIcon = compactSelected && isDefined(actionIconName) && (
      <View style={styles.selectedActionSlot}>
        <View style={styles.selectedActionIconContainer}>
          <IconComponent name={actionIconName} size={actionIconSize} />
        </View>
      </View>
    );

    if (assetsEqualityFn(token, emptyToken)) {
      return (
        <View style={[styles.container, compactSelected && styles.selectedContainer]}>
          <TokenIcon iconName={token.iconName} size={iconVisualSize} thumbnailUri={token.thumbnailUri} />
          <Divider size={iconGap} />

          <View style={styles.infoContainer}>
            <View style={styles.infoRow}>
              <Text style={styles.name}>Select</Text>
              {!compactSelected && (
                <View style={styles.rightContainer}>
                  <Divider size={formatSize(4)} />
                  {isDefined(actionIconName) && <IconComponent name={actionIconName} size={actionIconSize} />}
                </View>
              )}
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.name}>Token</Text>
            </View>
          </View>
          {selectedActionIcon}
        </View>
      );
    }

    return (
      <View
        style={[styles.container, isCompact && styles.compactContainer, compactSelected && styles.selectedContainer]}
      >
        {showNetworkBadge ? (
          <MultichainTokenIcon
            {...tokenIconProps}
            size={iconVisualSize}
            showNetworkBadge
            flushBadge={compactSelected}
          />
        ) : (
          <View style={iconContainerStyle}>
            <View style={styles.iconVisualContainer}>
              <MultichainTokenIcon {...tokenIconProps} size={iconVisualSize} />
            </View>
          </View>
        )}
        <Divider size={iconGap} />

        <View style={styles.infoContainer}>
          <View style={styles.infoRow}>
            <TruncatedText style={[styles.symbol, isCompact && !compactSelected && styles.compactSymbol]}>
              {token.symbol}
            </TruncatedText>
            <View style={[styles.rightContainer, isCompact && styles.compactRightContainer]}>
              {!compactSelected && <Divider size={formatSize(4)} />}
              {isShowBalance && (
                <HideBalance wrapperStyle={styles.balanceWrapper} textStyle={[styles.balance, balanceTextStyle]}>
                  {isShowBalanceLoading ? (
                    '---'
                  ) : (
                    <AssetValueText asset={token} amount={token?.balance} showSymbol={false} />
                  )}
                </HideBalance>
              )}
              {isDefined(actionIconName) && !compactSelected && (
                <>
                  {inlineActionGap > 0 && <Divider size={inlineActionGap} />}
                  <IconComponent name={actionIconName} size={actionIconSize} />
                </>
              )}
            </View>
          </View>

          <View style={styles.infoRow}>
            {isShowName && (
              <TruncatedText style={compactSelected ? styles.selectedName : tokenNameTextStyle}>
                {compactSelected && !showTokenNameForValue
                  ? token.networkName ?? (token.chainKind === TempleChainKind.Tezos ? 'Tezos' : token.name)
                  : token.name}
              </TruncatedText>
            )}

            <View style={styles.rightContainer}>
              {isShowName && !compactSelected && <Divider size={formatSize(4)} />}
              {isShowBalance && (
                <HideBalance
                  wrapperStyle={[
                    styles.dollarEquivalentWrapper,
                    hasActionIcon && !compactSelected && { marginRight: inlineActionWidth + inlineActionGap }
                  ]}
                  textStyle={[styles.dollarEquivalent, dollarEquivalentTextStyle]}
                >
                  {isShowBalanceLoading ? (
                    '---'
                  ) : (
                    <FormattedAmount
                      amount={getDollarValue(token.balance, token.decimals, token.exchangeRate)}
                      isDollarValue
                    />
                  )}
                </HideBalance>
              )}
            </View>
          </View>
        </View>
        {selectedActionIcon}
      </View>
    );
  };

  return TokenDropdownItem;
};

/** @deprecated Use TokenDropdownItemV2 instead. */
export const TokenDropdownItem = TokenDropdownItemHOC<IconNameEnum, number>(Icon, 'v1', formatSize(24));

export const TokenDropdownItemV2 = TokenDropdownItemHOC<IconNameV2Enum, 12>(IconV2, 'v2', 12);
