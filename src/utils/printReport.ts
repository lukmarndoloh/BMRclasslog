export interface PrintReportOptions {
  elementId: string;
  documentTitle?: string;
  orientation?: 'landscape' | 'portrait';
  marginMm?: string;
  repeatHeaderElementId?: string;
  onBlocked?: () => void;
}

/**
 * Triggers the native browser printer selection popup cleanly for a specific report element.
 * Uses an isolated hidden same-origin iframe so dashboard UI and modal scroll containers
 * never clip multi-page A4 reports, with a synchronous fallback to window.print().
 */
export function openPrinterSelectionPopup({
  elementId,
  documentTitle = 'รายงานสรุปการสอน',
  orientation = 'landscape',
  marginMm = '6mm 8mm',
  repeatHeaderElementId,
  onBlocked,
}: PrintReportOptions): void {
  const targetElement = document.getElementById(elementId);
  if (!targetElement) {
    window.focus();
    window.print();
    return;
  }

  let beforePrintFired = false;
  const markBeforePrint = () => {
    beforePrintFired = true;
  };
  window.addEventListener('beforeprint', markBeforePrint);

  const existingFrame = document.getElementById('app-isolated-print-frame');
  if (existingFrame && existingFrame.parentNode) {
    existingFrame.parentNode.removeChild(existingFrame);
  }

  const printFrame = document.createElement('iframe');
  printFrame.id = 'app-isolated-print-frame';
  printFrame.setAttribute('aria-hidden', 'true');
  printFrame.style.position = 'fixed';
  printFrame.style.right = '0';
  printFrame.style.bottom = '0';
  printFrame.style.width = '0';
  printFrame.style.height = '0';
  printFrame.style.border = '0';
  printFrame.style.opacity = '0';
  printFrame.style.pointerEvents = 'none';
  document.body.appendChild(printFrame);

  const cleanupFrame = () => {
    window.removeEventListener('beforeprint', markBeforePrint);
    document.body.classList.remove('printing-isolated-report');
    setTimeout(() => {
      if (printFrame.parentNode) {
        printFrame.parentNode.removeChild(printFrame);
      }
    }, 300);
  };

  try {
    const doc = printFrame.contentDocument || printFrame.contentWindow?.document;
    const win = printFrame.contentWindow;
    if (!doc || !win) {
      throw new Error('Cannot access isolated print iframe document');
    }

    const headStyles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map((node) => node.outerHTML)
      .join('\n');

    const safeTitle = documentTitle.replace(/</g, '&lt;').replace(/>/g, '&gt;');

    // Build printable markup; if repeatHeaderElementId is specified, wrap in a borderless
    // outer table whose <thead> repeats the full Page 1 letterhead identically on Page 2+
    let printableBodyHtml = targetElement.outerHTML;
    if (repeatHeaderElementId) {
      const cloneRoot = targetElement.cloneNode(true) as HTMLElement;
      const headerNode = cloneRoot.querySelector(`#${repeatHeaderElementId}`);
      if (headerNode && headerNode.parentNode) {
        const headerHtml = headerNode.outerHTML;
        headerNode.parentNode.removeChild(headerNode);
        const remainingHtml = cloneRoot.innerHTML;
        cloneRoot.innerHTML = `
          <table style="width:100%;border-collapse:collapse;border:none;">
            <thead style="display:table-header-group;">
              <tr>
                <td style="padding:0 0 10px 0;border:none;font-weight:normal;text-align:left;">
                  ${headerHtml}
                </td>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="padding:0;border:none;">
                  ${remainingHtml}
                </td>
              </tr>
            </tbody>
          </table>
        `;
        printableBodyHtml = cloneRoot.outerHTML;
      }
    }

    const html = `<!doctype html>
<html lang="th">
  <head>
    <meta charset="UTF-8" />
    <base href="${window.location.origin}/" />
    <title>${safeTitle}</title>
    ${headStyles}
    <style>
      @page {
        size: A4 ${orientation};
        margin: ${marginMm};
      }
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        width: 100% !important;
        height: auto !important;
        background: #ffffff !important;
        color: #000000 !important;
        overflow: visible !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      #${elementId} {
        width: 100% !important;
        max-width: none !important;
        min-height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        box-shadow: none !important;
      }
      thead {
        display: table-header-group !important;
      }
      tr, .pdf-keep-together, .print\\:break-inside-avoid {
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }
      .print\\:hidden, .no-print {
        display: none !important;
      }
    </style>
  </head>
  <body>
    ${printableBodyHtml}
  </body>
</html>`;

    doc.open();
    doc.write(html);
    doc.close();

    win.addEventListener('beforeprint', markBeforePrint);
    win.addEventListener('afterprint', cleanupFrame, { once: true });

    win.focus();
    win.print();

    // If iframe print was silently ignored inside a restricted sandbox, synchronously fall back to window.print()
    if (!beforePrintFired) {
      document.body.classList.add('printing-isolated-report');
      window.addEventListener('afterprint', cleanupFrame, { once: true });
      window.focus();
      window.print();
    }

    setTimeout(() => {
      if (!beforePrintFired && onBlocked) {
        onBlocked();
      }
      cleanupFrame();
    }, 600);
  } catch {
    // Synchronous fallback to window.print() preserving user gesture
    document.body.classList.add('printing-isolated-report');
    window.addEventListener('afterprint', cleanupFrame, { once: true });
    try {
      window.focus();
      window.print();
    } catch {
      if (onBlocked) onBlocked();
    }
    setTimeout(() => {
      if (!beforePrintFired && onBlocked) {
        onBlocked();
      }
      cleanupFrame();
    }, 600);
  }
}
