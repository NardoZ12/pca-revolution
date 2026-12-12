export type JustificationReviewResult =
  | { ok: true }
  | { ok: false; error: unknown };

export async function performJustificationReview(
  review: () => Promise<void>,
): Promise<JustificationReviewResult> {
  try {
    await review();
    return { ok: true };
  } catch (error) {
    return { ok: false, error };
  }
}
