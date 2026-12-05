import { LimitedAccessFeatures } from "#winui/windows/application-model/LimitedAccessFeatures";
import { LimitedAccessFeatureStatus } from "#winui/windows/application-model/LimitedAccessFeatureStatus";
import { z } from "zod";

const unlockSchema = z.strictObject({
  featureId: z.string().min(1),
  token: z.string().min(1),
  attestation: z.string().min(1)
});

/** What Microsoft gives with an approved Limited Access Feature request. */
export type UnlockOptions = z.input<typeof unlockSchema>;

/**
 * Unlocks a Limited Access Feature such as the language model. Call it once,
 * before `LanguageModel.create`. It needs a package identity.
 *
 * @param options - The feature's id, its token and the attestation sentence.
 * @returns Whether the feature can now be used.
 */
export function unlockWindowsAiFeature(options: UnlockOptions) {
  const { featureId, token, attestation } = unlockSchema.parse(options);
  const { status } = LimitedAccessFeatures.tryUnlockFeature(featureId, token, attestation);
  return status === LimitedAccessFeatureStatus.Available || status === LimitedAccessFeatureStatus.AvailableWithoutToken;
}
