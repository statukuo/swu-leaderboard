/** The first validation message of a failed safeParse, if any. */
export function firstError(result: { success: boolean; error?: { issues: { message: string }[] } }): string | undefined {
  return result.error?.issues[0]?.message;
}
