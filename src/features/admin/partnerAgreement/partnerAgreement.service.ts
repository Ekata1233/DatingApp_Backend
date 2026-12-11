import sanitizeHtml from "sanitize-html";

import {
  PARTNER_AGREEMENT_KEY,
  PartnerAgreementError,
  SavePartnerAgreementInput,
} from "./partnerAgreement.types";
import { prisma } from "../../../prisma/prismaClient";

// ==========================================
// SANITIZE HTML CONTENT
// ==========================================

const sanitizeAgreementContent = (
  content: string,
): string => {
  const sanitized = sanitizeHtml(content, {
    allowedTags: [
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "p",
      "br",
      "b",
      "strong",
      "i",
      "em",
      "u",
      "s",
      "strike",
      "ul",
      "ol",
      "li",
      "div",
      "span",
      "blockquote",
      "hr",
      "a",
      "table",
      "thead",
      "tbody",
      "tr",
      "th",
      "td",
      "sup",
      "sub",
    ],

    allowedAttributes: {
      "*": ["style"],
      a: ["href", "title"],
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan"],
      ol: ["start"],
    },

    allowedSchemes: [
      "http",
      "https",
      "mailto",
    ],

    allowProtocolRelative: false,

    allowedStyles: {
      "*": {
        "text-align": [
          /^(left|right|center|justify)$/,
        ],

        "font-size": [
          /^\d+(\.\d+)?(px|rem|em)$/,
        ],

        "font-weight": [
          /^(normal|bold|[1-9]00)$/,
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

  const plainText = sanitizeHtml(sanitized, {
    allowedTags: [],
    allowedAttributes: {},
  })
    .replace(/&nbsp;|&#160;|&#xA0;/gi, " ")
    .replace(/[\u00A0\u200B\uFEFF]/g, "")
    .trim();

  if (!plainText) {
    throw new PartnerAgreementError(
      "Agreement content cannot be empty",
      400,
    );
  }

  return sanitized;
};

// ==========================================
// CREATE OR UPDATE AGREEMENT
// ==========================================

export const savePartnerAgreementService =
  async (input: SavePartnerAgreementInput) => {
    const {
      title,
      content,
      isActive,
    } = input;

    // STEP 1 - Sanitize HTML content

    const sanitizedContent =
      content !== undefined
        ? sanitizeAgreementContent(content)
        : undefined;

    // STEP 2 - Check existing agreement

    const existing =
      await prisma.partnerAgreement.findUnique({
        where: {
          key: PARTNER_AGREEMENT_KEY,
        },
      });

    // STEP 3 - First-time creation

    if (!existing) {
      if (!title || !sanitizedContent) {
        throw new PartnerAgreementError(
          "Title and content are required",
          400,
        );
      }

      const agreement =
        await prisma.partnerAgreement.upsert({
          where: {
            key: PARTNER_AGREEMENT_KEY,
          },

          create: {
            key: PARTNER_AGREEMENT_KEY,
            title,
            content: sanitizedContent,
            isActive: isActive ?? true,
          },

          update: {
            title,
            content: sanitizedContent,

            ...(isActive !== undefined && {
              isActive,
            }),
          },
        });

      return {
        message:
          "Partner agreement saved successfully",
        agreement,
      };
    }

    // STEP 4 - Update existing agreement

    const agreement =
      await prisma.partnerAgreement.update({
        where: {
          id: existing.id,
        },

        data: {
          ...(title !== undefined && {
            title,
          }),

          ...(sanitizedContent !== undefined && {
            content: sanitizedContent,
          }),

          ...(isActive !== undefined && {
            isActive,
          }),
        },
      });

    return {
      message:
        "Partner agreement updated successfully",
      agreement,
    };
  };

// ==========================================
// GET PARTNER AGREEMENT
// ==========================================

export const getPartnerAgreementService =
  async () => {
    return prisma.partnerAgreement.findUnique({
      where: {
        key: PARTNER_AGREEMENT_KEY,
      },
    });
  };