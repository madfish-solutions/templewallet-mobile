import AsyncStorage from '@react-native-async-storage/async-storage';
import { nanoid } from '@reduxjs/toolkit';
import { InMemorySigner } from '@taquito/signer';
import { generateMnemonic, mnemonicToSeed, mnemonicToSeedSync, validateMnemonic } from 'bip39';
import { range } from 'lodash-es';
import {
  getAllGenericPasswordServices,
  getGenericPassword,
  getSupportedBiometryType,
  resetGenericPassword,
  setGenericPassword,
  UserCredentials
} from 'react-native-keychain';
import { BehaviorSubject, firstValueFrom, forkJoin, from, Observable, of, timer } from 'rxjs';
import { catchError, concatMap, finalize, map, mapTo, switchMap, tap, toArray } from 'rxjs/operators';
import { isAddress as isEvmAddress } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

import { MAX_SYNCED_HD_ACCOUNTS } from 'src/config/wallet.const.ts';
import { AccountTypeEnum } from 'src/enums/account-type.enum';
import { TempleChainKind } from 'src/enums/temple-chain-kind.enum';
import { Account, DeletableAccount, HDAccount, ImportedMultichainAccount } from 'src/interfaces/account.interfaces';
import { getAccountAddressForEvm, getAccountAddressForTezos } from 'src/utils/account.utils';
import { decryptString$, EncryptedData, encryptString$, hashPassword$ } from 'src/utils/crypto.util';
import { isDefined } from 'src/utils/is-defined';
import {
  getBiometryKeychainOptions,
  getGenericPasswordOptions,
  getKeychainOptions,
  PASSWORD_CHECK_KEY,
  PASSWORD_STORAGE_KEY,
  SHELTER_VERSION_STORAGE_KEY,
  shouldMoveToSoftwareInV1
} from 'src/utils/keychain.utils';
import {
  AccountCredentials,
  evmHdKeyToAccountCredentials,
  getEvmDerivationPath,
  getPublicKeyAndHash$,
  getTezosDerivationPath,
  mnemonicToPrivateKey,
  privateKeyToEvmAccountCredentials,
  privateKeyToTezosAccountCredentials,
  seedToEvmHdKey,
  seedToTezosAccountCredentials,
  seedToTezosPrivateKey
} from 'src/utils/keys.utils';
import { throwError$ } from 'src/utils/rxjs.utils';
import { getSaplingDerivationPath } from 'src/utils/sapling/address-utils';
import { InMemorySpendingKey } from 'src/utils/sapling/sapling-keys';

import { ImportWalletResult } from './interfaces/import-wallet-result.interface';
import { hasSameChainAddress } from './utils/common.utils.ts';
import { deriveSaskFromPrivateKey } from './utils/derive-sask-from-private-key.util';

const EMPTY_PASSWORD_HASH = '';
export const FATAL_MIGRATION_ERROR_MESSAGE = 'Please, reset your wallet to complete migration';
const MIGRATION_WITH_BIOMETRY_ERROR_MESSAGE = 'Confirm the migration using your biometrics and try again.';
const MIGRATION_WITHOUT_BIOMETRY_ERROR_MESSAGE = 'Please, try again.';

interface PasswordServiceMigrationResultBase {
  isSuccess: boolean;
  error?: unknown;
  readPassword: false | UserCredentials;
}

interface DerivedHdAccount {
  account: HDAccount;
  saplingSpendingKey: string;
}

interface SuccessPasswordServiceMigrationResult extends PasswordServiceMigrationResultBase {
  isSuccess: true;
  error?: undefined;
  readPassword: UserCredentials;
}

interface FailedPasswordServiceMigrationResult extends PasswordServiceMigrationResultBase {
  isSuccess: false;
}

type PasswordServiceMigrationResult = SuccessPasswordServiceMigrationResult | FailedPasswordServiceMigrationResult;

export class Shelter {
  private static revertMigrationFromChip = async (
    passwordServices: string[],
    migrationResults: PasswordServiceMigrationResult[]
  ) => {
    const shelterVersion = await Shelter.getShelterVersion();

    await Promise.all(
      passwordServices.map(async (passwordService, index) => {
        const migrationResult = migrationResults[index];
        const oldPasswordServiceOptions = getGenericPasswordOptions(passwordService, shelterVersion);

        if (migrationResult.isSuccess) {
          const { username, password } = migrationResult.readPassword;
          const result = await setGenericPassword(username, password, oldPasswordServiceOptions);

          if (result === false) {
            throw new Error(FATAL_MIGRATION_ERROR_MESSAGE);
          }
        } else if (isDefined(migrationResult.error)) {
          const { error } = migrationResult;

          if (error instanceof Error) {
            const errorWithCodeMatchResult = error.message.match(/^code: (\d+)/);
            const codeNumber = errorWithCodeMatchResult ? Number(errorWithCodeMatchResult[1]) : undefined;

            // A user cancelled biometric authentication
            if (codeNumber === 13) {
              return;
            }
          }

          throw new Error(FATAL_MIGRATION_ERROR_MESSAGE);
        } else {
          if (migrationResult.readPassword === false) {
            return;
          }

          const { username, password } = migrationResult.readPassword;
          const result = await setGenericPassword(username, password, oldPasswordServiceOptions);

          if (result === false) {
            throw new Error(FATAL_MIGRATION_ERROR_MESSAGE);
          }
        }
      })
    );
  };

  private static migrateFromChip = async () => {
    const passwordServices = await getAllGenericPasswordServices();
    const shelterVersion = await Shelter.getShelterVersion();
    const hasBiometry = passwordServices.some(serviceName => serviceName.includes(PASSWORD_STORAGE_KEY));

    const migrationResults = await Promise.all(
      passwordServices.map(async (passwordService): Promise<PasswordServiceMigrationResult> => {
        let readPassword: false | UserCredentials = false;
        try {
          const oldPasswordServiceOptions = getGenericPasswordOptions(passwordService, shelterVersion);
          readPassword = await getGenericPassword(oldPasswordServiceOptions);

          if (readPassword === false) {
            return { isSuccess: false, readPassword };
          }

          await resetGenericPassword(oldPasswordServiceOptions);
          const newPasswordServiceOptions = getGenericPasswordOptions(passwordService, shelterVersion + 1);
          const result = await setGenericPassword(
            readPassword.username,
            readPassword.password,
            newPasswordServiceOptions
          );

          return { isSuccess: result !== false, readPassword };
        } catch (e) {
          return { error: e, isSuccess: false, readPassword };
        }
      })
    );

    if (migrationResults.every(({ isSuccess }) => isSuccess)) {
      return;
    }

    await Shelter.revertMigrationFromChip(passwordServices, migrationResults);

    throw new Error(hasBiometry ? MIGRATION_WITH_BIOMETRY_ERROR_MESSAGE : MIGRATION_WITHOUT_BIOMETRY_ERROR_MESSAGE);
  };

  private static migrateFromSamsungOrGoogleChip = async () =>
    shouldMoveToSoftwareInV1 && (await Shelter.migrateFromChip());

  private static migrations = [Shelter.migrateFromSamsungOrGoogleChip];
  private static targetShelterVersion = Shelter.migrations.length;

  private static setShelterVersion = (version: number) =>
    AsyncStorage.setItem(SHELTER_VERSION_STORAGE_KEY, String(version));

  private static _passwordHash$ = new BehaviorSubject(EMPTY_PASSWORD_HASH);

  private static saveSensitiveData$ = (data: Record<string, string>, passwordHash?: string) =>
    Shelter.getShelterVersion$().pipe(
      switchMap(shelterVersion =>
        forkJoin(
          Object.entries(data).map(async ([key, value]) => {
            const encryptedData = await firstValueFrom(
              encryptString$(value, passwordHash ?? Shelter._passwordHash$.getValue())
            );
            const result = await setGenericPassword(
              key,
              JSON.stringify(encryptedData),
              getKeychainOptions(key, shelterVersion)
            );

            if (result === false) {
              throw new Error('Failed to save sensitive data');
            }

            return result;
          })
        )
      )
    );

  private static decryptSensitiveData$ = (key: string, passwordHash: string) =>
    Shelter.getShelterVersion$().pipe(
      switchMap(shelterVersion => from(getGenericPassword(getKeychainOptions(key, shelterVersion)))),
      switchMap(rawKeychainData =>
        rawKeychainData === false ? throwError$(`No record in Keychain [${key}]`) : of(rawKeychainData)
      ),
      map((rawKeychainData): EncryptedData => JSON.parse(rawKeychainData.password)),
      switchMap(keychainData => decryptString$(keychainData, passwordHash)),
      switchMap(value => (value === undefined ? throwError$(`Failed to decrypt value [${key}]`) : of(value)))
    );

  static getShelterVersion = async () => {
    const rawStoredVersion = await AsyncStorage.getItem(SHELTER_VERSION_STORAGE_KEY);

    if (isDefined(rawStoredVersion)) {
      return Number(rawStoredVersion);
    }

    // TODO: modify the logic as new version appears if necessary
    const passwordCheckKey = await getGenericPassword(getKeychainOptions(PASSWORD_CHECK_KEY, 0));
    const shelterIsEmpty = passwordCheckKey === false;

    return shelterIsEmpty ? Shelter.migrations.length : 0;
  };

  static getShelterVersion$ = () => from(Shelter.getShelterVersion());

  static newMigrationsExist = async () => (await Shelter.getShelterVersion()) < Shelter.targetShelterVersion;

  static isLocked$ = Shelter._passwordHash$.pipe(map(password => password === EMPTY_PASSWORD_HASH));

  static getIsLocked = () => Shelter._passwordHash$.getValue() === EMPTY_PASSWORD_HASH;

  static lockApp = () => Shelter._passwordHash$.next(EMPTY_PASSWORD_HASH);

  static saveAccountCredentials$ = (credentials: AccountCredentials, passwordHash?: string) =>
    Shelter.saveSensitiveData$(
      {
        [credentials.address]: credentials.privateKey
      },
      passwordHash
    );

  private static deriveAndSaveHdAccount$ = ({
    seed,
    evmHdKey,
    saplingSeed,
    name,
    hdIndex,
    passwordHash
  }: {
    seed: Buffer;
    evmHdKey: ReturnType<typeof seedToEvmHdKey>;
    saplingSeed: Buffer;
    name: string;
    hdIndex: number;
    passwordHash?: string;
  }) =>
    forkJoin([
      from(seedToTezosAccountCredentials(seed, hdIndex)),
      of(evmHdKeyToAccountCredentials(evmHdKey, hdIndex))
    ]).pipe(
      switchMap(([tezosCredentials, evmCredentials]) =>
        forkJoin([
          InMemorySpendingKey.deriveSaskFromSeed(saplingSeed, getSaplingDerivationPath(hdIndex)),
          Shelter.saveAccountCredentials$(tezosCredentials, passwordHash),
          Shelter.saveAccountCredentials$(evmCredentials, passwordHash)
        ]).pipe(
          switchMap(([sask]) =>
            Shelter.saveSaplingSpendingKey$(tezosCredentials.address, sask, passwordHash).pipe(
              mapTo<DerivedHdAccount>({
                account: {
                  id: nanoid(),
                  type: AccountTypeEnum.HD,
                  name,
                  tezosAddress: tezosCredentials.address,
                  tezosPublicKey: tezosCredentials.publicKey,
                  evmAddress: evmCredentials.address,
                  evmPublicKey: evmCredentials.publicKey,
                  hdIndex
                },
                saplingSpendingKey: sask
              })
            )
          )
        )
      )
    );

  static unlockApp$ = (password: string, account: Account | undefined) =>
    hashPassword$(password).pipe(
      switchMap(passwordHash =>
        Shelter.decryptSensitiveData$(PASSWORD_CHECK_KEY, passwordHash).pipe(
          switchMap(value => {
            if (value === null) {
              return of(false);
            }

            const tezosAddress = account ? getAccountAddressForTezos(account) : undefined;
            const restoreSaplingSpendingKey$ =
              account && tezosAddress
                ? Shelter.revealSaplingSpendingKey$(tezosAddress, passwordHash).pipe(
                    switchMap(sask => {
                      if (sask) {
                        return of(sask);
                      }

                      return (
                        account.type === AccountTypeEnum.HD
                          ? Shelter.restoreHdAccountSaplingSpendingKey$(account.hdIndex, passwordHash)
                          : Shelter.restoreImportedAccountSaplingSpendingKey$(tezosAddress, passwordHash)
                      ).pipe(catchError(() => of(undefined)));
                    })
                  )
                : of(undefined);

            return restoreSaplingSpendingKey$.pipe(
              tap(() => Shelter._passwordHash$.next(passwordHash)),
              map(() => true)
            );
          }),
          catchError(() => of(false))
        )
      )
    );

  static importWallet$ = (
    seedPhrase: string,
    password: string,
    hdAccountsLength = 1
  ): Observable<ImportWalletResult | undefined> => {
    if (!validateMnemonic(seedPhrase)) {
      return throwError$('Mnemonic not validated');
    }

    const clampedHdAccountsLength = Math.min(hdAccountsLength, MAX_SYNCED_HD_ACCOUNTS);

    return hashPassword$(password).pipe(
      switchMap(passwordHash =>
        forkJoin([Promise.resolve(passwordHash), Shelter.setShelterVersion(Shelter.targetShelterVersion)])
      ),
      switchMap(([passwordHash]) => {
        Shelter._passwordHash$.next(passwordHash);

        return Shelter.saveSensitiveData$(
          {
            seedPhrase,
            [PASSWORD_CHECK_KEY]: generateMnemonic(128)
          },
          passwordHash
        ).pipe(
          switchMap(() => from(mnemonicToSeed(seedPhrase))),
          switchMap(seed => {
            const evmHdKey = seedToEvmHdKey(seed);
            const saplingSeed = InMemorySpendingKey.getSaplingSeed(seed);

            return from(range(0, clampedHdAccountsLength)).pipe(
              concatMap(hdAccountIndex =>
                timer(0).pipe(
                  switchMap(() =>
                    Shelter.deriveAndSaveHdAccount$({
                      seed,
                      evmHdKey,
                      saplingSeed,
                      name: `Account ${hdAccountIndex + 1}`,
                      hdIndex: hdAccountIndex,
                      passwordHash
                    })
                  ),
                  switchMap(({ account, saplingSpendingKey }) =>
                    from(new InMemorySpendingKey(saplingSpendingKey).getSaplingCredentials()).pipe(
                      map(saplingCredentials => ({ account, saplingCredentials }))
                    )
                  )
                )
              ),
              toArray(),
              map(importedAccounts => ({
                accounts: importedAccounts.map(({ account }) => account),
                saplingCredentials: importedAccounts.map(({ account, saplingCredentials }) => ({
                  publicKeyHash: account.tezosAddress,
                  ...saplingCredentials
                }))
              })),
              finalize(() => {
                seed.fill(0);
                saplingSeed.fill(0);
              })
            );
          })
        );
      }),
      catchError(error => {
        console.error(error);

        return of(undefined);
      })
    );
  };

  static createImportedChainAccount$ = (
    privateKey: string,
    name: string,
    chain: TempleChainKind
  ): Observable<Account> => {
    return (
      chain === TempleChainKind.EVM
        ? from(Promise.resolve().then(() => privateKeyToEvmAccountCredentials(privateKey)))
        : from(privateKeyToTezosAccountCredentials(privateKey))
    ).pipe(
      switchMap(credentials => {
        if (chain === TempleChainKind.EVM) {
          return Shelter.saveAccountCredentials$(credentials).pipe(
            mapTo<Account>({
              id: nanoid(),
              name,
              chain,
              type: AccountTypeEnum.IMPORTED_CHAIN,
              address: credentials.address,
              publicKey: credentials.publicKey
            })
          );
        }

        return Shelter.saveAccountCredentials$(credentials).pipe(
          mapTo<Account>({
            id: nanoid(),
            name,
            chain,
            type: AccountTypeEnum.IMPORTED_CHAIN,
            address: credentials.address,
            publicKey: credentials.publicKey
          })
        );
      })
    );
  };

  static createImportedMultichainAccount$ = (
    seedPhrase: string,
    name: string
  ): Observable<ImportedMultichainAccount> => {
    if (!validateMnemonic(seedPhrase)) {
      return throwError$('Mnemonic not validated');
    }

    const defaultAccountIndex = 0;

    return forkJoin([
      from(
        Promise.resolve().then(() => {
          const { privateKey } = mnemonicToPrivateKey(
            seedPhrase,
            message => new Error(message),
            getTezosDerivationPath(defaultAccountIndex)
          );

          return privateKeyToTezosAccountCredentials(privateKey);
        })
      ),
      from(
        Promise.resolve().then(() => {
          const { privateKey } = mnemonicToPrivateKey(
            seedPhrase,
            message => new Error(message),
            getEvmDerivationPath(defaultAccountIndex)
          );

          return privateKeyToEvmAccountCredentials(privateKey);
        })
      )
    ]).pipe(
      switchMap(([tezosCredentials, evmCredentials]) =>
        forkJoin([
          InMemorySpendingKey.deriveSaskFromMnemonic(seedPhrase, getSaplingDerivationPath(defaultAccountIndex)),
          Shelter.saveAccountCredentials$(tezosCredentials),
          Shelter.saveAccountCredentials$(evmCredentials)
        ]).pipe(
          switchMap(([saplingSpendingKey]) =>
            Shelter.saveSaplingSpendingKey$(tezosCredentials.address, saplingSpendingKey)
          ),
          mapTo<ImportedMultichainAccount>({
            id: nanoid(),
            name,
            type: AccountTypeEnum.IMPORTED_MULTICHAIN,
            tezosAddress: tezosCredentials.address,
            tezosPublicKey: tezosCredentials.publicKey,
            evmAddress: evmCredentials.address as HexString,
            evmPublicKey: evmCredentials.publicKey
          })
        )
      )
    );
  };

  static createHdAccount$ = (
    name: string,
    accountIndex = 0,
    existingAccounts: Account[] = [],
    explicitAccountIndex = false
  ): Observable<Account | undefined> =>
    Shelter.revealSeedPhrase$().pipe(
      switchMap(seedPhrase =>
        from(mnemonicToSeed(seedPhrase)).pipe(
          switchMap(seed => {
            const evmHdKey = seedToEvmHdKey(seed);
            const saplingSeed = InMemorySpendingKey.getSaplingSeed(seed);

            return forkJoin([
              from(seedToTezosAccountCredentials(seed, accountIndex)),
              of(evmHdKeyToAccountCredentials(evmHdKey, accountIndex))
            ]).pipe(
              switchMap(([tezosCredentials, evmCredentials]) => {
                const collisionAccounts = explicitAccountIndex
                  ? existingAccounts
                  : existingAccounts.filter(({ type }) => type !== AccountTypeEnum.HD);
                const hasCollision =
                  hasSameChainAddress(collisionAccounts, TempleChainKind.Tezos, tezosCredentials.address) ||
                  hasSameChainAddress(collisionAccounts, TempleChainKind.EVM, evmCredentials.address);

                if (hasCollision) {
                  return explicitAccountIndex ? throwError$('Account already exists') : of(undefined);
                }

                return Shelter.deriveAndSaveHdAccount$({
                  seed,
                  evmHdKey,
                  saplingSeed,
                  name,
                  hdIndex: accountIndex
                }).pipe(map(({ account }) => account));
              }),
              finalize(() => {
                seed.fill(0);
                saplingSeed.fill(0);
              })
            );
          }),
          catchError(error =>
            explicitAccountIndex ? throwError$(error instanceof Error ? error.message : String(error)) : of(undefined)
          )
        )
      )
    );

  static revealAccountPrivateKey$ = (address: string, passwordHash?: string) => {
    const decrypt$ = Shelter.decryptSensitiveData$(address, passwordHash ?? Shelter._passwordHash$.getValue());

    return (
      isEvmAddress(address)
        ? decrypt$
        : decrypt$.pipe(
            switchMap(privateKeySeed => InMemorySigner.fromSecretKey(privateKeySeed)),
            switchMap(signer => signer.secretKey())
          )
    ).pipe(catchError(() => of(undefined)));
  };

  static revealSeedPhrase$ = (passwordHash?: string) =>
    Shelter.decryptSensitiveData$('seedPhrase', passwordHash ?? Shelter._passwordHash$.getValue());

  private static getSaplingSkKey = (address: string) => `sapling_sk_${address}`;

  static saveSaplingSpendingKey$ = (address: string, sask: string, passwordHash?: string) =>
    Shelter.saveSensitiveData$({ [this.getSaplingSkKey(address)]: sask }, passwordHash);

  static revealSaplingSpendingKey$ = (address: string, passwordHash?: string) =>
    Shelter.decryptSensitiveData$(
      this.getSaplingSkKey(address),
      passwordHash ?? Shelter._passwordHash$.getValue()
    ).pipe(catchError(() => of(undefined)));

  static removeAccountCredentials$ = (account: DeletableAccount) => {
    const tezosAddress = getAccountAddressForTezos(account);
    const keys = [
      tezosAddress,
      getAccountAddressForEvm(account),
      tezosAddress ? Shelter.getSaplingSkKey(tezosAddress) : undefined
    ].filter(isDefined);

    return Shelter.getShelterVersion$().pipe(
      switchMap(shelterVersion =>
        forkJoin(keys.map(key => resetGenericPassword(getKeychainOptions(key, shelterVersion))))
      )
    );
  };

  static restoreHdAccountSaplingSpendingKey$ = (hdAccountIndex: number, passwordHash?: string) =>
    Shelter.revealSeedPhrase$(passwordHash).pipe(
      switchMap(seedPhrase => {
        const seed = mnemonicToSeedSync(seedPhrase);
        const privateKey = seedToTezosPrivateKey(seed, getTezosDerivationPath(hdAccountIndex));

        return forkJoin([
          InMemorySpendingKey.deriveSaskFromMnemonic(seedPhrase, getSaplingDerivationPath(hdAccountIndex)),
          getPublicKeyAndHash$(privateKey)
        ] as const);
      }),
      switchMap(([sask, [, address]]) =>
        this.saveSaplingSpendingKey$(address, sask, passwordHash).pipe(map(() => sask))
      )
    );

  static restoreImportedAccountSaplingSpendingKey$ = (address: string, passwordHash?: string) =>
    Shelter.revealAccountPrivateKey$(address, passwordHash).pipe(
      switchMap(privateKey => {
        if (privateKey) {
          return from(deriveSaskFromPrivateKey(privateKey));
        }

        throw new Error('Failed to reveal private key');
      }),
      switchMap(sask => this.saveSaplingSpendingKey$(address, sask, passwordHash).pipe(map(() => sask)))
    );

  static getTezosSigner$ = (address: string) =>
    Shelter.revealAccountPrivateKey$(address).pipe(
      switchMap(value => (value === undefined ? throwError$('Failed to reveal private key') : of(value))),
      map(privateKey => new InMemorySigner(privateKey))
    );

  static getEvmAccount$ = (address: HexString) =>
    Shelter.revealAccountPrivateKey$(address).pipe(
      switchMap(value => (value === undefined ? throwError$('Failed to reveal private key') : of(value))),
      map(privateKey => privateKeyToAccount(privateKey as HexString))
    );

  static enableBiometryPassword$ = (password: string) =>
    forkJoin([Shelter.getShelterVersion(), getSupportedBiometryType()]).pipe(
      switchMap(([shelterVersion, supportedBiometryType]) =>
        isDefined(supportedBiometryType)
          ? setGenericPassword(PASSWORD_STORAGE_KEY, JSON.stringify(password), {
              ...getBiometryKeychainOptions(shelterVersion),
              authenticationPrompt: {
                title: 'Authenticate to enable biometry',
                cancel: 'Cancel'
              }
            })
          : of(false)
      ),
      catchError(() => of(false))
    );

  static disableBiometryPassword$ = () =>
    Shelter.getShelterVersion$().pipe(
      switchMap(shelterVersion => from(resetGenericPassword(getKeychainOptions(PASSWORD_STORAGE_KEY, shelterVersion))))
    );

  static getBiometryPassword = async () =>
    Shelter.getShelterVersion().then(shelterVersion => getGenericPassword(getBiometryKeychainOptions(shelterVersion)));

  static isPasswordCorrect$ = (password: string) =>
    hashPassword$(password).pipe(map(passwordHash => passwordHash === Shelter._passwordHash$.getValue()));

  static doMigrations$ = () => {
    return Shelter.getShelterVersion$().pipe(
      switchMap(shelterVersion =>
        range(shelterVersion, Shelter.targetShelterVersion).reduce<Observable<void>>(
          (acc, version) =>
            acc.pipe(
              switchMap(() => from(Shelter.migrations[version]())),
              switchMap(() => from(Shelter.setShelterVersion(version + 1)))
            ),
          of(undefined)
        )
      )
    );
  };
}
