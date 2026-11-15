// Diaper sizes are independent from the age-based phases used for clothes.
export const DIAPER_SIZES = Object.freeze(['RN','P','M','G','XG','XXG']);
const normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function isDisposableDiaper(row) {
  if(!row||typeof row!=='object')return false;
  const type=normalize(row.type),description=normalize(row.description),category=normalize(row.category);
  const context=type+' '+description;
  // Cloth/burp diapers are not part of the disposable-diaper stock.
  if(/\bfraldas?\s+(?:de\s+)?(?:pano|tecido|boca|ombro|reutilizaveis?)\b/.test(context))return false;
  return /\bfraldas?\b/.test(category+' '+context);
}
export function isIndividualUnit(unit) {
  return /^(unidades?|fraldas?|un|und)$/.test(normalize(unit));
}
