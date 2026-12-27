export async function extractTextInBrowser(file) {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const result = await worker.recognize(file);
    return (result?.data?.text || '').trim();
  } finally {
    await worker.terminate();
  }
}
