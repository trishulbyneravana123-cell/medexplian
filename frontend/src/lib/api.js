export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

const STATUS_MESSAGES = {
  400: 'The request could not be processed. Check the selected file or input and try again.',
  404: 'The analysis endpoint could not be found. Verify that the API is deployed and routed correctly.',
  413: 'The uploaded file exceeds the server upload size limit (4.5 MB on Vercel serverless or 10 MB locally). Please upload a smaller or compressed file.',
  415: 'Unsupported file format. Please upload a PDF, JPG, JPEG, PNG, or WEBP file.',
  429: 'Too many requests right now. Please wait a moment and try again.',
  500: 'The analysis service encountered an internal error. Please try again.',
  502: 'The analysis service returned an invalid gateway response. Please try again shortly.',
  503: 'The analysis service is temporarily unavailable. Please try again shortly.',
  504: 'The analysis request timed out on the server. Please try a clearer or smaller file.',
};

export async function parseApiResponse(response) {
  if (response.status === 413) {
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      throw new Error(STATUS_MESSAGES[413]);
    }
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    await response.text().catch(() => '');
    console.error('Unexpected non-JSON API response', {
      status: response.status,
      contentType,
    });
    throw new Error(
      STATUS_MESSAGES[response.status] ||
        'The analysis service returned an unexpected response. Please try again.'
    );
  }

  let payload;
  try {
    const rawText = await response.text();
    if (!rawText || !rawText.trim()) {
      throw new Error('Empty response');
    }
    payload = JSON.parse(rawText);
  } catch {
    throw new Error('The analysis service returned an invalid response. Please try again.');
  }

  if (!response.ok || payload?.success === false) {
    const serverMessage =
      (typeof payload?.error === 'object' ? payload?.error?.message : payload?.error) ||
      payload?.message;
    const err = new Error(
      serverMessage || STATUS_MESSAGES[response.status] || `Request failed with status ${response.status}.`
    );
    err.status = response.status;
    err.code = typeof payload?.error === 'object' ? payload?.error?.code : undefined;
    throw err;
  }

  return payload && typeof payload === 'object' && 'data' in payload ? payload.data : payload;
}

export async function requestJson(path, options = {}, timeoutMs = 45000) {
  const controller = new AbortController();
  const externalSignal = options.signal;
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      signal: controller.signal,
    });
    return await parseApiResponse(response);
  } catch (err) {
    if (err?.name === 'AbortError') {
      if (timedOut) {
        throw new Error('The request timed out. Please try again with a smaller or clearer report.');
      }
      throw new Error('The request was cancelled.');
    }
    if (err instanceof TypeError) {
      throw new Error('Unable to reach the analysis service. Check your connection and try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function downloadPdfBlob(path, body, timeoutMs = 30000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!response.ok || !contentType.includes('application/pdf')) {
      if (contentType.includes('application/json')) {
        await parseApiResponse(response);
      }
      throw new Error(STATUS_MESSAGES[response.status] || 'Could not create the PDF summary.');
    }
    return await response.blob();
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('PDF generation timed out. Please try again.');
    }
    if (err instanceof TypeError) {
      throw new Error('Unable to reach the summary service. Check your connection and try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

