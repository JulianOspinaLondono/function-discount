import {
  DiscountClass,
  ProductDiscountSelectionStrategy,
} from "../generated/api";

/**
 * @typedef {import("../generated/api").CartInput} RunInput
 * @typedef {import("../generated/api").CartLinesDiscountsGenerateRunResult} CartLinesDiscountsGenerateRunResult
 */

/** @param {RunInput} input
 *  @returns {CartLinesDiscountsGenerateRunResult} */
export function cartLinesDiscountsGenerateRun(input) {
  if (!input.cart.lines.length) throw new Error("No cart lines found");

  const hasProduct = input.discount.discountClasses.includes(DiscountClass.Product);
  if (!hasProduct) return { operations: [] };

  // 1) Config desde el metafield JSON del descuento
  const cfg = input.discount.metafield?.jsonValue ?? {};
  const minBuyQty      = Number(cfg.minBuyQty ?? 2);           // p.ej. B2G1 => 2
  const discountPct    = Number(cfg.discountPct ?? 100);       // 100 = gratis
  const giftVariantId  = cfg.giftVariantId ? String(cfg.giftVariantId) : "";
  const giftProductId  = cfg.giftProductId ? String(cfg.giftProductId) : "";

  // 2) Qty de líneas "Buy" (según inAnyCollection(ids: $buyCollectionIds) calculado en el query)
  let buyQtyTotal = 0;
  for (const l of input.cart.lines) {
    if (l.merchandise?.__typename !== "ProductVariant") continue;
    if (l.merchandise.product?.inAnyCollection) {
      buyQtyTotal += l.quantity ?? 0;
    }
  }

  // Regalos por múltiplos: ej. 5 con mínimo 2 => 2 regalos
  const freebiesTotal = Math.floor(buyQtyTotal / Math.max(1, minBuyQty));
  if (freebiesTotal <= 0) return { operations: [] };

  // 3) Buscar la línea del regalo
  let giftLine = null;

  // a) Variante específica (prioritario)
  if (giftVariantId) {
    giftLine = input.cart.lines.find(
      l => l.merchandise?.__typename === "ProductVariant" &&
           l.merchandise.id === giftVariantId
    ) || null;
  }

  // b) Cualquier variante del producto regalo
  if (!giftLine && giftProductId) {
    giftLine = input.cart.lines.find(
      l => l.merchandise?.__typename === "ProductVariant" &&
           l.merchandise.product?.id === giftProductId
    ) || null;
  }

  if (!giftLine) return { operations: [] }; // (Para auto-agregar, usa Cart Transform aparte)

  const applyQty = Math.min(giftLine.quantity ?? 0, freebiesTotal);
  if (applyQty <= 0) return { operations: [] };

  // 4) Descuento al regalo (con mensaje de depuración)
  return {
    operations: [
      {
        productDiscountsAdd: {
          candidates: [
            {
              message: `BOGO dbg buy=${buyQtyTotal} free=${applyQty}`,
              targets: [{ cartLine: { id: giftLine.id, quantity: applyQty } }],
              value: { percentage: { value: discountPct } },
            },
          ],
          selectionStrategy: ProductDiscountSelectionStrategy.First,
        },
      },
    ],
  };
}