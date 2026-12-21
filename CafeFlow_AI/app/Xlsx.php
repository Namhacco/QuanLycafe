<?php
declare(strict_types=1);

/**
 * Minimal .xlsx writer (no zip extension needed).
 * Sheet = [name, rows, boldRowIndexes, columnWidths]. Numbers stay numbers so Excel can sum them.
 */
final class Xlsx {
    public static function build(array $sheets): string {
        $x = fn($v) => htmlspecialchars((string)$v, ENT_XML1 | ENT_QUOTES, 'UTF-8');
        $files = [];
        $list = $rels = $types = '';
        foreach (array_values($sheets) as $n => [$name, $rows, $bold, $widths]) {
            $i = $n + 1;
            $cols = '';
            foreach ($widths as $c => $w) $cols .= '<col min="' . ($c + 1) . '" max="' . ($c + 1) . '" width="' . $w . '" customWidth="1"/>';
            $data = '';
            foreach (array_values($rows) as $r => $row) {
                $data .= '<row r="' . ($r + 1) . '">';
                foreach (array_values($row) as $c => $v) {
                    $ref = self::column($c) . ($r + 1);
                    $isNum = is_int($v) || is_float($v);
                    $style = in_array($r, $bold, true) ? ($isNum ? 3 : 1) : ($isNum ? 2 : 0);
                    $data .= $isNum
                        ? "<c r=\"$ref\" s=\"$style\"><v>$v</v></c>"
                        : "<c r=\"$ref\" s=\"$style\" t=\"inlineStr\"><is><t>" . $x($v) . '</t></is></c>';
                }
                $data .= '</row>';
            }
            $files["xl/worksheets/sheet$i.xml"] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                . '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                . ($cols ? "<cols>$cols</cols>" : '') . "<sheetData>$data</sheetData></worksheet>";
            $list .= '<sheet name="' . $x($name) . "\" sheetId=\"$i\" r:id=\"rId$i\"/>";
            $rels .= "<Relationship Id=\"rId$i\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet$i.xml\"/>";
            $types .= "<Override PartName=\"/xl/worksheets/sheet$i.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>";
        }
        $count = count($sheets) + 1;
        $files['[Content_Types].xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            . '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            . '<Default Extension="xml" ContentType="application/xml"/>'
            . '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            . '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            . $types . '</Types>';
        $files['_rels/.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            . '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
        $files['xl/workbook.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            . "<sheets>$list</sheets></workbook>";
        $files['xl/_rels/workbook.xml.rels'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' . $rels
            . "<Relationship Id=\"rId$count\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/></Relationships>";
        // Styles: 0 text, 1 bold text, 2 number "#,##0.##", 3 bold number.
        $files['xl/styles.xml'] = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            . '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.##"/></numFmts>'
            . '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
            . '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
            . '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
            . '<cellXfs count="4"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" applyNumberFormat="1" applyFont="1"/></cellXfs>'
            . '</styleSheet>';
        return self::zip($files);
    }

    /** 0 → A, 25 → Z, 26 → AA. */
    private static function column(int $i): string {
        $s = '';
        for ($i++; $i > 0; $i = intdiv($i - 1, 26)) $s = chr(65 + ($i - 1) % 26) . $s;
        return $s;
    }

    /** ZIP archive with uncompressed ("stored") entries. */
    private static function zip(array $files): string {
        $out = $central = '';
        $time = (int)date('H') << 11 | (int)date('i') << 5 | intdiv((int)date('s'), 2);
        $date = ((int)date('Y') - 1980) << 9 | (int)date('n') << 5 | (int)date('j');
        foreach ($files as $name => $data) {
            $crc = crc32($data);
            $len = strlen($data);
            $head = pack('vvvvvVVVvv', 20, 0x0800, 0, $time, $date, $crc, $len, $len, strlen($name), 0);
            $central .= pack('V', 0x02014b50) . pack('v', 20) . $head . pack('vvvVV', 0, 0, 0, 0, strlen($out)) . $name;
            $out .= pack('V', 0x04034b50) . $head . $name . $data;
        }
        return $out . $central . pack('VvvvvVVv', 0x06054b50, 0, 0, count($files), count($files), strlen($central), strlen($out), 0);
    }
}
