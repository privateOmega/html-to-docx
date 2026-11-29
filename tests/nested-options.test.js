import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import HTMLtoDOCX from '../src/index';

const parts = async (html, options) => {
  const zip = await JSZip.loadAsync(await HTMLtoDOCX(html, null, options));
  return {
    document: await zip.file('word/document.xml').async('string'),
    numbering: await zip.file('word/numbering.xml').async('string'),
  };
};

const lineNumbering = (document) =>
  Object.fromEntries(
    [...document.match(/<w:lnNumType ([^>]*)\/>/)[1].matchAll(/w:(\w+)="([^"]*)"/g)].map(
      ([, key, value]) => [key, value],
    ),
  );

describe('nested options keep their defaults', () => {
  // Passing only some line numbering options crashed with
  // "Invalid XML name: @w", because the others became undefined.
  it('fills in the line numbering options that are not given', async () => {
    const { document } = await parts('<p>a</p>', {
      lineNumber: true,
      lineNumberOptions: { countBy: 5 },
    });
    expect(lineNumbering(document)).toEqual({ countBy: '5', start: '0', restart: 'continuous' });
  });

  it('uses the default line numbering for an empty options object', async () => {
    const { document } = await parts('<p>a</p>', { lineNumber: true, lineNumberOptions: {} });
    expect(lineNumbering(document)).toEqual({ countBy: '1', start: '0', restart: 'continuous' });
  });

  it('keeps the default ordered list style for an empty numbering object', async () => {
    const { numbering } = await parts('<ol><li>a</li></ol>', { numbering: {} });
    expect(numbering).toContain('<w:numFmt w:val="decimal"/>');
  });

  it('keeps other table row defaults when one is given', async () => {
    const { document } = await parts('<table><tr><td>a</td></tr></table>', {
      table: { row: { cantSplit: true } },
    });
    expect(document).toContain('<w:cantSplit/>');
    expect(document).not.toContain('<w:tblHeader/>');
  });
});
