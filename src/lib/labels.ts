import JsBarcode from 'jsbarcode'

export function renderBarcode(svg: SVGSVGElement, value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  try {
    JsBarcode(svg, trimmed, {
      format: 'CODE128',
      displayValue: true,
      fontSize: 14,
      height: 40,
      margin: 0,
      width: 1.6,
    })
    return true
  } catch {
    svg.innerHTML = ''
    return false
  }
}

export function randomBarcode() {
  return String(Math.floor(100000000000 + Math.random() * 900000000000))
}
