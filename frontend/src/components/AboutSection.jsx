export default function AboutSection() {
  return (
    <section id="about" className="py-16 bg-sky-50/50 border-t border-sky-100">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-4">
          About This Project
        </h2>
        <p className="text-slate-600 leading-relaxed">
          <strong>AI Medical Report Explainer</strong> is a college Skill Lab
          full-stack web application built with React.js, Tailwind CSS, Python
          Flask, PyMuPDF, Tesseract OCR, and the Google Gemini API. Its goal is
          to bridge the gap between technical laboratory reports and patient
          understanding.
        </p>
      </div>
    </section>
  );
}
