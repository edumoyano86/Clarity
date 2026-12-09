import { decodeHtmlEntities, stripHtmlTags } from './textUtils';

export interface ParsedRssEntry {
  guid: string;
  title: string;
  link: string;
  description: string;
  contentEncoded: string;
  imageUrl: string | null;
  pubDate: string;
  commentsCount: number | null;
  merchantName: string | null;
  merchantPrice: string | null;
  categoryName: string | null;
}

function extractTagContent(block: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const regex = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
    const match = block.match(regex);
    if (match?.[1]) {
      return match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1').trim();
    }
  }
  return '';
}

function extractAttr(block: string, tagPattern: string, attrName: string): string | null {
  const regex = new RegExp(
    `<${tagPattern}[^>]*\\b${attrName}=["']([^"']+)["'][^>]*>`,
    'i'
  );
  return block.match(regex)?.[1] || null;
}

function extractFirstImageFromHtml(html: string): string | null {
  if (!html) return null;
  const match = html.match(/<img[^>]+(?:src|data-src)=["']([^"'\s>]+)["']/i);
  if (match?.[1] && match[1].startsWith('http')) return match[1];
  return null;
}

/**
 * Pure zero-DOM RSS 2.0 & Atom parser for Node.js BFF routes and unit tests.
 */
export function parseRssOrAtomXml(rawXml: string, limit = 25): ParsedRssEntry[] {
  if (!rawXml || typeof rawXml !== 'string') return [];

  const blocks: string[] = [];
  const itemMatches = rawXml.match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi);
  if (!itemMatches) return [];

  for (let i = 0; i < itemMatches.length && i < limit; i++) {
    blocks.push(itemMatches[i]);
  }

  return blocks.map((block) => {
    const rawTitle = extractTagContent(block, ['title']);
    const title = stripHtmlTags(rawTitle);

    const textLink = extractTagContent(block, ['link']);
    const hrefLink = extractAttr(block, 'link', 'href');
    const link = decodeHtmlEntities(textLink || hrefLink || '#');

    const guid = decodeHtmlEntities(extractTagContent(block, ['guid', 'id'])) || '';
    const desc = extractTagContent(block, ['description', 'summary']);
    const encoded = extractTagContent(block, ['content:encoded', 'content', 'encoded']);
    const pubDate =
      decodeHtmlEntities(extractTagContent(block, ['pubDate', 'updated', 'dc:date'])) ||
      new Date().toISOString();

    const enclosureUrl = extractAttr(block, 'enclosure', 'url');
    const mediaContentUrl =
      extractAttr(block, 'media:content', 'url') || extractAttr(block, 'content', 'url');
    const mediaThumbUrl = extractAttr(block, 'media:thumbnail', 'url');

    const candidateImgs = [
      enclosureUrl,
      mediaContentUrl,
      mediaThumbUrl,
      extractFirstImageFromHtml(encoded),
      extractFirstImageFromHtml(desc),
    ];
    const imageUrl = candidateImgs.find((u) => u && u.startsWith('http')) || null;

    const rawComments = extractTagContent(block, ['slash:comments', 'comments']);
    const parsedComments =
      rawComments && /^\d+$/.test(rawComments) ? parseInt(rawComments, 10) : null;

    const merchantName = extractAttr(block, '(?:[a-z0-9_-]+:)?merchant', 'name');
    const merchantPrice = extractAttr(block, '(?:[a-z0-9_-]+:)?merchant', 'price');
    const categoryName = stripHtmlTags(extractTagContent(block, ['category'])) || null;

    return {
      guid,
      title,
      link,
      description: stripHtmlTags(desc),
      contentEncoded: encoded,
      imageUrl,
      pubDate,
      commentsCount: parsedComments,
      merchantName: merchantName ? decodeHtmlEntities(merchantName) : null,
      merchantPrice: merchantPrice ? decodeHtmlEntities(merchantPrice) : null,
      categoryName,
    };
  });
}
