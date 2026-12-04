import { AccountTypeEnum } from 'src/enums/account-type.enum';
import { TempleChainKind } from 'src/enums/temple-chain-kind.enum';
import {
  mockEvmImportedAccount,
  mockHdAccount,
  mockNewHdAccount,
  mockTezosImportedAccount
} from 'src/interfaces/account.interface.mock';

import {
  accountMatchesSearch,
  getAccountAddressForEvm,
  getAccountAddressForTezos,
  getAccountForChain,
  getNewAccountName,
  toDeletableAccount
} from './account.utils';

describe('account facade helpers', () => {
  it('returns Tezos and EVM addresses for HD accounts', () => {
    expect(getAccountAddressForTezos(mockHdAccount)).toEqual(mockHdAccount.tezosAddress);
    expect(getAccountAddressForEvm(mockHdAccount)).toEqual(mockHdAccount.evmAddress);
    expect(getAccountForChain(mockHdAccount, TempleChainKind.EVM)).toEqual({
      id: mockHdAccount.id,
      chain: TempleChainKind.EVM,
      address: mockHdAccount.evmAddress,
      publicKey: mockHdAccount.evmPublicKey,
      type: mockHdAccount.type,
      name: mockHdAccount.name
    });
  });

  it('returns imported account address for chain facades', () => {
    expect(getAccountAddressForTezos(mockTezosImportedAccount)).toEqual(mockTezosImportedAccount.address);
    expect(getAccountAddressForEvm(mockEvmImportedAccount)).toEqual(mockEvmImportedAccount.address);
  });

  it.each([
    ['name', 'hd account', undefined],
    ['Tezos address', mockHdAccount.tezosAddress.toUpperCase(), undefined],
    ['EVM address', mockHdAccount.evmAddress.toLowerCase(), undefined],
    ['shielded address', 'zet1ShieldedAddress', 'zet1ShieldedAddress']
  ])('matches accounts by %s', (_, searchValue, saplingAddress) => {
    expect(accountMatchesSearch(mockHdAccount, searchValue, saplingAddress)).toBe(true);
  });

  it('rejects an unrelated account search', () => {
    expect(accountMatchesSearch(mockHdAccount, 'unrelated')).toBe(false);
  });
});

describe('toDeletableAccount', () => {
  it('should return every account except the first HD one and watch-only ones', () => {
    expect(toDeletableAccount(mockHdAccount)).toBeUndefined();
    expect(toDeletableAccount(mockNewHdAccount)).toBe(mockNewHdAccount);
    expect(toDeletableAccount(mockTezosImportedAccount)).toBe(mockTezosImportedAccount);
    expect(toDeletableAccount(mockEvmImportedAccount)).toBe(mockEvmImportedAccount);
    expect(toDeletableAccount({ ...mockEvmImportedAccount, type: AccountTypeEnum.WATCH_ONLY_DEBUG })).toBeUndefined();
  });
});

describe('getNewAccountName', () => {
  it('should number by account count and skip names that are already taken', () => {
    const firstAccount = { ...mockHdAccount, name: 'Account 1' };

    expect(getNewAccountName([firstAccount, { ...mockNewHdAccount, name: 'Account 2' }])).toEqual('Account 3');
    expect(getNewAccountName([firstAccount, { ...mockNewHdAccount, name: 'Account 3' }])).toEqual('Account 4');
  });
});
