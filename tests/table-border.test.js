import JSZip from 'jszip';
import { describe, it, expect } from 'vitest';
import HTMLtoDOCX from '../src/index';
import { cssBorderParser } from '../src/helpers/xml-builder/fixups';
import { fixupTableCellBorder } from '../src/helpers/xml-builder/table';

const documentXML = async (docx) =>
  (await JSZip.loadAsync(docx)).file('word/document.xml').async('string');

describe('table border CSS parsing (#52)', () => {
  it('parses unit-less 0 and none as zero-width border', () => {
    expect(cssBorderParser('0')).toEqual([0, 'none', undefined]);
    expect(cssBorderParser('none')).toEqual([0, 'none', undefined]);
    expect(cssBorderParser('0px')).toEqual([0, 'single', undefined]);
  });

  it('parses unit-less numeric border sizes as pixels', () => {
    expect(cssBorderParser('2 solid #ff0000')).toEqual([
      cssBorderParser('2px solid #ff0000')[0],
      'single',
      'FF0000',
    ]);
  });

  it('treats border: "0" on table cells the same as border: 0 and "none"', () => {
    const attrs = { tableCellBorder: { top: 4 } };
    fixupTableCellBorder({ properties: { style: { border: '0' } } }, attrs);
    expect(attrs.tableCellBorder).toEqual({});
  });

  it('produces no table border sides with a width for border: 0, border: none, and border: 0px', async () => {
    for (const style of ['border: 0', 'border: none', 'border: 0px']) {
      const xml = await documentXML(
        await HTMLtoDOCX(`<table style="${style}"><tr><td>a</td></tr></table>`),
      );
      const tblBorders = xml.match(/<w:tblBorders>[\s\S]*?<\/w:tblBorders>/)?.[0] ?? '';
      expect(tblBorders).not.toMatch(/w:sz="[1-9]/);
      expect(tblBorders).not.toMatch(/w:val="single"/);
    }
  });
});
