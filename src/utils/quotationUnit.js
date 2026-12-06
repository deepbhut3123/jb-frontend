export function quotationItemUnit(item, product) {
  return product ? product.unit || "Nos." : item?.unit || "Nos.";
}

export function quotationProductLookup(products = []) {
  const byId = new Map(products.map((product) => [String(product._id), product]));
  const byCode = new Map(products.flatMap((product) => [product.partCode, product.code]
    .filter(Boolean).map((code) => [String(code).trim().toUpperCase(), product])));
  return (item) => byId.get(String(item.productId))
    || byCode.get(String(item.productCode || item.productName || "").trim().toUpperCase());
}
