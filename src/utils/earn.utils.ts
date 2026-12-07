import { tzktApi } from 'src/api.service';
import { EarnOpportunityTokenStandardEnum } from 'src/enums/earn-opportunity-token-standard.enum';
import { EarnOpportunityTypeEnum } from 'src/enums/earn-opportunity-type.enum';
import { VisibilityEnum } from 'src/enums/visibility.enum';
import { EarnOpportunityToken } from 'src/interfaces/earn-opportunity/earn-opportunity-token.interface';
import { TEZ_TOKEN_METADATA } from 'src/token/data/tokens-metadata';
import { TezosTokenStandardsEnum } from 'src/token/interfaces/token-metadata.interface';
import { TokenInterface } from 'src/token/interfaces/token.interface';
import { EarnOpportunity } from 'src/types/earn-opportunity.types';
import { Farm } from 'src/types/farm';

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

const farmEarnOpportunityTypes = [
  EarnOpportunityTypeEnum.STABLESWAP,
  EarnOpportunityTypeEnum.DEX_TWO,
  EarnOpportunityTypeEnum.LIQUIDITY_BAKING
];
export const isFarm = (earnOpportunity: EarnOpportunity): earnOpportunity is Farm =>
  farmEarnOpportunityTypes.includes(earnOpportunity.type ?? EarnOpportunityTypeEnum.DEX_TWO);

export const getFirstAccountActivityTime = async (address: string) =>
  tzktApi.get<{ firstActivityTime: string }>(`/accounts/${address}`).then(response => response.data.firstActivityTime);
