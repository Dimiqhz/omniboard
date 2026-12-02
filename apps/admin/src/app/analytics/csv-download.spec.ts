import { downloadCsv } from './csv-download';

describe('downloadCsv', () => {
  const createObjectURL = vi.fn<(blob: Blob) => string>();
  const revokeObjectURL = vi.fn<(url: string) => void>();
  let clicked: HTMLAnchorElement[];

  beforeEach(() => {
    clicked = [];
    createObjectURL.mockReset().mockReturnValue('blob:csv-1');
    revokeObjectURL.mockReset();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('скачивает файл через Blob: ссылка с именем файла, затем объект освобождается', async () => {
    downloadCsv('report.csv', '﻿a,b\r\n');

    const blob = createObjectURL.mock.calls[0]?.[0];
    expect(blob?.type).toBe('text/csv;charset=utf-8');
    expect(await blob?.text()).toBe('a,b\r\n');
    expect(clicked).toHaveLength(1);
    expect(clicked[0]?.download).toBe('report.csv');
    expect(clicked[0]?.href).toBe('blob:csv-1');
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:csv-1');
  });

  it('не оставляет ссылку в документе', () => {
    downloadCsv('report.csv', 'a');

    expect(document.body.querySelector('a[download]')).toBeNull();
  });

  it('объект освобождается, даже если клик бросил исключение', () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(() => {
      downloadCsv('report.csv', 'a');
    }).toThrow('blocked');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:csv-1');
    expect(document.body.querySelector('a[download]')).toBeNull();
  });
});
