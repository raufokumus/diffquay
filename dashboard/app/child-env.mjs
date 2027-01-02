// Windows treats environment names case-insensitively.
export function childEnv(source = process.env) {
  const omit =
    /^(?:DIFFQUAY_(?:GITHUB_TOKEN|WEBHOOK_URL|DB)|GH_TOKEN|GITHUB_TOKEN|NODE_AUTH_TOKEN|NPM_TOKEN|ACTIONS_RUNTIME_TOKEN|ACTIONS_ID_TOKEN_REQUEST_TOKEN)$/i;
  return Object.fromEntries(
    Object.entries(source).filter(([key]) => !omit.test(key)),
  );
}
