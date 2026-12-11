import puppeteer from "puppeteer";

import sanitizeHtml from "sanitize-html";

interface GenerateAgreementPdfInput {
  title: string;
  content: string;
  businessLegalName: string;
  agreementId: string;
  generatedAt: Date;
}

// ==========================================
// ESCAPE HTML
// ==========================================

export const escapeHtml = (
  value: string,
): string => {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

// ==========================================
// GENERATE AGREEMENT PDF
// ==========================================

export const generateAgreementPdf = async (
  input: GenerateAgreementPdfInput,
): Promise<Buffer> => {
  const {
    title,
    content,
    businessLegalName,
    agreementId,
    generatedAt,
  } = input;

  const safeContent = sanitizeHtml(content, {
    allowedTags: [
      "h1", "h2", "h3",
      "h4", "h5", "h6",
      "p", "br", "strong",
      "b", "em", "i",
      "u", "s", "strike",
      "ul", "ol", "li",
      "div", "span",
      "blockquote", "hr",
      "table", "thead",
      "tbody", "tr",
      "th", "td", "a",
      "sup", "sub",
    ],

    allowedAttributes: {
      "*": ["style"],
      a: ["href", "title"],
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan"],
      ol: ["start"],
    },

    allowedSchemes: [
      "https",
      "http",
      "mailto",
    ],

    allowProtocolRelative: false,

    allowedStyles: {
      "*": {
        "text-align": [
          /^(left|right|center|justify)$/,
        ],
        "font-weight": [
          /^(normal|bold|[1-9]00)$/,
        ],
        "font-size": [
          /^\d+(\.\d+)?(px|em|rem)$/,
        ],
        "font-style": [
          /^(normal|italic)$/,
        ],
        "text-decoration": [
          /^(none|underline|line-through)$/,
        ],
        color: [
          /^#[0-9a-f]{3,6}$/i,
        ],
        "background-color": [
          /^#[0-9a-f]{3,6}$/i,
        ],
      },
    },
  });

  const date = generatedAt.toLocaleDateString(
    "en-IN",
    {
      day: "2-digit",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    },
  );

  const html = `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8" />

        <title>${escapeHtml(title)}</title>

        <style>
          * {
            box-sizing: border-box;
          }

          body {
            font-family: Arial, sans-serif;
            font-size: 12px;
            line-height: 1.8;
            color: #262626;
            margin: 0;
          }

          .header {
            border-bottom: 2px solid #e94b78;
            padding-bottom: 18px;
            margin-bottom: 24px;
          }

          .brand {
            color: #e94b78;
            font-size: 28px;
            font-weight: 800;
            letter-spacing: -1px;
          }

          .subtitle {
            color: #777;
            font-size: 10px;
            text-transform: uppercase;
            letter-spacing: 1px;
          }

          .metadata {
            background: #f8f7f5;
            padding: 14px;
            border-radius: 6px;
            margin-bottom: 24px;
            font-size: 11px;
          }

          h1 {
            font-size: 24px;
            line-height: 1.3;
          }

          h2 {
            font-size: 16px;
            margin-top: 24px;
            margin-bottom: 8px;
          }

          h3 {
            font-size: 14px;
          }

          h1, h2, h3 {
            color: #171717;
            break-after: avoid;
          }

          p {
            margin: 8px 0 14px;
          }

          table {
            width: 100%;
            border-collapse: collapse;
            margin: 16px 0;
          }

          th, td {
            border: 1px solid #ddd;
            padding: 8px;
          }

          th {
            background: #f5f5f5;
          }

          tr {
            break-inside: avoid;
          }

          .signature-section {
            margin-top: 40px;
            break-inside: avoid;
          }

          .signature-grid {
            display: flex;
            gap: 40px;
          }

          .signature-box {
            flex: 1;
            padding-top: 65px;
          }

          .signature-line {
            border-top: 1px solid #777;
            padding-top: 8px;
          }
        </style>
      </head>

      <body>
        <div class="header">
          <div class="brand">welvors</div>
          <div class="subtitle">
            Partner Agreement
          </div>
        </div>

        <div class="metadata">
          <div>
            <strong>Business:</strong>
            ${escapeHtml(businessLegalName)}
          </div>

          <div>
            <strong>Agreement ID:</strong>
            ${escapeHtml(agreementId)}
          </div>

          <div>
            <strong>Issued on:</strong>
            ${escapeHtml(date)}
          </div>
        </div>

        <main>
          ${safeContent}
        </main>

        <div class="signature-section">
          <h2>Authorized Signatures</h2>

          <div class="signature-grid">
            <div class="signature-box">
              <div class="signature-line">
                <strong>
                  Infynod Tech Pvt Ltd
                </strong>
                <br />
                Authorized Signatory
                <br />
                Date:
              </div>
            </div>

            <div class="signature-box">
              <div class="signature-line">
                <strong>
                  ${escapeHtml(businessLegalName)}
                </strong>
                <br />
                Authorized Signatory
                <br />
                Date:
              </div>
            </div>
          </div>
        </div>
      </body>
    </html>
  `;

const browser = await puppeteer.launch({
  headless: true,

executablePath:
  process.env.PUPPETEER_EXECUTABLE_PATH ||
  (await puppeteer.executablePath()),
  args: [
    "--disable-dev-shm-usage",
    "--disable-gpu",
  ],

  timeout: 60000,
});

  try {
    const page = await browser.newPage();

    // Prevent remote resources from loading
    await page.setRequestInterception(true);

    page.on("request", (request) => {
      if (
        request.url().startsWith("data:") ||
        request.url() === "about:blank"
      ) {
        void request.continue();
      } else {
        void request.abort();
      }
    });

    await page.setJavaScriptEnabled(false);

    await page.setContent(html, {
      waitUntil: "domcontentloaded",
    });

    const pdf = await page.pdf({
      format: "A4",

      printBackground: true,

      displayHeaderFooter: true,

      headerTemplate: "<div></div>",

      footerTemplate: `
        <div style="
          width: 100%;
          text-align: center;
          font-size: 9px;
          color: #777;
        ">
          Welvors Partner Agreement |
          Page <span class="pageNumber"></span>
          of <span class="totalPages"></span>
        </div>
      `,

      margin: {
        top: "20mm",
        bottom: "20mm",
        left: "18mm",
        right: "18mm",
      },
    });

    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
};