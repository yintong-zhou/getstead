import { db } from "../auth/database.ts";
import { ApiError } from "./errors.ts";
import { Reader } from "./validate.ts";

const select = { excludeCash: true, accrualBasis: true } as const;

export async function getCashReporting(userId: string) {
  return db().user.findUniqueOrThrow({ where: { id: userId }, select });
}

/** Either setting, or both: `excludeCash` and `accrualBasis` (true = accrual, false = cash). */
export async function updateCashReporting(userId: string, input: Record<string, unknown>) {
  const reader = new Reader(input);
  const excludeCash = reader.optionalBool("excludeCash");
  const accrualBasis = reader.optionalBool("accrualBasis");
  reader.done();
  if (excludeCash === undefined && accrualBasis === undefined) throw new ApiError(422, "validation", "excludeCash");
  return db().user.update({ where: { id: userId }, data: { excludeCash, accrualBasis }, select });
}
