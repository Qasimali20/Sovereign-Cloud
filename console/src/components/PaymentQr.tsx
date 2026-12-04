// A QR code generated from the bank-transfer details, so a customer can scan the account into their banking
// app instead of copying each field by hand. Rendered as a data-URL image produced client-side by `qrcode`.

import { Box, Typography } from "@mui/material";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

import { brand } from "../theme";

/** The payload scanned from the QR: the transfer details as readable key/value lines. */
export function transferPayload(fields: {
  accountTitle: string;
  bank: string;
  iban: string;
  amountRupees: number;
  reference: string;
}): string {
  return [
    "TMC Agent Platform — top-up",
    `Account: ${fields.accountTitle}`,
    `Bank: ${fields.bank}`,
    `IBAN: ${fields.iban}`,
    `Amount: Rs ${fields.amountRupees.toLocaleString("en-PK")}`,
    `Reference: ${fields.reference}`,
  ].join("\n");
}

export function PaymentQr({ payload, size = 148 }: { payload: string; size?: number }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(payload, { margin: 1, width: size * 2, errorCorrectionLevel: "M" })
      .then((url) => active && setDataUrl(url))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [payload, size]);

  if (failed) return null;
  return (
    <Box sx={{ textAlign: "center" }}>
      <Box
        sx={{
          width: size,
          height: size,
          p: 1,
          borderRadius: 1.5,
          bgcolor: "#fff",
          border: `1px solid ${brand.line}`,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {dataUrl && (
          <Box component="img" src={dataUrl} alt="Scan these transfer details into your banking app" sx={{ width: "100%", height: "100%" }} />
        )}
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
        Scan to copy the account into your banking app
      </Typography>
    </Box>
  );
}
