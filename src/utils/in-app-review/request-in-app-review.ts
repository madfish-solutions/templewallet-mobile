import InAppReview from 'react-native-in-app-review';

export const requestInAppReview = async () => {
  try {
    if (!InAppReview.isAvailable()) {
      return false;
    }

    await InAppReview.RequestInAppReview();

    return true;
  } catch {
    return false;
  }
};
