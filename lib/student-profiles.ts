export type ApiAgeGroup = "5_6" | "8_9";
export type DbAgeGroup = "AGE_5_6" | "AGE_8_9";

export function mapDbAgeGroupToApi(value: DbAgeGroup): ApiAgeGroup {
  return value === "AGE_5_6" ? "5_6" : "8_9";
}

export function mapApiAgeGroupToDb(value: ApiAgeGroup): DbAgeGroup {
  return value === "5_6" ? "AGE_5_6" : "AGE_8_9";
}

export function parseIdToBigInt(value: string): bigint | null {
  try {
    return BigInt(value);
  } catch {
    return null;
  }
}
