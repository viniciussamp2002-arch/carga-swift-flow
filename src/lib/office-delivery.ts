/** Optional resources and proof never gate office delivery; the date remains required. */
export function officeDeliveryReady({ data, busy, carregandoCarga }: { data: string; busy: boolean; carregandoCarga: boolean }) {
  return Boolean(data.trim()) && !busy && !carregandoCarga;
}