import { generateLinkSchema } from "~/validation-schema";
import type { Route } from "./+types/api.generate-link";
import {buildPaymentSignaturePayload, createSignature} from "~/functions";
import type { LoaderFunctionArgs } from "react-router";
import { corsHeaders } from "~/constants";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  // for browser preflight check
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  return new Response("Method Not Allowed", { status: 405 });
};

export async function action({ request }: Route.ActionArgs): Promise<Response> {
  try {
    const body = await request.json();
    const result = generateLinkSchema.safeParse(body);

    if (!result.success) {
      return Response.json(
        {
          success: false,
          message: "Validation Error",
          errors: result.error.issues,
        },
        { status: 400 },
      );
    }

    const { pn, pa, am, tn, ct, ci, ra, vurl, paypalMeURL } = result.data;
    let validCt;
    if (ct === "whatsapp" && ci?.length === 0) {
      validCt = "";
    } else {
      validCt = ct;
    }
    const paypalMeURLWithAmount =
      paypalMeURL && `${paypalMeURL.replace(/\/$/, "")}/${am}USD`;
    const dataToProtect = buildPaymentSignaturePayload({
      pn,
      pa,
      am,
      tn,
      ct,
      ci,
      ra,
      vurl,
      paypalMeURL: paypalMeURLWithAmount,
    });

    const signed = { pn, pa, am: String(am), tn, ct, ci, ra, vurl, paypalMeURL: paypalMeURLWithAmount };
    const signature = await createSignature(dataToProtect);

    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(signed)) {
      if (value) params.set(key, value);
    }
    params.set("sig", signature);
    const link = `${new URL(request.url).origin}/pay/?${params}`;

    return Response.json({
      success: true,
      message: "Successfully Generated Secure Payment Link",
      data: { link },
    });
  } catch (error) {
    console.error(error);
    return Response.json(
      { success: false, message: "Something Went Wrong!" },
      { status: 500 },
    );
  }
}
