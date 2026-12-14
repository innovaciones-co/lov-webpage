/** Where the eSIM's page token waits while the buyer pays (the payment result page picks it up). */
export const esimTokenKey = (referenceCode: string) => `esim:${referenceCode}`;
