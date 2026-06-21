# PAYMENT_QR_FIX_REPORT

## Summary

Made QR code rendering optional in the payment modal. Previously the modal always rendered a QR block — if no `qr_image_url` was present it silently fell back to auto-generating a QR canvas from the account number, producing unnecessary visual clutter for accounts that have no QR code.

---

## File Changed

`components/cart/PaymentModal.tsx` — lines 578–586 (pay step, account display block)

---

## Before

```tsx
<div className="flex flex-col items-center gap-2 rounded-2xl border bg-white/[0.02] p-4" ...>
  <div className="rounded-2xl bg-white p-3" ...>
    {payAccount.qr_image_url && !qrImgError ? (
      <img src={payAccount.qr_image_url} ... />
    ) : (
      <QrCanvas value={payAccount.account_value} size={200} />   {/* ← always rendered */}
    )}
  </div>
  <p>Scan to pay</p>    {/* ← always rendered */}
</div>
```

The outer card + "Scan to pay" text were **unconditionally rendered**. When `qr_image_url` was null, a QR was auto-generated from the account value and shown anyway.

---

## After

```tsx
{payAccount.qr_image_url && !qrImgError && (
  <div className="flex flex-col items-center gap-2 rounded-2xl border bg-white/[0.02] p-4" ...>
    <div className="rounded-2xl bg-white p-3" ...>
      <img src={payAccount.qr_image_url} ... onError={() => setQrImgError(true)} />
    </div>
    <p>Scan to pay</p>
  </div>
)}
```

The entire QR card (including the white background box, the image, and the "Scan to pay" label) is **only rendered when `qr_image_url` is a non-null string and the image has not errored**. The wallet number / copy-button section below is unaffected and always shows.

---

## Condition Used

```
payAccount.qr_image_url && !qrImgError
```

| `qr_image_url` | `qrImgError` | Result |
|---|---|---|
| null | — | QR block hidden |
| `"https://..."` | false | QR block shown |
| `"https://..."` | true (img 404 / broken) | QR block hidden |

The `qrImgError` flag is reset to `false` each time a new method is selected (`pickMethod`), so a broken image on one account does not bleed into the next selection.

---

## Behavior by Payment Method

| Method | Has `qr_image_url` | QR block |
|---|---|---|
| Vodafone Cash (with QR uploaded) | ✓ | Visible |
| Vodafone Cash (no QR) | ✗ | Hidden — wallet number shown immediately |
| InstaPay (with QR) | ✓ | Visible |
| InstaPay (no QR) | ✗ | Hidden |
| USDT (with QR) | ✓ | Visible |
| USDT (no QR) | ✗ | Hidden — USDT amount + address shown directly |

---

## What Was NOT Changed

- The `InstructionBlockView` renderer still supports `type: "qr"` blocks in instruction blocks — that's a separate, intentional feature and was not modified.
- The `QrCanvas` import is retained because it is used in `InstructionBlockView`.
- No other payment logic (order placement, USDT pricing, proof upload) was touched.
