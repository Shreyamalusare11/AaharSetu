const requiredDatabase = "aaharsetu_test";

export function assertIsolatedVerificationDatabase(databaseUrl: string) {
  let databaseName = "";
  try {
    databaseName = decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
  } catch {
    throw new Error(`Verification suites require DATABASE_URL to target ${requiredDatabase}.`);
  }
  if (databaseName !== requiredDatabase) {
    throw new Error(`Verification suites require DATABASE_URL to target ${requiredDatabase}; refusing database ${databaseName || "(empty)"}.`);
  }
}
