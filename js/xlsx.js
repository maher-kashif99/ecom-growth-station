/* Ecom Growth Station - minimal XLSX writer (no dependencies)
 * Builds a real .xlsx workbook (Office Open XML) in the browser.
 * Usage: EGSXlsx.build([{ name, headers, widths, rows }]) -> Uint8Array
 * Cell values: string, number, boolean, null, or { n: number } / { s: string }.
 */
(function (global) {
  'use strict';

  var CRC_TABLE = (function () {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function utf8(text) {
    return new TextEncoder().encode(text);
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function columnName(index) {
    var name = '';
    while (index > 0) {
      var mod = (index - 1) % 26;
      name = String.fromCharCode(65 + mod) + name;
      index = Math.floor((index - mod) / 26);
    }
    return name;
  }

  function cellXml(ref, value, style) {
    if (value === null || value === undefined || value === '') {
      return '<c r="' + ref + '" s="' + style + '"/>';
    }
    if (typeof value === 'object') {
      if (value.blank) return '<c r="' + ref + '" s="' + style + '"/>';
      if (value.n !== undefined && value.n !== null && value.n !== '') {
        var num = Number(value.n);
        if (isFinite(num)) return '<c r="' + ref + '" s="3"><v>' + String(num) + '</v></c>';
      }
      value = value.s !== undefined ? value.s : '';
    }
    if (typeof value === 'number' && isFinite(value)) {
      return '<c r="' + ref + '" s="3"><v>' + String(value) + '</v></c>';
    }
    if (typeof value === 'boolean') {
      return '<c r="' + ref + '" t="b" s="' + style + '"><v>' + (value ? '1' : '0') + '</v></c>';
    }
    var text = String(value).slice(0, 32000);
    return '<c r="' + ref + '" t="inlineStr" s="' + style + '"><is><t xml:space="preserve">' + esc(text) + '</t></is></c>';
  }

  function safeSheetName(name, used) {
    var base = String(name || 'Sheet')
      .replace(/[\\\/?*\[\]:]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 31) || 'Sheet';
    var candidate = base;
    var n = 2;
    while (used[candidate.toLowerCase()]) {
      var suffix = ' (' + n + ')';
      candidate = base.slice(0, 31 - suffix.length) + suffix;
      n++;
    }
    used[candidate.toLowerCase()] = true;
    return candidate;
  }

  function sheetXml(sheet, index) {
    var headers = sheet.headers || [];
    var rows = sheet.rows || [];
    var widths = sheet.widths || [];
    var cols = [];
    for (var c = 0; c < headers.length; c++) {
      var width = widths[c] || 18;
      cols.push('<col min="' + (c + 1) + '" max="' + (c + 1) + '" width="' + width + '" customWidth="1"/>');
    }
    var lastCol = columnName(Math.max(headers.length, 1));
    var lastRow = Math.max(rows.length + 1, 1);
    var body = [];
    body.push('<row r="1" ht="24" customHeight="1">' +
      headers.map(function (h, i) {
        return cellXml(columnName(i + 1) + '1', h, 1);
      }).join('') + '</row>');
    rows.forEach(function (row, r) {
      var cells = [];
      for (var i = 0; i < headers.length; i++) {
        cells.push(cellXml(columnName(i + 1) + (r + 2), row[i], 2));
      }
      body.push('<row r="' + (r + 2) + '">' + cells.join('') + '</row>');
    });
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<dimension ref="A1:' + lastCol + lastRow + '"/>' +
      '<sheetViews><sheetView showGridLines="0" workbookViewId="0">' +
      '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
      '<selection pane="bottomLeft" activeCell="A2" sqref="A2"/>' +
      '</sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="15"/>' +
      '<cols>' + cols.join('') + '</cols>' +
      '<sheetData>' + body.join('') + '</sheetData>' +
      '<autoFilter ref="A1:' + lastCol + lastRow + '"/>' +
      '</worksheet>';
  }

  function zip(files) {
    var localParts = [];
    var centralParts = [];
    var offset = 0;
    files.forEach(function (file) {
      var nameBytes = utf8(file.name);
      var data = file.data;
      var crc = crc32(data);

      var local = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x21, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      localParts.push(local, data);

      var central = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x21, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);
      centralParts.push(central);

      offset += local.length + data.length;
    });

    var centralSize = centralParts.reduce(function (total, part) { return total + part.length; }, 0);
    var end = new Uint8Array(22);
    var ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    var output = new Uint8Array(offset + centralSize + end.length);
    var pos = 0;
    localParts.forEach(function (part) { output.set(part, pos); pos += part.length; });
    centralParts.forEach(function (part) { output.set(part, pos); pos += part.length; });
    output.set(end, pos);
    return output;
  }

  function build(sheets) {
    if (!Array.isArray(sheets) || !sheets.length) throw new Error('At least one sheet is required');
    var used = {};
    var clean = sheets.map(function (sheet, index) {
      return {
        name: safeSheetName(sheet.name, used),
        headers: sheet.headers || [],
        widths: sheet.widths || [],
        rows: sheet.rows || [],
        xml: null,
        index: index
      };
    });
    clean.forEach(function (sheet, index) {
      sheet.xml = utf8(sheetXml(sheet, index));
    });

    var files = [];
    var contentOverrides = clean.map(function (sheet, index) {
      return '<Override PartName="/xl/worksheets/sheet' + (index + 1) +
        '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
    }).join('');
    files.push({
      name: '[Content_Types].xml',
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        contentOverrides +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '</Types>')
    });
    files.push({
      name: '_rels/.rels',
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>')
    });
    files.push({
      name: 'xl/workbook.xml',
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets>' + clean.map(function (sheet, index) {
          return '<sheet name="' + esc(sheet.name) + '" sheetId="' + (index + 1) + '" r:id="rId' + (index + 1) + '"/>';
        }).join('') + '</sheets></workbook>')
    });
    files.push({
      name: 'xl/_rels/workbook.xml.rels',
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        clean.map(function (sheet, index) {
          return '<Relationship Id="rId' + (index + 1) +
            '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (index + 1) + '.xml"/>';
        }).join('') +
        '<Relationship Id="rId' + (clean.length + 1) +
        '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>')
    });
    clean.forEach(function (sheet, index) {
      files.push({ name: 'xl/worksheets/sheet' + (index + 1) + '.xml', data: sheet.xml });
    });
    files.push({
      name: 'xl/styles.xml',
      data: utf8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts>' +
        '<fonts count="2">' +
        '<font><sz val="11"/><color rgb="FF1F2937"/><name val="Calibri"/><family val="2"/></font>' +
        '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>' +
        '</fonts>' +
        '<fills count="3">' +
        '<fill><patternFill patternType="none"/></fill>' +
        '<fill><patternFill patternType="gray125"/></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FF1F4E79"/><bgColor indexed="64"/></patternFill></fill>' +
        '</fills>' +
        '<borders count="2">' +
        '<border><left/><right/><top/><bottom/><diagonal/></border>' +
        '<border><left style="thin"><color rgb="FFD5DEE8"/></left><right style="thin"><color rgb="FFD5DEE8"/></right>' +
        '<top style="thin"><color rgb="FFD5DEE8"/></top><bottom style="thin"><color rgb="FFD5DEE8"/></bottom><diagonal/></border>' +
        '</borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="4">' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">' +
        '<alignment horizontal="left" vertical="center"/></xf>' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">' +
        '<alignment vertical="top" wrapText="1"/></xf>' +
        '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1">' +
        '<alignment vertical="top"/></xf>' +
        '</cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
        '</styleSheet>')
    });

    return zip(files);
  }

  global.EGSXlsx = { build: build, columnName: columnName };
})(typeof window !== 'undefined' ? window : this);
