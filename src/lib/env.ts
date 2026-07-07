export function env(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim().length > 0 ? value : undefined;
}

export function appUrl(requestUrl?: string): string {
  if (env("APP_URL")) {
    return env("APP_URL")!;
  }

  if (requestUrl) {
    const url = new URL(requestUrl);
    return `${url.protocol}//${url.host}`;
  }

  return "http://localhost:3000";
}

export function hasRealComposioKey(): boolean {
  return Boolean(env("COMPOSIO_API_KEY")) && env("COMPOSIO_API_KEY") !== "replace-me";
}

export function demoModeEnabled(): boolean {
  return env("AVEN_DEMO_MODE") !== "false";
}
