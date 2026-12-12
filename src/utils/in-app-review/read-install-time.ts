import DeviceInfo from 'react-native-device-info';

let installTimeMs: number | null | undefined;

export const readInstallTime = async () => {
  if (installTimeMs !== undefined) {
    return installTimeMs;
  }

  try {
    const value = await DeviceInfo.getFirstInstallTime();
    installTimeMs = Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    installTimeMs = null;
  }

  return installTimeMs;
};
