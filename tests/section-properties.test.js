import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import HTMLtoDOCX from '../src/index';

// The element names of the body's children, and of <w:sectPr>'s children.
const structure = async (options) => {
  const xml = await (
    await JSZip.loadAsync(await HTMLtoDOCX('<p>a</p><p>b</p>', '<p>H</p>', options, '<p>F</p>'))
  )
    .file('word/document.xml')
    .async('string');
  const body = xml.match(/<w:body>(.*)<\/w:body>/s)[1];
  const children = [];
  // Top-level elements only: skip each element's content.
  let depth = 0;
  for (const match of body.matchAll(/<(\/?)w:(\w+)[^>]*?(\/?)>/g)) {
    const [, closing, name, selfClosing] = match;
    if (closing) depth--;
    else {
      if (depth === 0) children.push(name);
      if (!selfClosing) depth++;
    }
  }
  const sectPr = body.match(/<w:sectPr>(.*?)<\/w:sectPr>/s)[1];
  const sectionChildren = [...sectPr.matchAll(/<w:(\w+)[\s/>]/g)].map((m) => m[1]);
  return { children, sectionChildren };
};

describe('section properties', () => {
  it('are the last child of the body', async () => {
    const { children } = await structure({});
    expect(children).toEqual(['p', 'p', 'sectPr']);
  });

  it('list their children in schema order', async () => {
    const { sectionChildren } = await structure({
      header: true,
      footer: true,
      skipFirstHeaderFooter: true,
      lineNumber: true,
    });
    expect(sectionChildren).toEqual([
      'headerReference',
      'footerReference',
      'pgSz',
      'pgMar',
      'lnNumType',
      'titlePg',
    ]);
  });
});
