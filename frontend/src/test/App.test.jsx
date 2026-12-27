import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as browserOcr from '../lib/browserOcr';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('MedExplain AI Frontend', () => {
  it('supports mobile navigation menu toggle', () => {
    render(<App />);
    const toggle = screen.getByRole('button', { name: /toggle navigation menu/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('navigation', { name: /mobile navigation/i })).toBeInTheDocument();
  });

  it('handles file upload selection, preview, replace, and remove', () => {
    render(<App />);
    const input = document.querySelector('input[type="file"]');
    const imgFile = new File(['fake-png'], 'cbc.png', { type: 'image/png' });

    fireEvent.change(input, { target: { files: [imgFile] } });
    expect(screen.getAllByText('cbc.png').length).toBeGreaterThan(0);
    expect(screen.getByAltText('Preview of cbc.png')).toBeInTheDocument();

    const pdfFile = new File(['%PDF-1.4'], 'report.pdf', { type: 'application/pdf' });
    fireEvent.change(input, { target: { files: [pdfFile] } });
    expect(screen.getAllByText('report.pdf').length).toBeGreaterThan(0);
    expect(screen.getByText(/PDF document selected/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /remove selected file/i }));
    expect(screen.queryByText('report.pdf')).not.toBeInTheDocument();
  });

  it('renders successful analysis results and handles missing fields gracefully', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          report_title: 'Blood Panel',
          mode: 'gemini',
          tests: [
            {
              name: 'Hemoglobin',
              value: '14.2',
              unit: 'g/dL',
              reference_range: '13.0 - 17.0',
              status: 'WITHIN_RANGE',
            },
          ],
          summary: 'Sample educational summary.',
          notes: [],
        },
      })
    );

    render(<App />);
    const input = document.querySelector('input[type="file"]');
    fireEvent.change(input, {
      target: { files: [new File(['png'], 'cbc.png', { type: 'image/png' })] },
    });

    fireEvent.click(screen.getByRole('button', { name: /analyze report/i }));
    await waitFor(() => {
      expect(screen.getByText('Blood Panel')).toBeInTheDocument();
    });
    expect(screen.getAllByText('Hemoglobin').length).toBeGreaterThan(0);
    expect(screen.getByText('Within stated range')).toBeInTheDocument();
    expect(screen.getByText(/Not clearly identified\./i)).toBeInTheDocument();
  });

  it('handles non-JSON 404 responses cleanly without Unexpected token errors and allows retry', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response('The page could not be found\n\nNOT_FOUND', {
          status: 404,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            report_title: 'Recovered Report',
            mode: 'local',
            tests: [],
            summary: 'Recovered after retry.',
            notes: [],
          },
        })
      );

    render(<App />);
    const input = document.querySelector('input[type="file"]');
    fireEvent.change(input, {
      target: { files: [new File(['png'], 'cbc.png', { type: 'image/png' })] },
    });

    fireEvent.click(screen.getByRole('button', { name: /analyze report/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        /endpoint could not be found/i
      );
    });
    expect(screen.getByRole('alert')).not.toHaveTextContent(/unexpected token/i);

    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => {
      expect(screen.getByText('Recovered Report')).toBeInTheDocument();
    });
  });

  it('handles network failures, timeouts, and structured backend errors', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    render(<App />);
    const input = document.querySelector('input[type="file"]');
    fireEvent.change(input, {
      target: { files: [new File(['png'], 'cbc.png', { type: 'image/png' })] },
    });

    fireEvent.click(screen.getByRole('button', { name: /analyze report/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/unable to reach the analysis service/i);
    });

    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          success: false,
          error: { code: 'EXTRACTION_FAILED', message: 'Image is too blurry to read.' },
        },
        422
      )
    );
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Image is too blurry to read.');
    });

    const abortErr = new DOMException('Aborted', 'AbortError');
    fetchMock.mockRejectedValueOnce(abortErr);
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/cancelled|timed out/i);
    });
  });

  it('loads the clearly labeled synthetic demo report', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: {
          report_title: 'Sample Complete Blood Count (synthetic)',
          mode: 'demo',
          tests: [
            {
              name: 'Hemoglobin',
              value: '14.2',
              unit: 'g/dL',
              reference_range: '13.0 - 17.0 g/dL',
              status: 'WITHIN_RANGE',
              measures: 'Oxygen-carrying protein.',
              explanation: 'Within sample range.',
            },
          ],
          summary: 'Fictional demonstration summary.',
          notes: ['All values shown are fictional sample data.'],
        },
      })
    );

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /try demo report/i }));
    await waitFor(() => {
      expect(screen.getByText('Sample Complete Blood Count (synthetic)')).toBeInTheDocument();
    });
    expect(screen.getByText(/Fictional sample information for demonstration/i)).toBeInTheDocument();
  });

  it('falls back to browser OCR when server returns OCR_UNAVAILABLE', async () => {
    vi.spyOn(browserOcr, 'extractTextInBrowser').mockResolvedValueOnce(
      'Hemoglobin 14.2 g/dL 13.0 - 17.0'
    );
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse(
          {
            success: false,
            error: { code: 'OCR_UNAVAILABLE', message: 'OCR is unavailable on server.' },
          },
          422
        )
      )
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            report_title: 'Browser OCR Report',
            mode: 'local',
            tests: [],
            summary: 'Extracted in browser.',
            notes: [],
          },
        })
      );

    render(<App />);
    const input = document.querySelector('input[type="file"]');
    fireEvent.change(input, {
      target: { files: [new File(['png'], 'scan.png', { type: 'image/png' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: /analyze report/i }));
    await waitFor(() => {
      expect(screen.getByText('Browser OCR Report')).toBeInTheDocument();
    });
  });
});
