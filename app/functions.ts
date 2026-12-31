import crypto from "node:crypto";

export const createSignature = async (dataString: string): Promise<string> => {
  const secretKey = process.env.URL_LOCKER_KEY || "";

  const hmac = crypto.createHmac("sha256", secretKey);
  hmac.update(dataString);
  const fullHexSignature = hmac.digest("hex");

  return fullHexSignature.substring(0, 8);
};

export const readableAmountIN = (rawAmount: string): string => {
  if (!rawAmount || isNaN(Number(rawAmount))) return rawAmount;

  // 'en-IN' automatically formats with the Indian numbering system (1,00,000)
  return new Intl.NumberFormat("en-IN").format(Number(rawAmount));
};

export const readableAmountUS = (rawAmount: string): string => {
  if (!rawAmount || isNaN(Number(rawAmount))) return rawAmount;

  // 'en-IN' automatically formats with the Indian numbering system (1,00,000)
  return new Intl.NumberFormat("en-US").format(Number(rawAmount));
};

export const buildPaymentSignaturePayload = (input: {
  pn?: string | null;
  pa?: string | null;
  am: string | number;
  tn?: string | null;
  ct?: string | null;
  ci?: string | null;
  ra?: string | number | null;
  vurl?: string | null;
  paypalMeURL?: string | null;
})=> {
  const validCt =
      input.ct === "whatsapp" && (!input.ci || input.ci.length === 0)
          ? ""
          : input.ct || "";

  return [
    input.pa ?? "",
    String(input.am ?? ""),
    input.pn ?? "",
    input.tn ?? "",
    validCt,
    input.ci ?? "",
    input.ra != null ? String(input.ra) : "",
    input.vurl ?? "",
    ...(input.paypalMeURL ? [input.paypalMeURL] : []),
  ].join("|");
}

export const extractUsernameFromPaypalUrl = (url: string): string => {
  // Regex explanation:
  // /paypal\.me\/ - matches the literal "paypal.me/"
  // ([a-zA-Z0-9_-]+) - captures one or more letters, numbers, underscore, or hyphen (the username)
  // / - ends the regex
  const match = url.match(/paypal\.me\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : '';
};
