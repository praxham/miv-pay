import { useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import gpayIcon from "../assets/gpay.png";
import paytmIcon from "../assets/paytm.png";
import phonepayIcon from "../assets/phonepay.png";
import upiIcon from "../assets/upi.png";
import rupeeScanner from "../assets/rupee-scanner.svg";
import { UPI_REGEX, upiId } from "~/validation-schema";
import { useSearchParams } from "react-router";
import type { Route } from "../+types/root";
import {extractUsernameFromPaypalUrl, readableAmountIN, readableAmountUS} from "~/functions";

export function meta({ location }: Route.MetaArgs) {
  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://miv-pay.vercel.app";
  const searchParams = new URLSearchParams(location.search);
  const am = searchParams.get("am");
  const pn = searchParams.get("pn");
  const pa = searchParams.get("pa");
  const tn = searchParams.get("tn");
  const paypalMeURL = searchParams.get("paypalMeURL");
  const readableAmountValue = am && (pa ? `₹${readableAmountIN(am)}` : (paypalMeURL ? `$${readableAmountUS(am)}` : '')) || null;
  const recipient = pn ? `to ${pn}` : pa ? `to ${pa}` : "";
  const note = tn ? `for "${tn}"` : "";
  const title = am
    ? `Paying ${readableAmountValue} ${recipient} ${note}`.trim()
    : "MIV PAY";
  const description = `Secure UPI payment page ${recipient} ${note}`.trim();

  const ogImageUrl = `${origin}/api/og-image?${searchParams.toString()}`;

  return [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },

    { property: "og:image", content: ogImageUrl },
    { property: "og:image:type", content: "image/png" },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },

    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: ogImageUrl },
  ];
}

const paymentAppIcons = [gpayIcon, paytmIcon, phonepayIcon, upiIcon];

const Pay = () => {
  const [searchParams] = useSearchParams();
  const { pn, pa, am, tn, ct, ci, ra, vurl, paypalMeURL, sig } =
    Object.fromEntries(searchParams.entries());
  const readableAmountValue = am && (pa ? `₹${readableAmountIN(am)}` : (paypalMeURL ? `$${readableAmountUS(am)}` : '')) || null;
  const [isLinkValid, setIsLinkValid] = useState<boolean | null>(null);
  const [customerPaymentInfo, setCustomerPaymentInfo] = useState({
    upiId: ra ? ra : "",
    utr: "",
    paypalUsername: "",
    paypalTransactionID: ""
  });
  const upiQRRef = useRef<HTMLDivElement>(null);

  const updateCustomerPaymentInfo = (key: string, value: string | number) => {
    setCustomerPaymentInfo((prev) => ({ ...prev, [key]: value }));
  };

  const UPIPaymentURL = pa && `upi://pay?pa=${pa}${typeof pn === "string" ? `&pn=${encodeURIComponent(pn)}` : ""}&am=${am}&cu=INR${typeof tn === "string" ? `&tn=${encodeURIComponent(tn)}` : ""}`;
  const paypalUsername = extractUsernameFromPaypalUrl(paypalMeURL);

  useEffect(() => {
    const checkLinkValidity = async () => {
      try {
        console.log(JSON.stringify({
          pn,
          pa,
          am,
          tn,
          ct,
          ci,
          ra,
          vurl,
          paypalMeURL,
          sig,
        }))
        const response = await fetch("/api/verify-link", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            pn,
            pa,
            am,
            tn,
            ct,
            ci,
            ra,
            vurl,
            paypalMeURL,
            sig,
          }),
        });
        const data = await response.json();
        const isValid = data?.data?.isValid;
        setIsLinkValid(Boolean(isValid));
      } catch {
        setIsLinkValid(false);
      }
    };
    checkLinkValidity();
  }, [sig]);

  if (isLinkValid === null) {
    return (
      <div>
        <h1 className="font-semibold text-(--clr-grey-three) w-full text-center">
          Verifying secure link...
        </h1>
      </div>
    );
  }

  const handleShareQR = async () => {
    if (!upiQRRef.current) return;

    const canvas = upiQRRef.current.querySelector("canvas");
    if (!canvas) return;

    canvas.toBlob(async (blob) => {
      if (!blob) return;

      const file = new File([blob], "upi-qr-code.png", { type: "image/png" });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: "Share to UPI app and Pay",
            text: "Share this QR code to UPI app to make payment.",
            files: [file],
          });
        } catch (error) {
          console.error("Error sharing QR code:", error);
        }
      } else {
        const imageUrl = URL.createObjectURL(blob);
        const downloadLink = document.createElement("a");

        downloadLink.href = imageUrl;
        downloadLink.download = "upi-qr-code.png";

        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);
        URL.revokeObjectURL(imageUrl);
        alert("Your browser does not support file sharing.");
      }
    });
  };

  const submitTransactionID = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();

    const isUTRAvailable = Boolean(customerPaymentInfo.utr)
    const transactionVerificationID = isUTRAvailable ? customerPaymentInfo.utr : customerPaymentInfo.paypalTransactionID

    let vurlWithTransactionID = "";
    let targetOrigin = "";

    if (vurl) {
      try {
        const parsedVurl = new URL(vurl);
        targetOrigin = parsedVurl.origin;
        const paramKey = isUTRAvailable ? "utr" : "paypalTransactionID";
        parsedVurl.searchParams.set(paramKey, transactionVerificationID);
        vurlWithTransactionID = parsedVurl.toString();
        vurlWithTransactionID = parsedVurl.toString();
      } catch (err) {
        console.error("Invalid vurl provided:", err);
      }
    }

    // sends transaction id back to the tab which opened this page
    if (window.opener && targetOrigin) {
      window.opener.postMessage(
        {
          status: "SUCCESS",
          utr: customerPaymentInfo.utr,
          paypalTransactionID: customerPaymentInfo.paypalTransactionID
        },
        targetOrigin,
      );
    }

    const payerID = customerPaymentInfo.upiId ? customerPaymentInfo.upiId : customerPaymentInfo.paypalUsername
    const transactionVerificationType = isUTRAvailable ? 'UTR' : 'Paypal Transaction ID';

    let openedExternal = false;
    if (ct === "email") {
      const emailBody = `Please Verify Payment from ${payerID.toUpperCase()} ${tn ? `for Note: ${tn}` : ""} of amount ${readableAmountValue} with ${transactionVerificationType}: ${transactionVerificationID.toUpperCase()}

${
  vurl
    ? `Verify payment here:
${vurlWithTransactionID}`
    : ""
}`;

      const emailSubject = encodeURIComponent(
        `Verify payment from ${payerID.toUpperCase()} of ${readableAmountValue}`,
      );
      const emailURL = `mailto:${ci}?subject=${emailSubject}&body=${encodeURIComponent(emailBody)}`;

      window.open(emailURL, "_blank");
      openedExternal = true;
    } else if (ct === "whatsapp") {
      const wtspMessage = `Please Verify Payment from *${payerID.toUpperCase()}* ${tn ? `for Note: ${tn}` : ""}

*Amount:* ${readableAmountValue}
*${transactionVerificationType}:* ${transactionVerificationID.toUpperCase()}
${
  vurl
    ? `*Verify Payment Here:*
${vurlWithTransactionID}`
    : ""
}`;
      const whatsappURL = `https://wa.me/${ci}?text=${encodeURIComponent(wtspMessage)}`;
      window.open(whatsappURL, "_blank");
      openedExternal = true;
    }

    if (openedExternal) {
      window.setTimeout(() => window.close(), 500);
    } else {
      window.close();
    }
  };

  if (isLinkValid === true) {
    return (
      <div className="flex flex-col gap-4 bg-[#F7F8FB] p-4 rounded-(--corner-radius) mb-18 md:mb-0">
        <div className="flex flex-row gap-4 justify-between items-center">
          <div className="px-4 py-2 bg-black text-white w-fit rounded-(--corner-radius) font-extrabold">
            MIV-PAY
          </div>
          <span className="text-(--clr-grey-two) font-medium text-[0.87rem] flex flex-row items-center gap-1">
            <svg
              width="14px"
              height="14px"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <g id="SVGRepo_bgCarrier" stroke-width="0"></g>
              <g
                id="SVGRepo_tracerCarrier"
                stroke-linecap="round"
                stroke-linejoin="round"
              ></g>
              <g id="SVGRepo_iconCarrier">
                {" "}
                <path
                  d="M7 10.0288C7.47142 10 8.05259 10 8.8 10H15.2C15.9474 10 16.5286 10 17 10.0288M7 10.0288C6.41168 10.0647 5.99429 10.1455 5.63803 10.327C5.07354 10.6146 4.6146 11.0735 4.32698 11.638C4 12.2798 4 13.1198 4 14.8V16.2C4 17.8802 4 18.7202 4.32698 19.362C4.6146 19.9265 5.07354 20.3854 5.63803 20.673C6.27976 21 7.11984 21 8.8 21H15.2C16.8802 21 17.7202 21 18.362 20.673C18.9265 20.3854 19.3854 19.9265 19.673 19.362C20 18.7202 20 17.8802 20 16.2V14.8C20 13.1198 20 12.2798 19.673 11.638C19.3854 11.0735 18.9265 10.6146 18.362 10.327C18.0057 10.1455 17.5883 10.0647 17 10.0288M7 10.0288V8C7 5.23858 9.23858 3 12 3C14.7614 3 17 5.23858 17 8V10.0288"
                  stroke="var(--clr-grey-two)"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                ></path>{" "}
              </g>
            </svg>{" "}
            <span>Secure Link</span>
          </span>
        </div>
        <div className="flex flex-col gap-2 font-semibold">
          <span className="text-(--clr-grey-two)">Paying</span>
          <h1 className="font-extrabold text-6xl underline">
            {pa ? `₹${readableAmountIN(am)}` : (paypalMeURL ? `$${readableAmountUS(am)}` : '')}
          </h1>
          <span className="inline">
            {pn && <span>to {pn}</span>}{" "}
            {tn && (
              <span className="text-(--clr-grey-two) font-normal">
                for "{tn}"
              </span>
            )}
          </span>
          <span className="text-(--clr-grey-two) font-medium text-[0.87rem]">
            to {pa ? pa : paypalUsername}
          </span>
        </div>

        <div className="bg-white grid sm:grid-cols-[auto_1fr] md:grid-cols-[1fr_auto] gap-4 p-4 border-(--clr-border-grey-one) border border-dashed rounded-(--corner-radius)">
          <div
            ref={upiQRRef}
            className="w-fit mx-auto flex justify-center p-4 border border-(--clr-border-grey-one) rounded-(--corner-radius)"
          >
            <QRCodeCanvas
              value={UPIPaymentURL || paypalMeURL}
              level="H"
              size={200}
              style={{
                width: "fit-content",
                height: "auto",
                maxWidth: "200px",
              }}
            />
          </div>
          <div className="flex flex-col items-start gap-2 font-semibold">
            {paypalMeURL ? <div className='contents my-auto '>
              <svg
                    width="6em"
                    height="1.54em"
                      viewBox="52 161 694 195"
                    version="1.1"
                    xmlSpace="preserve"
                    xmlns="http://www.w3.org/2000/svg"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path
                      d="m168.38 169.85c-8.399-5.774-19.359-8.668-32.88-8.668h-52.346c-4.145 0-6.435 2.073-6.87 6.214l-21.265 133.48c-0.221 1.311 0.107 2.51 0.981 3.6 0.869 1.093 1.962 1.636 3.271 1.636h24.864c4.361 0 6.758-2.068 7.198-6.216l5.888-35.985c0.215-1.744 0.982-3.162 2.291-4.254 1.308-1.09 2.944-1.804 4.907-2.13 1.963-0.324 3.814-0.487 5.562-0.487 1.743 0 3.814 0.11 6.217 0.327 2.397 0.218 3.925 0.324 4.58 0.324 18.756 0 33.478-5.285 44.167-15.866 10.684-10.577 16.032-25.244 16.032-44.004 0-12.868-4.202-22.192-12.597-27.975zm-26.99 40.08c-1.094 7.635-3.926 12.649-8.506 15.049-4.581 2.403-11.124 3.597-19.629 3.597l-10.797 0.328 5.563-35.007c0.434-2.397 1.851-3.597 4.252-3.597h6.218c8.72 0 15.049 1.257 18.975 3.761 3.924 2.51 5.233 7.802 3.924 15.869z"
                      fill="#003087"
                    />
                    <path
                      d="m720.79 161.18h-24.208c-2.405 0-3.821 1.2-4.253 3.599l-21.267 136.1-0.328 0.654c0 1.096 0.437 2.127 1.311 3.109 0.868 0.979 1.963 1.471 3.271 1.471h21.595c4.138 0 6.429-2.068 6.871-6.215l21.265-133.81v-0.325c-2e-3 -3.053-1.424-4.58-4.257-4.58z"
                      fill="#009CDE"
                    />
                    <path
                      d="m428.31 213.86c0-1.088-0.438-2.126-1.306-3.106-0.875-0.981-1.857-1.474-2.945-1.474h-25.191c-2.404 0-4.366 1.096-5.89 3.271l-34.679 51.04-14.394-49.075c-1.096-3.488-3.493-5.236-7.198-5.236h-24.54c-1.093 0-2.075 0.492-2.942 1.474-0.875 0.98-1.309 2.019-1.309 3.106 0 0.44 2.127 6.871 6.379 19.303 4.252 12.434 8.833 25.848 13.741 40.244 4.908 14.394 7.468 22.031 7.688 22.898-17.886 24.43-26.826 37.518-26.826 39.26 0 2.838 1.417 4.254 4.253 4.254h25.191c2.399 0 4.361-1.088 5.89-3.271l83.427-120.4c0.433-0.433 0.651-1.193 0.651-2.289z"
                      fill="#003087"
                    />
                    <path
                      d="m662.89 209.28h-24.865c-3.056 0-4.904 3.599-5.559 10.797-5.677-8.72-16.031-13.088-31.083-13.088-15.704 0-29.065 5.89-40.077 17.668-11.016 11.779-16.521 25.631-16.521 41.551 0 12.871 3.761 23.121 11.285 30.752 7.524 7.639 17.611 11.451 30.266 11.451 6.323 0 12.757-1.311 19.3-3.926 6.544-2.617 11.665-6.105 15.379-10.469 0 0.219-0.222 1.198-0.654 2.942-0.44 1.748-0.655 3.06-0.655 3.926 0 3.494 1.414 5.234 4.254 5.234h22.576c4.138 0 6.541-2.068 7.193-6.216l13.415-85.389c0.215-1.309-0.111-2.507-0.981-3.599-0.876-1.087-1.964-1.634-3.273-1.634zm-42.694 64.452c-5.562 5.453-12.269 8.179-20.12 8.179-6.328 0-11.449-1.742-15.377-5.234-3.928-3.483-5.891-8.282-5.891-14.396 0-8.064 2.727-14.884 8.181-20.446 5.446-5.562 12.214-8.343 20.284-8.343 6.102 0 11.174 1.8 15.212 5.397 4.032 3.599 6.055 8.563 6.055 14.888-1e-3 7.851-2.783 14.505-8.344 19.955z"
                      fill="#009CDE"
                    />
                    <path
                      d="m291.23 209.28h-24.864c-3.058 0-4.908 3.599-5.563 10.797-5.889-8.72-16.25-13.088-31.081-13.088-15.704 0-29.065 5.89-40.078 17.668-11.016 11.779-16.521 25.631-16.521 41.551 0 12.871 3.763 23.121 11.288 30.752 7.525 7.639 17.61 11.451 30.262 11.451 6.104 0 12.433-1.311 18.975-3.926 6.543-2.617 11.778-6.105 15.704-10.469-0.875 2.616-1.309 4.907-1.309 6.868 0 3.494 1.417 5.234 4.253 5.234h22.574c4.141 0 6.543-2.068 7.198-6.216l13.413-85.389c0.215-1.309-0.112-2.507-0.981-3.599-0.873-1.087-1.962-1.634-3.27-1.634zm-42.695 64.614c-5.563 5.351-12.382 8.017-20.447 8.017-6.329 0-11.4-1.742-15.214-5.234-3.819-3.483-5.726-8.282-5.726-14.396 0-8.064 2.725-14.884 8.18-20.446 5.449-5.562 12.211-8.343 20.284-8.343 6.104 0 11.175 1.8 15.214 5.398 4.032 3.599 6.052 8.563 6.052 14.888 0 8.069-2.781 14.778-8.343 20.116z"
                      fill="#003087"
                    />
                    <path
                      d="m540.04 169.85c-8.398-5.774-19.356-8.668-32.879-8.668h-52.02c-4.364 0-6.765 2.073-7.197 6.214l-21.266 133.48c-0.221 1.312 0.106 2.511 0.981 3.601 0.865 1.092 1.962 1.635 3.271 1.635h26.826c2.617 0 4.361-1.416 5.235-4.252l5.89-37.949c0.216-1.744 0.98-3.162 2.29-4.254 1.309-1.09 2.943-1.803 4.908-2.13 1.962-0.324 3.812-0.487 5.562-0.487 1.743 0 3.814 0.11 6.214 0.327 2.399 0.218 3.931 0.324 4.58 0.324 18.76 0 33.479-5.285 44.168-15.866 10.688-10.577 16.031-25.244 16.031-44.004 2e-3 -12.867-4.199-22.191-12.594-27.974zm-33.534 53.82c-4.799 3.271-11.997 4.906-21.592 4.906l-10.47 0.328 5.562-35.007c0.432-2.397 1.849-3.597 4.252-3.597h5.887c4.798 0 8.614 0.218 11.454 0.653 2.831 0.44 5.562 1.799 8.179 4.089 2.618 2.291 3.926 5.618 3.926 9.98 0 9.16-2.402 15.375-7.198 18.648z"
                      fill="#009CDE"
                    />
                  </svg>
              <label className="max-w-41.75 hidden sm:block">
                Scan or click here to pay
              </label>
              <a href={paypalMeURL}
                target="_blank"
                rel="noopener noreferrer"
                className="styled-button w-full! text-center! mt-2 text-white! bg-blue-950! p-4 "
              >
                Open Paypal.me Link
              </a>
            </div> : <div className='contents'>
              <img
                  className="h-12 mb-2 hidden sm:block"
                  src={rupeeScanner}
                  alt=""
              />
              <label className="max-w-41.75 hidden sm:block">
                Scan with any UPI app to pay
              </label>
              <label className="w-full sm:hidden">
                Share QR code to any UPI app to pay
              </label>
              <div className="flex flex-row gap-4 align-center">
                {paymentAppIcons.map((icon, index) => (
                    <img key={index} className="h-8" src={icon} />
                ))}
              </div>
            </div>}

          </div>
        </div>
        {UPIPaymentURL && <button
            onClick={handleShareQR}
            className="styled-button-secondary w-full mt-2 block sm:hidden"
        >
          Share QR Code
        </button>}
        {ci && (
          <div className="flex flex-row items-center gap-2">
            <div className="-ml-5.5 w-4 aspect-square bg-white rounded-full" />
            <hr className="border border-(--clr-border-grey-one) border-dashed w-full" />
            <div className="-mr-5.5 w-4 aspect-square bg-white rounded-full" />
          </div>
        )}

        {ci && (
          <form
            onSubmit={submitTransactionID}
            className="flex flex-col items-center gap-2"
          >
            {!ra && (
              <div className="contents">
                <label className="w-full font-semibold text-(--clr-grey-one)">
                  {pa ? 'Your UPI ID' : 'Your Paypal Username'}
                </label>
                <input
                  className="w-full px-4 py-2 rounded-(--corner-radius) border-(--clr-border-grey-two) border"
                  id={pa ? "customer-upiId" : "customer-paypal-username"}
                  name={pa ? "customer-upiId" : "customer-paypal-username"}
                  placeholder={pa ? "e.g., username@bank" : "e.g., username"}
                  type="text"
                  value={
                    pa
                      ? customerPaymentInfo.upiId
                      : customerPaymentInfo.paypalUsername
                  }
                  pattern={pa ? UPI_REGEX.source : "^[\\S]+$"}
                  title={
                    pa
                      ? "Please enter a valid UPI ID (e.g., username@bank)"
                      : "Please enter a valid Paypal username"
                  }
                  required
                  onChange={(e) => {
                    const field = pa ? "upiId" : "paypalUsername";
                    updateCustomerPaymentInfo(field, e.target.value);
                  }}
                />
              </div>
            )}
            <label className="w-full font-semibold text-(--clr-grey-one)">
              {pa ? 'UTR':'Paypal Transaction ID'}
            </label>
            <input
              className="w-full px-4 py-2 rounded-(--corner-radius) border-(--clr-border-grey-two) border"
              id={pa ? "utr" : "paypalTransactionId"}
              name={pa ? "utr" : "paypalTransactionId"}
              placeholder={
                pa
                  ? "Enter the 12-digit UTR from your receipt"
                  : "Enter your PayPal Transaction ID"
              }
              type="text"
              value={
                pa
                  ? customerPaymentInfo.utr
                  : customerPaymentInfo.paypalTransactionID
              }
              minLength={12}
              maxLength={pa ? 12 : 50}
              pattern={pa ? "[0-9]{12}" : undefined}
              title={pa ? "UTR must be exactly 12 numeric digits" : undefined}
              required
              onChange={(e) => {
                const field = pa ? "utr" : "paypalTransactionID";
                updateCustomerPaymentInfo(field, e.target.value);
              }}
            />
            <button
              type="submit"
              className="styled-button max-md:fixed bottom-4 left-4 max-md:w-[calc(100vw-32px)] w-full mt-2"
            >
              Confirm Payment
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-semibold text-(--clr-grey-three) w-full text-center">
        Invalid or Tampered Link
      </h1>
    </div>
  );
};

export default Pay;
