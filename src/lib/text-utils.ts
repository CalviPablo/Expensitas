export function collapseOcrRepetitions(text: string): string {
  const result = text.replace(/(\w{4,})\1+/g, "$1").replace(/\s+/g, " ").trim();

  // El OCR a veces repite una misma frase (con distinto punto de inicio) varias
  // veces seguidas. Buscamos la primera porción de texto que vuelve a aparecer
  // más adelante y cortamos justo antes de esa repetición.
  const anchorLen = 20;
  if (result.length > anchorLen * 3) {
    for (let start = 0; start + anchorLen * 2 <= result.length; start += anchorLen) {
      const anchor = result.slice(start, start + anchorLen);
      const repeatIndex = result.indexOf(anchor, start + anchorLen);
      if (repeatIndex !== -1) {
        return result.slice(0, repeatIndex).trim();
      }
    }
  }

  return result;
}

export function extractInvoiceRef(text: string): string | null {
  const match = text.match(/[Ff]actura\s*[Nn][º°o]?\.?\s*:?\s*(\d+)/);
  return match ? `Factura ${match[1]}` : null;
}
