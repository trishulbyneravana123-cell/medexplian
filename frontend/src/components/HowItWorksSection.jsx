const steps = [
  {
    number: '01',
    title: 'Upload Your Report',
    description:
      'Select or drag and drop your medical lab report in PDF, JPG, or PNG format.',
  },
  {
    number: '02',
    title: 'AI Extracts & Analyzes',
    description:
      'The backend extracts report text with PyMuPDF or Tesseract. When configured, Gemini helps explain the results; otherwise local extraction is used.',
  },
  {
    number: '03',
    title: 'Get Simple Explanations',
    description:
      'Receive a structured, easy-to-read breakdown of your test values and what they mean in plain English.',
  },
];

export default function HowItWorksSection() {
  return (
    <section id="how-it-works" className="py-16 bg-white">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-3">
            How It Works
          </h2>
          <p className="text-slate-600">
            Three simple steps from a complex lab document to clear understanding.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {steps.map((step) => (
            <div
              key={step.number}
              className="relative bg-sky-50/40 rounded-2xl p-7 border border-sky-100"
            >
              <span className="inline-block text-3xl font-extrabold text-sky-600 mb-4">
                {step.number}
              </span>
              <h3 className="text-xl font-bold text-slate-900 mb-2">
                {step.title}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
