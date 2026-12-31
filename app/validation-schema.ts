import z from "zod";

export const UPI_REGEX = /^[a-zA-Z0-9.\-_]{2,50}@[a-zA-Z]{2,}$/;
export const PAYPAL_ME_PATTERN =
  "^(?:https?://)?(?:www\\.)?paypal\\.me/[A-Za-z0-9._\\-]+(?:/\\d+(?:\\.\\d{1,2})?(?:/?[A-Za-z]{3})?)?/?$";
export const PHONE_REGEX = /^\d{10,15}$/;

export const upiId = (message = "Invalid UPI ID") =>
  z.string().trim().regex(UPI_REGEX, { message });

export const generateLinkSchema = z
  .object({
    pa: upiId().optional(),
    am: z
      .union([z.string(), z.number()])
      .refine(
        (v) => /^\d+(\.\d{1,2})?$/.test(String(v)) && Number(v) > 0,
        "Amount must be a positive number with up to 2 decimals",
      ),
    pn: z.string().optional(),
    tn: z.string().optional(),
    ct: z.enum(["email", "whatsapp"]).optional(),
    ci: z.string().optional(),
    ra: upiId().optional(),
    vurl: z.url().optional(),
    paypalMeURL: z.url().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.ct === "whatsapp") {
      // Validate that `ci` is a valid phone number format for WhatsApp
      if (!data.ci) {
        ctx.addIssue({
          code: "custom",
          message: "Please provide phone number for WhatsApp",
          path: ["ci"],
        });
      }
      if (data.ci && !PHONE_REGEX.test(data.ci)) {
        ctx.addIssue({
          code: "custom",
          message: "Invalid phone number for WhatsApp",
          path: ["ci"],
        });
      }
    } else if (data.ct === "email") {
      // Validate that `ci` is a valid email address
      if (!z.email().safeParse(data.ci).success) {
        ctx.addIssue({
          code: "custom",
          message: "Invalid email address",
          path: ["ci"],
        });
      }
    }
    if (data.ci && !data.ct) {
      ctx.addIssue({
        code: "custom",
        message: `Please provide contact type, eg: "whatsapp" or "email"`,
        path: ["ct"],
      });
    }
    if (data.vurl && !data.ci) {
      ctx.addIssue({
        code: "custom",
        message: "Please provide contact information to send the VURL.",
        path: ["ci"],
      });
    }
    if (data.paypalMeURL && data.pa) {
      ctx.addIssue({
        code: "custom",
        message:
          "Only one payment method can be active at a time, choose between paypal.me or upi id",
        path: ["ci"],
      });
    }
    if (!data.paypalMeURL && !data.pa) {
      ctx.addIssue({
        code: "custom",
        message:
          "Atleast one payment medium to receive payment should be choosen, choose between paypal.me or upi id",
        path: ["ci"],
      });
    }
  });

export const verifyLinkSchema = generateLinkSchema.extend({
  sig: z.string().min(8, "Signature is required"),
});
