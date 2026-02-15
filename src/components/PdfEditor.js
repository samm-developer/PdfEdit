import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import Toolbar from './Toolbar';
import PageNavigation from './PageNavigation';
import './PdfEditor.css';

pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js`;

const RENDER_SCALE = 2; // Canvas rendered at 2x for crisp text

const PdfEditor = ({ pdfData, fileName, onBack }) => {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);

  const [pdfDoc, setPdfDoc] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [zoom, setZoom] = useState(1.0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingMsg, setLoadingMsg] = useState('Loading PDF...');

  // Text editing state
  const [textItems, setTextItems] = useState([]);
  const [editedTexts, setEditedTexts] = useState({}); // { pageNum: { itemId: newText } }
  const [activeItemId, setActiveItemId] = useState(null);
  const [editCount, setEditCount] = useState(0);

  // Refs
  const pdfBytesRef = useRef(null);
  const pageDimsRef = useRef({});
  const allPagesTextRef = useRef({});
  const pendingEditRef = useRef({}); // { [itemId]: newText } — sync store for blur→render gap
  const editVersionRef = useRef({}); // { [itemId]: number } — force remount when content changes
  const pageColorsRef = useRef({}); // { pageNum: { itemId: '#rrggbb' } } — sampled from canvas

  // ──────────────────────────────
  //  Load PDF & extract all text
  // ──────────────────────────────
  useEffect(() => {
    if (!pdfData) return;

    const load = async () => {
      try {
        setIsLoading(true);
        setLoadingMsg('Parsing PDF...');

        // Create a defensive copy so we're not dependent on the ArrayBuffer staying valid
        pdfBytesRef.current = new Uint8Array(pdfData).slice();

        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfData) });
        const pdf = await loadingTask.promise;

        setPdfDoc(pdf);
        setTotalPages(pdf.numPages);

        for (let i = 1; i <= pdf.numPages; i++) {
          setLoadingMsg(`Extracting text from page ${i} of ${pdf.numPages}...`);
          const page = await pdf.getPage(i);
          const viewport = page.getViewport({ scale: 1 });
          pageDimsRef.current[i] = {
            width: viewport.width,
            height: viewport.height,
          };

          const textContent = await page.getTextContent();
          allPagesTextRef.current[i] = processTextContent(textContent, viewport);
        }

        setIsLoading(false);
      } catch (err) {
        console.error('Error loading PDF:', err);
        setLoadingMsg('Error loading PDF. Please try another file.');
      }
    };

    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfData]);

  // ──────────────────────────────
  //  Process text content → items with screen coords
  // ──────────────────────────────
  const processTextContent = (textContent, viewport) => {
    const rawItems = textContent.items
      .filter((item) => item.str && item.str.trim() !== '')
      .map((item, idx) => {
        // Combine viewport transform with item transform to get screen coords
        const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
        // tx = [a, b, c, d, e, f]
        const fontHeight = Math.sqrt(tx[2] * tx[2] + tx[3] * tx[3]);
        const scaleX = Math.sqrt(tx[0] * tx[0] + tx[1] * tx[1]);

        return {
          id: idx,
          str: item.str,
          screenX: tx[4],
          screenY: tx[5] - fontHeight, // baseline → top of text
          screenWidth: item.width * scaleX,
          screenHeight: fontHeight * 1.25,
          fontSize: fontHeight,
          // Keep original PDF-space values for re-drawing
          pdfX: item.transform[4],
          pdfY: item.transform[5],
          pdfFontSize: Math.sqrt(
            item.transform[2] * item.transform[2] +
            item.transform[3] * item.transform[3]
          ),
          fontName: item.fontName,
        };
      });

    // Group into lines for a better editing experience
    return groupIntoLines(rawItems);
  };

  // ──────────────────────────────
  //  Group individual text items into full lines
  // ──────────────────────────────
  const groupIntoLines = (items) => {
    if (items.length === 0) return [];

    // Sort by Y (top-to-bottom), then X (left-to-right)
    const sorted = [...items].sort((a, b) => {
      const yDiff = a.screenY - b.screenY;
      if (Math.abs(yDiff) < a.fontSize * 0.4) return a.screenX - b.screenX;
      return yDiff;
    });

    const lines = [];
    let currentLine = [sorted[0]];

    for (let i = 1; i < sorted.length; i++) {
      const anchor = currentLine[0];
      const curr = sorted[i];
      // Same line if vertical positions are close enough
      if (Math.abs(curr.screenY - anchor.screenY) < anchor.fontSize * 0.4) {
        currentLine.push(curr);
      } else {
        lines.push(mergeLine(currentLine, lines.length));
        currentLine = [curr];
      }
    }
    if (currentLine.length > 0) {
      lines.push(mergeLine(currentLine, lines.length));
    }

    return lines;
  };

  // Insert bullet separators into concatenated contact info (e.g. number+email+url)
  const insertContactBullets = (str) => {
    if (!str || str.includes(' • ') || str.includes(' · ')) return str;
    return str
      .replace(/(\d{10})(?=[a-zA-Z])/g, '$1 • ')
      .replace(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})(?=https?)/gi, '$1 • ')
      .replace(/([^\s •·])(?=https?:\/\/)/g, '$1 • ');
  };

  // Merge array of items on the same line into one editable block
  const mergeLine = (items, lineIndex) => {
    items.sort((a, b) => a.screenX - b.screenX);

    const BULLET = ' • ';
    const BULLET_CHARS = /^[•·●◦]\s*$/;
    const BULLET_GAP_MIN = 0.2;
    const BULLET_GAP_MAX = 2;
    const SPACE_GAP_MIN = 0.02;  // any tiny gap gets a separator to prevent concatenation

    let fullStr = '';
    items.forEach((item, i) => {
      if (i > 0) {
        const prev = items[i - 1];
        const gap = item.screenX - (prev.screenX + prev.screenWidth);
        const gapRatio = gap / item.fontSize;
        const prevIsBullet = BULLET_CHARS.test(prev.str.trim());
        const currIsBullet = BULLET_CHARS.test(item.str.trim());

        if (gapRatio > SPACE_GAP_MIN) {
          if (!prevIsBullet && !currIsBullet &&
              gapRatio >= BULLET_GAP_MIN && gapRatio <= BULLET_GAP_MAX) {
            fullStr += BULLET;
          } else {
            fullStr += ' ';
          }
        } else if (gap > 0) {
          // Tiny but positive gap: add space to keep items separate (e.g. number + email)
          fullStr += ' ';
        }
      }
      fullStr += item.str;
    });

    // Fix concatenated contact info when PDF gives one run (no gaps) or gaps are missed
    fullStr = insertContactBullets(fullStr);

    const first = items[0];
    const last = items[items.length - 1];
    const maxFont = Math.max(...items.map((i) => i.fontSize));
    const dominantFont = first.fontName || 'Helvetica';

    return {
      id: `line-${lineIndex}`,
      str: fullStr,
      screenX: first.screenX,
      screenY: Math.min(...items.map((i) => i.screenY)),
      screenWidth: last.screenX + last.screenWidth - first.screenX,
      screenHeight: maxFont * 1.3,
      fontSize: maxFont,
      pdfX: first.pdfX,
      pdfY: first.pdfY,
      pdfFontSize: first.pdfFontSize,
      fontName: dominantFont,
      items, // keep originals for precise PDF modification
    };
  };

  // Map PDF font name to CSS for preserving original styling
  const getFontStyle = (fontName, fontSize, sampledColor) => {
    const n = (fontName || '').toLowerCase();
    let fontFamily = 'Helvetica, Arial, sans-serif';
    if (n.includes('times') || n.includes('serif')) fontFamily = 'Times New Roman, Times, serif';
    else if (n.includes('courier') || n.includes('mono')) fontFamily = 'Courier New, monospace';
    const fontWeight = n.includes('bold') ? 'bold' : 'normal';
    const color = sampledColor || (fontSize < 14 ? '#555' : '#1a1a2e');
    return { fontFamily, fontWeight, color };
  };

  // ──────────────────────────────
  //  Render current page canvas
  // ──────────────────────────────
  const renderPage = useCallback(
    async (pageNum) => {
      if (!pdfDoc) return;
      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const hiResViewport = page.getViewport({ scale: RENDER_SCALE });

      const canvas = canvasRef.current;
      if (!canvas) return;

      canvas.width = hiResViewport.width;
      canvas.height = hiResViewport.height;
      canvas.style.width = `${baseViewport.width}px`;
      canvas.style.height = `${baseViewport.height}px`;

      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: hiResViewport }).promise;

      // Sample text colors from the rendered canvas
      const items = allPagesTextRef.current[pageNum] || [];
      const colors = {};
      const s = RENDER_SCALE;
      for (const item of items) {
        const cx = Math.min(
          Math.floor((item.screenX + 4) * s),
          canvas.width - 1
        );
        const cy = Math.min(
          Math.floor((item.screenY + item.screenHeight * 0.4) * s),
          canvas.height - 1
        );
        const px = ctx.getImageData(Math.max(0, cx), Math.max(0, cy), 1, 1).data;
        const r = px[0], g = px[1], b = px[2];
        const hex = '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('');
        if (r < 250 || g < 250 || b < 250) {
          colors[item.id] = hex;
        }
      }
      pageColorsRef.current[pageNum] = colors;

      setTextItems(items);
      setActiveItemId(null);
    },
    [pdfDoc]
  );

  useEffect(() => {
    if (!pdfDoc || isLoading) return;
    renderPage(currentPage);
  }, [currentPage, pdfDoc, isLoading, renderPage]);

  // ──────────────────────────────
  //  Text editing handlers
  // ──────────────────────────────
  const handleTextChange = (itemId, newText) => {
    const item = textItems.find((t) => t.id === itemId);
    if (item && newText === item.str) {
      delete pendingEditRef.current[itemId];
      editVersionRef.current[itemId] = (editVersionRef.current[itemId] ?? 0) + 1;
    } else {
      pendingEditRef.current[itemId] = newText;
      editVersionRef.current[itemId] = (editVersionRef.current[itemId] ?? 0) + 1;
    }

    setEditedTexts((prev) => {
      const pageEdits = { ...(prev[currentPage] || {}) };
      const it = textItems.find((t) => t.id === itemId);

      if (it && newText === it.str) {
        delete pageEdits[itemId];
      } else {
        pageEdits[itemId] = newText;
      }

      const updated = { ...prev, [currentPage]: pageEdits };
      let count = 0;
      Object.values(updated).forEach((pe) => {
        count += Object.keys(pe).length;
      });
      setEditCount(count);
      return updated;
    });
  };

  const getDisplayText = (item) => {
    const fromState = editedTexts[currentPage]?.[item.id];
    const fromPending = pendingEditRef.current[item.id];
    if (fromState !== undefined) {
      delete pendingEditRef.current[item.id]; // state caught up, clear pending
      return fromState;
    }
    if (fromPending !== undefined) return fromPending;
    return item.str;
  };

  // ──────────────────────────────
  //  Page navigation
  // ──────────────────────────────
  const handlePageChange = (newPage) => {
    if (newPage >= 1 && newPage <= totalPages) {
      setActiveItemId(null);
      pendingEditRef.current = {};
      editVersionRef.current = {};
      setCurrentPage(newPage);
    }
  };

  // ──────────────────────────────
  //  Download edited PDF
  // ──────────────────────────────
  const handleDownload = async () => {
    // Ensure we have valid PDF bytes (ref can be stale if ArrayBuffer was detached)
    const pdfBytes =
      pdfBytesRef.current ??
      (pdfData ? new Uint8Array(pdfData).slice() : null);

    if (!pdfBytes || pdfBytes.length === 0) {
      alert('PDF data not available. Please go back and re-upload the file.');
      return;
    }

    // Validate PDF header
    const header = String.fromCharCode(...pdfBytes.slice(0, 5));
    if (header !== '%PDF-') {
      alert('Invalid PDF data. Please go back and re-upload the file.');
      return;
    }

    if (editCount === 0) {
      // No edits — just re-download original
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      downloadBlob(blob, `edited_${fileName || 'document.pdf'}`);
      return;
    }

    try {
      setIsLoading(true);
      setLoadingMsg('Applying edits...');

      const pdfDocLib = await PDFDocument.load(pdfBytes);

      // Embed standard fonts
      const helvetica = await pdfDocLib.embedFont(StandardFonts.Helvetica);
      const helveticaBold = await pdfDocLib.embedFont(StandardFonts.HelveticaBold);
      const timesRoman = await pdfDocLib.embedFont(StandardFonts.TimesRoman);
      const courier = await pdfDocLib.embedFont(StandardFonts.Courier);

      const pages = pdfDocLib.getPages();

      for (const [pageNumStr, pageEdits] of Object.entries(editedTexts)) {
        const pageNum = parseInt(pageNumStr, 10);
        if (Object.keys(pageEdits).length === 0) continue;

        const page = pages[pageNum - 1];
        const pageTextLines = allPagesTextRef.current[pageNum] || [];

        for (const [itemId, newText] of Object.entries(pageEdits)) {
          const lineItem = pageTextLines.find((t) => t.id === itemId);
          if (!lineItem) continue;

          // Pick closest standard font
          const font = pickFont(lineItem.items[0]?.fontName, {
            helvetica,
            helveticaBold,
            timesRoman,
            courier,
          });

          // Cover each original sub-item with white
          lineItem.items.forEach((sub) => {
            page.drawRectangle({
              x: sub.pdfX - 1,
              y: sub.pdfY - sub.pdfFontSize * 0.25,
              width: sub.screenWidth + 3,
              height: sub.pdfFontSize * 1.3,
              color: rgb(1, 1, 1),
              borderWidth: 0,
            });
          });

          // Draw the new text at the first item's position
          page.drawText(newText, {
            x: lineItem.pdfX,
            y: lineItem.pdfY,
            size: lineItem.pdfFontSize,
            font,
            color: rgb(0, 0, 0),
          });
        }
      }

      setLoadingMsg('Saving PDF...');
      const savedBytes = await pdfDocLib.save();
      const blob = new Blob([savedBytes], { type: 'application/pdf' });
      downloadBlob(blob, `edited_${fileName || 'document.pdf'}`);

      setIsLoading(false);
    } catch (err) {
      console.error('Download error:', err);
      setIsLoading(false);
      alert('Error saving PDF: ' + err.message);
    }
  };

  const pickFont = (fontName, fonts) => {
    if (!fontName) return fonts.helvetica;
    const lower = fontName.toLowerCase();
    if (lower.includes('bold')) return fonts.helveticaBold;
    if (lower.includes('times') || lower.includes('serif')) return fonts.timesRoman;
    if (lower.includes('courier') || lower.includes('mono')) return fonts.courier;
    return fonts.helvetica;
  };

  const downloadBlob = (blob, name) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ──────────────────────────────
  //  Render
  // ──────────────────────────────
  const pageDims = pageDimsRef.current[currentPage] || { width: 612, height: 792 };

  return (
    <div className="pdf-editor">
      <Toolbar
        onBack={onBack}
        fileName={fileName}
        editCount={editCount}
        onDownload={handleDownload}
      />

      <div className="editor-workspace" ref={containerRef}>
        {isLoading && (
          <div className="loading-overlay">
            <div className="loading-spinner" />
            <p>{loadingMsg}</p>
          </div>
        )}

        {!isLoading && (
          <div className="tip-bar">
            Click on any text in the PDF to edit it directly
          </div>
        )}

        <div
          className="page-scroll-area"
          onClick={(e) => {
            // Clicking outside any text item deselects
            if (e.target.classList.contains('page-scroll-area') ||
                e.target.classList.contains('pdf-page-container') ||
                e.target.classList.contains('pdf-canvas')) {
              setActiveItemId(null);
            }
          }}
        >
          <div
            className="pdf-page-container"
            style={{
              width: pageDims.width,
              height: pageDims.height,
              transform: `scale(${zoom})`,
              transformOrigin: 'top center',
            }}
          >
            <canvas ref={canvasRef} className="pdf-canvas" />

            <div className="text-overlay">
              {textItems.map((item) => {
                const isActive = activeItemId === item.id;
                const hasEdit = editedTexts[currentPage]?.[item.id] !== undefined ||
                  pendingEditRef.current[item.id] !== undefined;
                const displayText = getDisplayText(item);
                const sampledColor = pageColorsRef.current[currentPage]?.[item.id];
                const fontStyle = getFontStyle(item.fontName, item.fontSize, sampledColor);
                return (
                  <div
                    key={`${item.id}-${editVersionRef.current[item.id] ?? 0}`}
                    className={`text-item ${isActive ? 'active' : ''} ${hasEdit ? 'edited' : ''}`}
                    style={{
                      left: `${item.screenX}px`,
                      top: `${item.screenY}px`,
                      minWidth: `${item.screenWidth}px`,
                      minHeight: `${item.screenHeight}px`,
                      fontSize: `${item.fontSize}px`,
                      lineHeight: `${item.screenHeight}px`,
                      fontFamily: fontStyle.fontFamily,
                      fontWeight: fontStyle.fontWeight,
                      color: hasEdit || isActive ? fontStyle.color : 'transparent',
                    }}
                    contentEditable
                    suppressContentEditableWarning
                    spellCheck={false}
                    onFocus={() => setActiveItemId(item.id)}
                    onBlur={(e) => {
                      const newText = e.target.innerText;
                      handleTextChange(item.id, newText);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.target.blur();
                      }
                      if (e.key === 'Escape') {
                        e.target.innerText = item.str; // revert
                        e.target.blur();
                      }
                    }}
                  >
                    {displayText}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {!isLoading && totalPages > 0 && (
        <PageNavigation
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={handlePageChange}
          zoom={zoom}
          onZoomChange={setZoom}
        />
      )}
    </div>
  );
};

export default PdfEditor;
