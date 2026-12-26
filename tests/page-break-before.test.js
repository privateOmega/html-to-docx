import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import HTMLtoDOCX from '../src/index';

const documentXml = async (html) =>
  (await JSZip.loadAsync(await HTMLtoDOCX(html))).file('word/document.xml').async('string');

const paragraphs = (xml) => [...xml.matchAll(/<w:p>(.*?)<\/w:p>/gs)].map(([, content]) => content);

const pPrChildren = (paragraph) => {
  const match = paragraph.match(/<w:pPr>(.*?)<\/w:pPr>/s);
  if (!match) return [];
  return [...match[1].matchAll(/<w:(\w+)(?=[\s/>])/g)].map(([, name]) => name);
};

describe('page-break-before and break-before (#268)', () => {
  it('sets w:pageBreakBefore on the paragraph without adding an empty paragraph', async () => {
    const xml = await documentXml(
      '<p>Text before break</p><p style="page-break-before: always;">Should start on new page</p>',
    );
    const list = paragraphs(xml);
    expect(list).toHaveLength(2);
    expect(list[0]).not.toContain('pageBreakBefore');
    expect(list[1]).toContain('<w:pageBreakBefore/>');
    expect(list[1]).not.toMatch(/<w:pageBreakBefore[^>]*xmlns:/);
    expect(pPrChildren(list[1])[0]).toBe('pageBreakBefore');
  });

  it('orders w:pStyle before w:pageBreakBefore and w:pageBreakBefore before alignment and spacing', async () => {
    const xml = await documentXml(
      '<h2 style="text-align: center; page-break-before: always;">Title</h2>',
    );
    const [heading] = paragraphs(xml);
    expect(heading).toContain('<w:pStyle w:val="Heading2"/>');
    expect(heading).toContain('<w:pageBreakBefore/>');
    expect(pPrChildren(heading)).toEqual(['pStyle', 'pageBreakBefore', 'jc', 'spacing']);
  });

  it.each([
    'break-before: page',
    'page-break-before: ALWAYS',
    'page-break-before: always !important',
    'page-break-before: left',
    'page-break-before: right',
    'page-break-before: recto',
    'page-break-before: verso',
    'break-before: left',
    'break-before: right',
    'break-before: recto',
    'break-before: verso',
  ])('supports %s', async (declaration) => {
    const xml = await documentXml(`<p style="${declaration}">Next</p>`);
    expect(xml).toContain('<w:pageBreakBefore/>');
  });

  it.each([
    'page-break-before: auto',
    'page-break-before: avoid',
    'break-before: auto',
    'break-before: avoid',
    'break-before: avoid-page',
    'break-before: column',
    'break-before: region',
    'page-break-before: inherit',
    'page-break-before: initial',
    'page-break-before: unset',
    'page-break-before: revert',
  ])('ignores non-page-break value %s', async (declaration) => {
    const xml = await documentXml(`<p style="${declaration}">Stay</p>`);
    expect(xml).not.toContain('pageBreakBefore');
    expect(xml).not.toContain('w:type="page"');
  });

  it('applies w:pageBreakBefore only to the first paragraph inside a div container', async () => {
    const xml = await documentXml(
      '<div style="page-break-before: always;"><p>First</p><p>Second</p></div>',
    );
    const list = paragraphs(xml);
    expect(list).toHaveLength(2);
    expect(list[0]).toContain('<w:pageBreakBefore/>');
    expect(list[0]).toContain('First');
    expect(list[1]).not.toContain('pageBreakBefore');
    expect(list[1]).toContain('Second');
  });

  it('preserves direct text inside a div with page-break-before', async () => {
    const xml = await documentXml('<div style="page-break-before: always;">Direct text</div>');
    const list = paragraphs(xml);
    expect(list).toHaveLength(1);
    expect(list[0]).toContain('<w:pageBreakBefore/>');
    expect(list[0]).toContain('Direct text');
  });

  it('does not duplicate w:pageBreakBefore when container and child both request it', async () => {
    const xml = await documentXml(
      '<div style="page-break-before: always;"><p style="page-break-before: always;">Once</p></div>',
    );
    const [p] = paragraphs(xml);
    expect(p.match(/<w:pageBreakBefore\/>/g)).toHaveLength(1);
  });

  it('applies w:pageBreakBefore to the first cell paragraph of a table, including empty cells', async () => {
    const xml = await documentXml(
      '<table style="page-break-before: always;"><tr><td>A</td><td>B</td></tr></table>',
    );
    const list = paragraphs(xml);
    expect(list[0]).toContain('<w:pageBreakBefore/>');
    expect(list[0]).toContain('A');
    expect(list[1]).not.toContain('pageBreakBefore');
    expect(list[1]).toContain('B');

    const emptyCellXml = await documentXml(
      '<table style="page-break-before: always;"><tr><td></td></tr></table>',
    );
    const [emptyCellParagraph] = paragraphs(emptyCellXml);
    expect(emptyCellParagraph).toContain('<w:pageBreakBefore/>');
    expect(emptyCellParagraph).not.toMatch(/<w:pageBreakBefore[^>]*xmlns:/);
    expect(pPrChildren(emptyCellParagraph)).toEqual(['pageBreakBefore']);
  });

  it('does not leak page-break-before from td onto cell paragraphs via table style parsing', async () => {
    const xml = await documentXml(
      '<table><tr><td style="page-break-before: always;"><p>One</p><p>Two</p></td></tr></table>',
    );
    expect(xml).not.toContain('pageBreakBefore');
  });

  it('supports page-break-before on ul and orders it before w:numPr', async () => {
    const xml = await documentXml(
      '<ul style="page-break-before: always;"><li>One</li><li>Two</li></ul>',
    );
    const list = paragraphs(xml);
    expect(list).toHaveLength(2);
    expect(list[0]).toContain('<w:pageBreakBefore/>');
    expect(pPrChildren(list[0]).slice(0, 2)).toEqual(['pageBreakBefore', 'numPr']);
    expect(list[1]).not.toContain('pageBreakBefore');
  });

  it('supports page-break-before on an individual li item', async () => {
    const xml = await documentXml(
      '<ul><li>One</li><li style="page-break-before: always;">Two</li></ul>',
    );
    const list = paragraphs(xml);
    expect(list).toHaveLength(2);
    expect(list[0]).not.toContain('pageBreakBefore');
    expect(list[1]).toContain('<w:pageBreakBefore/>');
    expect(pPrChildren(list[1]).slice(0, 2)).toEqual(['pageBreakBefore', 'numPr']);
  });

  it('emits a standalone page break paragraph for an empty div with page-break-before', async () => {
    const xml = await documentXml(
      '<p>Before</p><div style="page-break-before: always;"></div><p>After</p>',
    );
    const list = paragraphs(xml);
    expect(list).toHaveLength(3);
    expect(list[1]).toMatch(/<w:r>\s*<w:br w:type="page"\/>\s*<\/w:r>/);
    expect(list[0]).toContain('Before');
    expect(list[2]).toContain('After');
  });
});
