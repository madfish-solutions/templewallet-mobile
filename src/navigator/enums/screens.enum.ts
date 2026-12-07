import { ObjktCollectionType } from 'src/apis/objkt/types';
import { TempleChainKind } from 'src/enums/temple-chain-kind.enum';
import type { TokenScreenDescriptor } from 'src/screens/token-screen/token-screen-descriptor';
import { TokenInterface } from 'src/token/interfaces/token.interface';
import { EvmSwapAssetDescriptor } from 'src/types/evm-swap';
import { ChainId } from 'src/types/networks';
import { EncryptedBackupObject } from 'src/utils/cloud-backup';

import { ModalsEnum } from './modals.enum';

export enum ScreensEnum {
  Welcome = 'Welcome',
  CreateAccount = 'CreateAccount',
  ContinueWithCloud = 'ContinueWithCloud',
  SecurityUpdate = 'SecurityUpdate',

  /** Wallet stack **/
  Wallet = 'Wallet',
  CollectiblesHome = 'CollectiblesHome',
  TokenScreen = 'TokenScreen',
  TokenInfo = 'TokenInfo',
  Delegation = 'Delegation',
  ManageAssets = 'ManageAssets',
  Activity = 'Activity',
  ScanQrCode = 'ScanQrCode',
  SyncQrCode = 'SyncQrCode',
  Notifications = 'Notifications',
  NotificationsItem = 'NotificationsItem',
  Collection = 'Collection',

  /** DApps stack **/
  DApps = 'DApps',

  /** Swap stack **/
  SwapScreen = 'SwapScreen',
  SwapSettingsScreen = 'SwapSettingsScreen',

  /** Buy stack **/
  Buy = 'Buy',
  BuyWithCreditCard = 'BuyWithCreditCard',
  Exolix = 'Exolix',

  /** Earn stack **/
  Earn = 'Earn',
  Farming = 'Farming',
  PreviousEarnDeposits = 'PreviousEarnDeposits',

  /** Market stack **/
  Market = 'Market',

  /** Settings stack **/
  Settings = 'Settings',
  ManageAccounts = 'ManageAccounts',
  Contacts = 'Contacts',
  About = 'About',
  DAppsSettings = 'DAppsSettings',
  FiatSettings = 'FiatSettings',
  SecureSettings = 'SecureSettings',
  Networks = 'Networks',
  NetworkSettings = 'NetworkSettings',
  Backup = 'Backup',
  ManualBackup = 'ManualBackup',
  CloudBackup = 'CloudBackup',
  AdvancedFeaturesSettings = 'AdvancedFeaturesSettings',
  Debug = 'Debug',
  Blank = 'Blank'
}

export type ScreensParamList = {
  [ScreensEnum.Welcome]: undefined;
  [ScreensEnum.CreateAccount]: { backupToCloud?: boolean; cloudBackupId?: number };
  [ScreensEnum.ContinueWithCloud]: { backup?: EncryptedBackupObject; error?: unknown };
  [ScreensEnum.SecurityUpdate]: undefined;

  /** Wallet stack **/
  [ScreensEnum.Wallet]: undefined;
  [ScreensEnum.CollectiblesHome]: undefined;
  [ScreensEnum.TokenScreen]: { descriptor: TokenScreenDescriptor };
  [ScreensEnum.TokenInfo]: { descriptor: TokenScreenDescriptor };
  [ScreensEnum.Delegation]: undefined;
  [ScreensEnum.ManageAssets]: { collectibles: boolean };
  [ScreensEnum.Activity]: undefined;
  [ScreensEnum.ScanQrCode]: undefined;
  [ScreensEnum.SyncQrCode]: undefined;
  [ScreensEnum.Notifications]: undefined;
  [ScreensEnum.NotificationsItem]: { id: number };
  [ScreensEnum.Buy]: undefined;
  [ScreensEnum.BuyWithCreditCard]: undefined;
  [ScreensEnum.Exolix]: undefined;
  [ScreensEnum.Collection]: {
    collectionContract: string;
    collectionName: string;
    type: ObjktCollectionType;
    galleryPk: number | undefined;
  };

  [ScreensEnum.Earn]: undefined;
  [ScreensEnum.Farming]: undefined;
  [ScreensEnum.PreviousEarnDeposits]: undefined;

  /** DApps stack **/
  [ScreensEnum.DApps]: undefined;

  /** Swap stack **/
  [ScreensEnum.SwapScreen]?:
    | { chainKind?: TempleChainKind.Tezos; inputToken?: TokenInterface; outputToken?: TokenInterface }
    | {
        chainKind: TempleChainKind.EVM;
        chainId: number;
        inputAsset?: EvmSwapAssetDescriptor;
        outputAsset?: EvmSwapAssetDescriptor;
      };
  [ScreensEnum.SwapSettingsScreen]: undefined;

  /** Market stack **/
  [ScreensEnum.Market]: undefined;

  /** Settings stack **/
  [ScreensEnum.Settings]: undefined;
  [ScreensEnum.ManageAccounts]: undefined;
  [ScreensEnum.Contacts]: undefined;
  [ScreensEnum.About]: undefined;
  [ScreensEnum.DAppsSettings]: undefined;
  [ScreensEnum.FiatSettings]: undefined;
  [ScreensEnum.SecureSettings]: undefined;
  [ScreensEnum.Networks]: undefined;
  [ScreensEnum.NetworkSettings]: { chainId: ChainId };
  [ScreensEnum.Backup]: undefined;
  [ScreensEnum.ManualBackup]: undefined;
  [ScreensEnum.CloudBackup]: undefined;
  [ScreensEnum.AdvancedFeaturesSettings]: undefined;
  [ScreensEnum.Debug]: undefined;
  [ScreensEnum.Blank]: undefined;
};

export const walletStackScreens = [
  ScreensEnum.Wallet,
  ScreensEnum.TokenScreen,
  ScreensEnum.TokenInfo,
  ScreensEnum.Delegation,
  ScreensEnum.ManageAssets,
  ScreensEnum.Activity,
  ScreensEnum.ScanQrCode,
  ScreensEnum.Buy,
  ScreensEnum.BuyWithCreditCard,
  ScreensEnum.Earn,
  ScreensEnum.Farming,
  ScreensEnum.PreviousEarnDeposits,
  ScreensEnum.Exolix,
  ScreensEnum.Notifications,
  ScreensEnum.NotificationsItem,
  ScreensEnum.Blank
];
export const nftStackScreens = [ScreensEnum.CollectiblesHome, ScreensEnum.Collection, ModalsEnum.CollectibleModal];
export const dAppsStackScreens = [ScreensEnum.DApps];
export const swapStackScreens = [ScreensEnum.SwapScreen, ScreensEnum.SwapSettingsScreen];
export const marketStackScreens = [ScreensEnum.Market];
export const settingsStackScreens = [
  ScreensEnum.Settings,
  ScreensEnum.ManageAccounts,
  ScreensEnum.Contacts,
  ScreensEnum.About,
  ScreensEnum.DAppsSettings,
  ScreensEnum.FiatSettings,
  ScreensEnum.SecureSettings,
  ScreensEnum.Networks,
  ScreensEnum.NetworkSettings,
  ScreensEnum.Backup,
  ScreensEnum.ManualBackup,
  ScreensEnum.CloudBackup,
  ScreensEnum.AdvancedFeaturesSettings
];
