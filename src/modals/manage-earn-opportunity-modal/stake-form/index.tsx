import { FormikProps, FormikProvider } from 'formik';
import React, { FC, Ref, useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { LiquidityBakingFarm } from 'src/apis/liquidity-baking/types';
import { Divider } from 'src/components/divider/divider';
import { QuestionAccordion } from 'src/components/question-accordion';
import { FormAssetAmountInput } from 'src/form/form-asset-amount-input/form-asset-amount-input';
import { FormCheckbox } from 'src/form/form-checkbox';
import { useEarnOpportunityTokens } from 'src/hooks/use-earn-opportunity-tokens';
import { useFilteredAssetsList } from 'src/hooks/use-filtered-assets-list.hook';
import { UserStakeValueInterface } from 'src/interfaces/user-stake-value.interface';
import { useLiquidityBakingStakeSelector } from 'src/store/farms/selectors';
import { formatSize } from 'src/styles/format-size';
import { toTokenSlug } from 'src/token/utils/token.utils';
import { isDefined } from 'src/utils/is-defined';

import { DetailsSection } from '../details-section';
import { ManageEarnOpportunityModalSelectors } from '../selectors';
import { VestingPeriodDisclaimers } from '../vesting-period-disclaimers';

import { liquidityBakingRisksPoints } from './constants';
import { useAssetAmountInputStylesConfig, useStakeFormStyles } from './styles';
import { StakeFormValues } from './use-stake-formik';

interface StakeFormProps {
  earnOpportunityItem: LiquidityBakingFarm;
  stake?: UserStakeValueInterface;
  formik: FormikProps<StakeFormValues>;
  acceptRisksRef?: Ref<View>;
}

export const StakeForm: FC<StakeFormProps> = ({ earnOpportunityItem, formik, stake, acceptRisksRef }) => {
  const { setFieldTouched, setFieldValue, values } = formik;
  const { asset } = values.assetAmount;

  const styles = useStakeFormStyles();
  const { stakeTokens: assetsList } = useEarnOpportunityTokens(earnOpportunityItem);
  const assetAmountInputStylesConfig = useAssetAmountInputStylesConfig();
  const prevAssetsListRef = useRef<typeof assetsList | undefined>(undefined);
  const { filteredAssetsList, setSearchValue: setSearchValueFromTokens } = useFilteredAssetsList(
    assetsList,
    false,
    true
  );

  const stakeLoading = useLiquidityBakingStakeSelector()?.isLoading ?? false;
  const prevStakeLoadingRef = useRef(stakeLoading);
  const [stakeWasLoading, setStakeWasLoading] = useState(false);

  useEffect(() => {
    const prevStakeLoading = prevStakeLoadingRef.current;
    if (prevStakeLoading && !stakeLoading) {
      setStakeWasLoading(true);
    }
    prevStakeLoadingRef.current = stakeLoading;
  }, [stakeLoading]);

  const handleAssetAmountChange = useCallback(() => {
    setFieldTouched('assetAmount', true);
  }, [setFieldTouched]);

  useEffect(() => {
    const previousAssets = prevAssetsListRef.current;
    if (previousAssets === assetsList) {
      return;
    }
    prevAssetsListRef.current = assetsList;

    const newAsset = previousAssets
      ? assetsList.find(({ address, id }) => toTokenSlug(address, id) === toTokenSlug(asset.address, asset.id))
      : assetsList[0];

    if (isDefined(newAsset)) {
      setFieldValue('assetAmount.asset', newAsset);
    }
  }, [assetsList, asset, setFieldValue]);

  return (
    <FormikProvider value={formik}>
      <View>
        <Text style={styles.depositPrompt}>
          You can choose any asset from the provided list for your deposit. The selected asset will be automatically
          converted by Temple Wallet.
        </Text>
        <Divider size={formatSize(24)} />
        <FormAssetAmountInput
          name="assetAmount"
          label="Amount"
          isSearchable
          variant="v1"
          isSingleAsset={assetsList.length === 1}
          maxButton
          assetsList={filteredAssetsList}
          stylesConfig={assetAmountInputStylesConfig}
          onValueChange={handleAssetAmountChange}
          setSearchValue={setSearchValueFromTokens}
          testID={ManageEarnOpportunityModalSelectors.amountInput}
        />
        <Divider size={formatSize(16)} />
        <DetailsSection
          earnOpportunityItem={earnOpportunityItem}
          stake={stake}
          loading={stakeLoading && !stakeWasLoading && !isDefined(stake)}
        />
        <Divider size={formatSize(16)} />
        <VestingPeriodDisclaimers earnOpportunityItem={earnOpportunityItem} />
        <QuestionAccordion
          question="What are the main risks?"
          testID={ManageEarnOpportunityModalSelectors.mainRisksQuestion}
        >
          {liquidityBakingRisksPoints.map((point, index) => (
            <React.Fragment key={index}>
              <View style={styles.listItem}>
                <Text style={styles.listItemBullet}>•</Text>
                <Text style={styles.listItemText}>{point}</Text>
              </View>
              {index !== liquidityBakingRisksPoints.length - 1 && <Divider size={formatSize(5)} />}
            </React.Fragment>
          ))}
        </QuestionAccordion>
        <Divider size={formatSize(16)} />
        <View ref={acceptRisksRef}>
          <FormCheckbox testID={ManageEarnOpportunityModalSelectors.acceptRisksCheckbox} name="acceptRisks">
            <Text style={styles.acceptRisksText}>Accept risks</Text>
          </FormCheckbox>
        </View>
      </View>
    </FormikProvider>
  );
};
