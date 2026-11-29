import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import HTMLtoDOCX from '../src/index';

const documentXml = async (html) =>
  (await JSZip.loadAsync(await HTMLtoDOCX(html))).file('word/document.xml').async('string');

const tableProperties = async (html) =>
  (await documentXml(html)).match(/<w:tblPr>(.*?)<\/w:tblPr>/s)[1];

const alignment = async (html) => (await tableProperties(html)).match(/<w:jc w:val="(\w+)"\/>/)[1];

// The w:w of each side inside an element such as <w:tblCellMar> or <w:tcMar>.
const margins = (xml, element) => {
  const inner = xml.match(new RegExp(`<w:${element}>(.*?)</w:${element}>`, 's'))?.[1];
  if (!inner) return null;
  return Object.fromEntries(
    [...inner.matchAll(/<w:(\w+) w:type="dxa" w:w="(\d+)"\/>/g)].map(([, side, w]) => [
      side,
      Number(w),
    ]),
  );
};

const CELL = '<tr><td>a</td></tr>';

describe('table alignment (#267)', () => {
  it('centres tables by default', async () => {
    expect(await alignment(`<table>${CELL}</table>`)).toBe('center');
  });

  it('follows the align attribute', async () => {
    expect(await alignment(`<table align="left">${CELL}</table>`)).toBe('left');
    expect(await alignment(`<table align="right">${CELL}</table>`)).toBe('right');
    expect(await alignment(`<table align="center">${CELL}</table>`)).toBe('center');
  });

  it('follows auto margins like a browser', async () => {
    expect(await alignment(`<table style="margin: 0 auto">${CELL}</table>`)).toBe('center');
    expect(await alignment(`<table style="margin-left: auto">${CELL}</table>`)).toBe('right');
    expect(await alignment(`<table style="margin-right: auto">${CELL}</table>`)).toBe('left');
  });

  it('indents a left-aligned table by its left margin', async () => {
    const properties = await tableProperties(`<table style="margin-left: 20px">${CELL}</table>`);
    expect(properties).toContain('<w:jc w:val="left"/>');
    expect(properties).toContain('<w:tblInd w:w="300" w:type="dxa"/>');
  });

  it('writes table properties in schema order', async () => {
    const properties = await tableProperties(
      `<table align="left" style="width: 50%; margin-left: 10px">${CELL}</table>`,
    );
    const order = [...properties.matchAll(/<w:(\w+)[\s/>]/g)]
      .map((m) => m[1])
      .filter((name) => ['tblW', 'jc', 'tblInd', 'tblBorders', 'tblCellMar'].includes(name));
    expect(order).toEqual(['tblW', 'jc', 'tblInd', 'tblBorders', 'tblCellMar']);
  });
});

describe('cell padding (#140, #137)', () => {
  it('keeps the default cell margins', async () => {
    expect(margins(await tableProperties(`<table>${CELL}</table>`), 'tblCellMar')).toEqual({
      top: 80,
      bottom: 80,
      left: 160,
      right: 160,
    });
  });

  it('uses the cellpadding attribute for every cell', async () => {
    expect(
      margins(await tableProperties(`<table cellpadding="0">${CELL}</table>`), 'tblCellMar'),
    ).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
    expect(
      margins(await tableProperties(`<table cellpadding="4">${CELL}</table>`), 'tblCellMar'),
    ).toEqual({ top: 60, bottom: 60, left: 60, right: 60 });
  });

  it('uses CSS padding on a cell', async () => {
    const xml = await documentXml(
      '<table><tr><td style="padding: 2px 4px 6px 8px">a</td><td style="padding: 0">b</td></tr></table>',
    );
    const [first, second] = [...xml.matchAll(/<w:tc>(.*?)<\/w:tc>/gs)].map(([, cell]) => cell);
    expect(margins(first, 'tcMar')).toEqual({ top: 30, right: 60, bottom: 90, left: 120 });
    expect(margins(second, 'tcMar')).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  it('uses individual padding sides on a cell', async () => {
    const xml = await documentXml('<table><tr><td style="padding-left: 10px">a</td></tr></table>');
    expect(margins(xml, 'tcMar')).toEqual({ left: 150 });
  });
});
