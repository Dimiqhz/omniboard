const CSV_MIME_TYPE = 'text/csv;charset=utf-8';

/**
 * Downloads the CSV as a file through a temporary Blob URL that is revoked right after the click.
 */
export function downloadCsv(fileName: string, csv: string, target: Document = document): void {
  const url = URL.createObjectURL(new Blob([csv], { type: CSV_MIME_TYPE }));
  const anchor = target.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.hidden = true;
  target.body.append(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    URL.revokeObjectURL(url);
  }
}
