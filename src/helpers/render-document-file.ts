/* eslint-disable no-await-in-loop */
/* eslint-disable no-case-declarations */
import { fragment } from 'xmlbuilder2';
import type { XMLBuilder } from 'xmlbuilder2/lib/interfaces';
import VNode from 'virtual-dom/vnode/vnode.js';
import VText from 'virtual-dom/vnode/vtext.js';
import isVNode from 'virtual-dom/vnode/is-vnode.js';
import isVText from 'virtual-dom/vnode/is-vtext.js';
// eslint-disable-next-line import/no-named-default
import { default as HTMLToVDOM } from 'html-to-vdom';
import { fetchImageAsDataUri, measureImage } from '../utils/image';
import { unsupportedImageSource, warnImageSkipped } from './xml-builder/shared';

// FIXME: remove the cyclic dependency
// eslint-disable-next-line import/no-cycle
import * as xmlBuilder from './xml-builder';
import namespaces from '../namespaces';
import { vNodeHasChildren } from '../utils/vnode';
import { base64DataUriPayload, isValidUrl } from '../utils/url';
import type DocxDocument from '../docx-document';
import type { NumberingObject } from '../types';
import { base64ToBytes } from '../utils/base64';

type VTree = VirtualDOM.VTree;
type VNodeType = VirtualDOM.VNode;

/** A node waiting to be rendered as part of a list, with its nesting level. */
interface ListItem {
  node: VNodeType;
  level: number;
  type: string;
  numberingId: number;
  // A paragraph made up to hold inline content; following inline siblings join it.
  synthetic?: boolean;
  // A further paragraph of the same list item: indented like the item's text, not numbered.
  continuation?: boolean;
  pageBreakBefore?: boolean;
}

// Elements are VNodes at runtime wherever `tagName` is read below; VText
// children simply have no tagName (undefined), as before.
const asVNode = (vTree: VTree) => vTree as VNodeType;

const convertHTML = HTMLToVDOM({
  VNode,
  VText,
});

// A paragraph holding one image, or undefined when the image cannot be
// loaded. Only checks the image here: buildParagraph embeds it, so each image
// is written (and downloaded) once.
export const buildImage = async (
  docxDocumentInstance: DocxDocument,
  vNode: VNodeType,
  maximumWidth: number | null = null,
) => {
  const imageSource = vNode.properties.src;
  let dataUri: string | null = null;
  if (isValidUrl(imageSource)) {
    dataUri = (await fetchImageAsDataUri(imageSource).catch(warnImageSkipped)) || null;
  } else if (base64DataUriPayload(imageSource)) {
    dataUri = decodeURIComponent(imageSource);
  } else {
    warnImageSkipped(unsupportedImageSource(imageSource));
  }
  if (!dataUri) {
    return undefined;
  }
  // Unreadable data (e.g. an HTML error page served for an image URL) is
  // skipped without leaving a media file.
  if (!measureImage(base64ToBytes(base64DataUriPayload(dataUri) ?? ''))) {
    warnImageSkipped(`unsupported image data (${imageSource})`);
    return undefined;
  }

  // buildParagraph must not download the image again.
  vNode.properties.src = dataUri;

  return xmlBuilder.buildParagraph(
    vNode,
    {
      type: 'picture',
      description: vNode.properties.alt,
      maximumWidth: maximumWidth || docxDocumentInstance.availableDocumentSpace,
    },
    docxDocumentInstance,
  );
};

export const buildList = async (
  vNode: VNodeType,
  docxDocumentInstance: DocxDocument,
  xmlFragment: XMLBuilder,
) => {
  const listElements: unknown[] = [];

  let vNodeObjects: ListItem[] = [
    {
      node: vNode,
      level: 0,
      type: vNode.tagName,
      numberingId: docxDocumentInstance.createNumbering(
        vNode.tagName as NumberingObject['type'],
        vNode.properties,
      ),
    },
  ];
  while (vNodeObjects.length) {
    const tempVNodeObject = vNodeObjects.shift()!;

    const parentVNodeProperties = tempVNodeObject.node.properties;

    if (
      isVText(tempVNodeObject.node) ||
      (isVNode(tempVNodeObject.node) && !['ul', 'ol', 'li'].includes(tempVNodeObject.node.tagName))
    ) {
      const paragraphFragment = await xmlBuilder.buildParagraph(
        tempVNodeObject.node,
        {
          ...(tempVNodeObject.continuation
            ? { indentation: { left: (tempVNodeObject.level + 1) * 720 } }
            : {
                numbering: {
                  levelId: tempVNodeObject.level,
                  numberingId: tempVNodeObject.numberingId,
                },
              }),
          ...(tempVNodeObject.pageBreakBefore ? { pageBreakBefore: true } : {}),
        },
        docxDocumentInstance,
      );

      xmlFragment.import(paragraphFragment);
    }

    if (
      tempVNodeObject.node.children &&
      tempVNodeObject.node.children.length &&
      ['ul', 'ol', 'li'].includes(tempVNodeObject.node.tagName)
    ) {
      const isListItem = tempVNodeObject.node.tagName === 'li';
      let itemHasParagraph = false;
      const tempVNodeObjects = tempVNodeObject.node.children.reduce<ListItem[]>(
        (accumulator, childVNode) => {
          const tagName = isVNode(childVNode) ? childVNode.tagName.toLowerCase() : null;
          const last = accumulator[accumulator.length - 1];
          if (tagName === 'ul' || tagName === 'ol') {
            accumulator.push({
              node: asVNode(childVNode),
              level: tempVNodeObject.level + 1,
              type: asVNode(childVNode).tagName,
              numberingId: docxDocumentInstance.createNumbering(
                asVNode(childVNode).tagName as NumberingObject['type'],
                asVNode(childVNode).properties,
              ),
            });
          } else if (tagName === 'li') {
            accumulator.push({
              node: asVNode(childVNode),
              level: tempVNodeObject.level,
              type: tempVNodeObject.type,
              numberingId: tempVNodeObject.numberingId,
            });
          } else if (tagName !== 'p' && last?.synthetic) {
            last.node.children.push(childVNode);
          } else if (isVText(childVNode) && !childVNode.text.trim()) {
            // Whitespace between blocks would only add an empty paragraph.
          } else {
            const node =
              tagName === 'p'
                ? asVNode(childVNode)
                : new VNode(
                    'p',
                    isVNode(childVNode) && childVNode.properties && parentVNodeProperties
                      ? {
                          attributes: {
                            ...parentVNodeProperties.attributes,
                            ...childVNode.properties.attributes,
                          },
                          style: {
                            ...parentVNodeProperties.style,
                            ...childVNode.properties.style,
                          },
                        }
                      : // virtual-dom accepts null properties at runtime
                        (null as unknown as VirtualDOM.VProperties), // copy properties for styling purposes
                    [childVNode],
                  );
            accumulator.push({
              node,
              level: tempVNodeObject.level,
              type: tempVNodeObject.type,
              numberingId: tempVNodeObject.numberingId,
              synthetic: tagName !== 'p',
              // Only the first paragraph of a list item carries its number.
              continuation: isListItem && itemHasParagraph,
              ...(isListItem &&
              !itemHasParagraph &&
              xmlBuilder.hasPageBreakBefore(parentVNodeProperties?.style)
                ? { pageBreakBefore: true }
                : {}),
            });
            itemHasParagraph = true;
          }

          return accumulator;
        },
        [],
      );
      vNodeObjects = tempVNodeObjects.concat(vNodeObjects);
    }
  }

  return listElements;
};

const PARAGRAPH_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'u',
  'ins',
  'strike',
  'del',
  's',
  'sub',
  'sup',
  'mark',
  'p',
  'a',
  'blockquote',
  'code',
  'pre',
  'img',
]);

// Elements that precede w:pageBreakBefore in OOXML CT_PPrBase sequence.
const LEADING_PPR_TAGS = new Set(['pStyle', 'keepNext', 'keepLines']);

const buildPageBreakParagraph = () =>
  fragment({ namespaceAlias: { w: namespaces.w } })
    .ele('@w', 'p')
    .ele('@w', 'r')
    .ele('@w', 'br')
    .att('@w', 'type', 'page')
    .up()
    .up()
    .up();

const findFirstParagraph = (node: Node): Element | null => {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 1) {
      const element = child as Element;
      if (element.localName === 'p') {
        return element;
      }
      const nested = findFirstParagraph(element);
      if (nested) {
        return nested;
      }
    }
  }
  return null;
};

const addPageBreakBeforeToFirstParagraph = (xmlFragment: XMLBuilder): boolean => {
  const paragraph = findFirstParagraph(xmlFragment.node as unknown as Node);
  if (!paragraph) {
    return false;
  }

  const pPr = Array.from(paragraph.childNodes).find(
    (child) => child.nodeType === 1 && (child as Element).localName === 'pPr',
  ) as Element | undefined;

  if (!pPr) {
    const newPPr = fragment({ namespaceAlias: { w: namespaces.w } })
      .ele('@w', 'pPr')
      .ele('@w', 'pageBreakBefore')
      .up()
      .up();
    paragraph.insertBefore(newPPr.node as unknown as Node, paragraph.firstChild);
    return true;
  }

  let insertBeforeNode: Node | null = null;
  for (const child of Array.from(pPr.childNodes)) {
    if (child.nodeType === 1) {
      const name = (child as Element).localName;
      if (name === 'pageBreakBefore') {
        return true;
      }
      if (!LEADING_PPR_TAGS.has(name)) {
        insertBeforeNode = child;
        break;
      }
    }
  }

  const pageBreakNode = xmlBuilder.buildPageBreakBefore().node as unknown as Node;
  pPr.insertBefore(pageBreakNode, insertBeforeNode);
  return true;
};

async function renderVNodeToXML(
  docxDocumentInstance: DocxDocument,
  vNode: VNodeType,
  xmlFragment: XMLBuilder,
) {
  switch (vNode.tagName) {
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
      const headingFragment = await xmlBuilder.buildParagraph(
        vNode,
        {
          paragraphStyle: `Heading${vNode.tagName[1]}`,
        },
        docxDocumentInstance,
      );
      xmlFragment.import(headingFragment);
      return;
    case 'span':
    case 'strong':
    case 'b':
    case 'em':
    case 'i':
    case 'u':
    case 'ins':
    case 'strike':
    case 'del':
    case 's':
    case 'sub':
    case 'sup':
    case 'mark':
    case 'p':
    case 'a':
    case 'blockquote':
    case 'code':
    case 'pre':
      const paragraphFragment = await xmlBuilder.buildParagraph(vNode, {}, docxDocumentInstance);
      xmlFragment.import(paragraphFragment);
      return;
    case 'figure':
      if (vNodeHasChildren(vNode)) {
        // eslint-disable-next-line no-plusplus
        for (let index = 0; index < vNode.children.length; index++) {
          const childVNode = asVNode(vNode.children[index]!);
          if (childVNode.tagName === 'table') {
            const tableFragment = await xmlBuilder.buildTable(
              childVNode,
              {
                maximumWidth: docxDocumentInstance.availableDocumentSpace,
                rowCantSplit: docxDocumentInstance.tableRowCantSplit,
                repeatTableHeader: docxDocumentInstance.tableRowRepeatHeader,
              },
              docxDocumentInstance,
            );
            xmlFragment.import(tableFragment);
          } else if (childVNode.tagName === 'img') {
            const imageFragment = await buildImage(docxDocumentInstance, childVNode);
            if (imageFragment) {
              xmlFragment.import(imageFragment);
            }
          }
        }
      }
      return;
    case 'table':
      const tableFragment = await xmlBuilder.buildTable(
        vNode,
        {
          maximumWidth: docxDocumentInstance.availableDocumentSpace,
          rowCantSplit: docxDocumentInstance.tableRowCantSplit,
          repeatTableHeader: docxDocumentInstance.tableRowRepeatHeader,
        },
        docxDocumentInstance,
      );
      xmlFragment.import(tableFragment);
      return;
    case 'ol':
    case 'ul':
      await buildList(vNode, docxDocumentInstance, xmlFragment);
      return;
    case 'img':
      const imageFragment = await buildImage(docxDocumentInstance, vNode);
      if (imageFragment) {
        xmlFragment.import(imageFragment);
      }
      return;
    case 'hr':
      // A horizontal line: an empty paragraph with a bottom border.
      xmlFragment.import(
        fragment({ namespaceAlias: { w: namespaces.w } })
          .ele('@w', 'p')
          .ele('@w', 'pPr')
          .ele('@w', 'pBdr')
          .ele('@w', 'bottom')
          .att('@w', 'val', 'single')
          .att('@w', 'sz', '6')
          .att('@w', 'space', '1')
          .att('@w', 'color', 'auto')
          .up()
          .up()
          .up()
          .up(),
      );
      return;
    case 'br':
      const linebreakFragment = await xmlBuilder.buildParagraph(null, {}, docxDocumentInstance);
      xmlFragment.import(linebreakFragment);
      return;
    case 'head':
      return;
  }
  if (vNodeHasChildren(vNode)) {
    // eslint-disable-next-line no-plusplus
    for (let index = 0; index < vNode.children.length; index++) {
      const childVNode = vNode.children[index]!;
      // eslint-disable-next-line no-use-before-define
      await convertVTreeToXML(docxDocumentInstance, childVNode, xmlFragment);
    }
  }
}

async function findXMLEquivalent(
  docxDocumentInstance: DocxDocument,
  vNode: VNodeType,
  xmlFragment: XMLBuilder,
) {
  if (
    vNode.tagName === 'div' &&
    (vNode.properties.attributes!.class === 'page-break' ||
      (vNode.properties.style && vNode.properties.style['page-break-after']))
  ) {
    xmlFragment.import(buildPageBreakParagraph());
    return;
  }

  if (vNode.tagName === 'head') {
    return;
  }

  if (
    !PARAGRAPH_TAGS.has(vNode.tagName) &&
    xmlBuilder.hasPageBreakBefore(vNode.properties?.style)
  ) {
    const subFragment = fragment({ namespaceAlias: { w: namespaces.w } });
    await renderVNodeToXML(docxDocumentInstance, vNode, subFragment);
    if (!addPageBreakBeforeToFirstParagraph(subFragment)) {
      subFragment.import(buildPageBreakParagraph());
    }
    xmlFragment.import(subFragment);
    return;
  }

  await renderVNodeToXML(docxDocumentInstance, vNode, xmlFragment);
}

// eslint-disable-next-line consistent-return
export async function convertVTreeToXML(
  docxDocumentInstance: DocxDocument,
  vTree: VTree | VTree[] | null | undefined,
  xmlFragment: XMLBuilder,
): Promise<XMLBuilder | ''> {
  if (!vTree) {
    // eslint-disable-next-line no-useless-return
    return '';
  }
  // An empty array skips this branch and falls through to the guards below,
  // which return false for it.
  if (Array.isArray(vTree) && vTree.length) {
    // eslint-disable-next-line no-plusplus
    for (let index = 0; index < vTree.length; index++) {
      const vNode = vTree[index]!;
      await convertVTreeToXML(docxDocumentInstance, vNode, xmlFragment);
    }
  } else if (isVNode(vTree as VTree)) {
    await findXMLEquivalent(docxDocumentInstance, vTree as VNodeType, xmlFragment);
  } else if (isVText(vTree as VTree)) {
    const paragraphFragment = await xmlBuilder.buildParagraph(
      vTree as VTree,
      {},
      docxDocumentInstance,
    );
    xmlFragment.import(paragraphFragment);
  }
  return xmlFragment;
}

const isTable = (node: Node | null) => (node as Element | null)?.localName === 'tbl';

/**
 * Adds an empty paragraph after each table that is followed by another table
 * or ends the content: Word merges adjacent tables into one, and a table must
 * not be the last block of a document, header or footer.
 */
export const addParagraphsAfterTables = async (
  xmlFragment: XMLBuilder,
  docxDocumentInstance: DocxDocument,
) => {
  const parent = xmlFragment.node as unknown as Node;
  for (const child of Array.from(parent.childNodes)) {
    const next = child.nextSibling;
    if (isTable(child) && (!next || isTable(next))) {
      const paragraphFragment = await xmlBuilder.buildParagraph(null, {}, docxDocumentInstance);
      parent.insertBefore(paragraphFragment.node as unknown as Node, next);
    }
  }

  return xmlFragment;
};

async function renderDocumentFile(docxDocumentInstance: DocxDocument) {
  // html-to-vdom throws on input without any nodes; an empty body renders
  // as an empty tree.
  const vTree = docxDocumentInstance.htmlString ? convertHTML(docxDocumentInstance.htmlString) : [];

  const xmlFragment = fragment({ namespaceAlias: { w: namespaces.w } });

  const populatedXmlFragment = await convertVTreeToXML(docxDocumentInstance, vTree, xmlFragment);

  return addParagraphsAfterTables(populatedXmlFragment as XMLBuilder, docxDocumentInstance);
}

export default renderDocumentFile;
