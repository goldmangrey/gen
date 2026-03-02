export function getBaseUrl(protocol: string, host: string): string {
  return `${protocol}://${host}`;
}

export function toIsoNow(): string {
  return new Date().toISOString();
}

