import { EarnOpportunityTokenStandardEnum } from 'src/enums/earn-opportunity-token-standard.enum';
import { VisibilityEnum } from 'src/enums/visibility.enum';
import { EarnOpportunityToken } from 'src/interfaces/earn-opportunity/earn-opportunity-token.interface';
import { TEZ_TOKEN_METADATA } from 'src/token/data/tokens-metadata';
import { TezosTokenStandardsEnum } from 'src/token/interfaces/token-metadata.interface';
import { TokenInterface } from 'src/token/interfaces/token.interface';

export const convertEarnOpportunityToken = (rawToken: EarnOpportunityToken): TokenInterface => {
  const { fa2TokenId, contractAddress, metadata, type } = rawToken;
  const { name, symbol, decimals, thumbnailUri } = metadata;

  return {
    balance: '0',
    visibility: VisibilityEnum.Visible,
    id: fa2TokenId ?? 0,
    address: contractAddress === 'tez' ? TEZ_TOKEN_METADATA.address : contractAddress,
    iconName: contractAddress === 'tez' ? TEZ_TOKEN_METADATA.iconName : undefined,
    name,
    symbol,
    decimals,
    thumbnailUri,
    standard: type === EarnOpportunityTokenStandardEnum.Fa2 ? TezosTokenStandardsEnum.Fa2 : TezosTokenStandardsEnum.Fa12
  };
};
