import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import HTMLtoDOCX from '../src/index';

// The attributes of one element inside the first paragraph's <w:pPr>.
const paragraphProperty = async (html, element, options) => {
  const xml = await (
    await JSZip.loadAsync(await HTMLtoDOCX(html, null, options))
  )
    .file('word/document.xml')
    .async('string');
  const pPr = xml.match(/<w:p>\s*<w:pPr>(.*?)<\/w:pPr>/s)[1];
  const found = pPr.match(new RegExp(`<w:${element} ([^>]*?)/?>`));
  if (!found) return null;
  return Object.fromEntries([...found[1].matchAll(/w:(\w+)="([^"]*)"/g)].map(([, k, v]) => [k, v]));
};

describe('paragraph spacing from CSS margins (#66, #264)', () => {
  it('removes the spacing with margin: 0', async () => {
    expect(await paragraphProperty('<p style="margin: 0">a</p>', 'spacing')).toMatchObject({
      before: '0',
      after: '0',
    });
  });

  it('uses margin-top and margin-bottom', async () => {
    expect(
      await paragraphProperty('<p style="margin-top: 12pt; margin-bottom: 6px">a</p>', 'spacing'),
    ).toMatchObject({ before: '240', after: '90' });
  });

  it('uses the top and bottom of the margin shorthand', async () => {
    expect(
      await paragraphProperty('<p style="margin: 10px 0 20px">a</p>', 'spacing'),
    ).toMatchObject({ before: '150', after: '300' });
  });

  it('applies to headings', async () => {
    expect(
      await paragraphProperty('<h2 style="margin-top: 0; margin-bottom: 0">a</h2>', 'spacing'),
    ).toMatchObject({ before: '0', after: '0' });
  });

  it('leaves the spacing alone without margins', async () => {
    const spacing = await paragraphProperty('<p>a</p>', 'spacing');
    expect(spacing.before).toBeUndefined();
    expect(spacing.after).toBeUndefined();
  });
});

describe('text-indent (#253)', () => {
  it('indents the first line', async () => {
    expect(await paragraphProperty('<p style="text-indent: 20px">a</p>', 'ind')).toEqual({
      firstLine: '300',
    });
  });

  it('measures em in the document font size', async () => {
    // The default font size is 11pt, so 2em = 22pt = 440 twips.
    expect(await paragraphProperty('<p style="text-indent: 2em">a</p>', 'ind')).toEqual({
      firstLine: '440',
    });
    expect(
      await paragraphProperty('<p style="text-indent: 2em">a</p>', 'ind', { fontSize: '12pt' }),
    ).toEqual({ firstLine: '480' });
  });

  it('gives a hanging indent for a negative value', async () => {
    expect(
      await paragraphProperty('<p style="margin-left: 40px; text-indent: -20px">a</p>', 'ind'),
    ).toEqual({ left: '600', hanging: '300' });
  });
});

describe('<hr> (#194)', () => {
  it('draws a horizontal line as a bottom border', async () => {
    const xml = await (
      await JSZip.loadAsync(await HTMLtoDOCX('<p>a</p><hr><p>b</p>'))
    )
      .file('word/document.xml')
      .async('string');
    const paragraphs = [...xml.matchAll(/<w:p>(.*?)<\/w:p>/gs)].map(([, p]) => p);
    expect(paragraphs).toHaveLength(3);
    expect(paragraphs[1]).toMatch(
      /<w:pBdr>\s*<w:bottom w:val="single" w:sz="6" w:space="1" w:color="auto"\/>\s*<\/w:pBdr>/,
    );
    expect(paragraphs[1]).not.toContain('<w:t');
  });
});

describe('keeping a paragraph on one page', () => {
  it.each(['break-inside: avoid', 'break-inside: avoid-page', 'page-break-inside: avoid'])(
    'applies %s only to the requested paragraph',
    async (style) => {
      const html = '<p style="' + style + '">first<br>second</p><p>next</p>';
      const xml = await (
        await JSZip.loadAsync(await HTMLtoDOCX(html))
      )
        .file('word/document.xml')
        .async('string');
      const paragraphs = [...xml.matchAll(/<w:p>(.*?)<\/w:p>/gs)].map(([, p]) => p);
      expect(paragraphs[0]).toMatch(/<w:pPr>.*?<w:keepLines\s*\/>.*?<\/w:pPr>/s);
      expect(paragraphs[1]).not.toContain('w:keepLines');
      expect(xml).not.toContain('w:type="page"');
    },
  );

  it('lets break-inside: auto override the legacy property', async () => {
    const html = '<p style="page-break-inside: avoid; break-inside: auto">text</p>';
    const xml = await (
      await JSZip.loadAsync(await HTMLtoDOCX(html))
    )
      .file('word/document.xml')
      .async('string');
    expect(xml).not.toContain('w:keepLines');
  });
});
