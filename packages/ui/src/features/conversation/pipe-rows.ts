const MIN_ROWS = 3;
const MIN_CELL_BREAKS = 2;

export interface PipeRows {
  before: string;
  raw: string;
  table: string;
}

function cellBreaks(line: string): number {
  return line.replace(/`[^`]*`/gu, "").split(" | ").length - 1;
}

export function findPipeRows(paragraph: string): PipeRows | null {
  const lines = paragraph.split(/(?<=\n)/u);
  for (let start = 0; start < lines.length; start += 1) {
    const breaks = cellBreaks(lines[start] ?? "");
    if (breaks < MIN_CELL_BREAKS) continue;
    let end = start + 1;
    while (end < lines.length && cellBreaks(lines[end] ?? "") === breaks) end += 1;
    if (end - start < MIN_ROWS) continue;
    const [header = "", ...rows] = lines.slice(start, end).map((line) => line.trim());
    const outerPipe = header.startsWith("|");
    const delimiter = Array.from({ length: breaks + 1 }, () => "---").join(" | ");
    const table = [header.replace(/^columns?:\s*/iu, ""), delimiter, ...rows];
    return {
      before: lines.slice(0, start).join(""),
      raw: lines.slice(start, end).join(""),
      table: table.map((row, index) => (outerPipe && index !== 1 ? row : `| ${row} |`)).join("\n"),
    };
  }
  return null;
}
