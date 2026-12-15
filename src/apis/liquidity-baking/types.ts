import { EarnOpportunityToken } from 'src/interfaces/earn-opportunity/earn-opportunity-token.interface';

export interface LiquidityBakingFarm {
  type: 'LIQUIDITY_BAKING';
  id: string;
  contractAddress: string;
  apr: string | null;
  depositExchangeRate: string | null;
  stakedToken: EarnOpportunityToken;
  tokens: EarnOpportunityToken[];
  rewardToken: EarnOpportunityToken;
}
